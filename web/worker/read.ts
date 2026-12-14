// Reading a package added on the site, with no laptop (issue #20, spec/features/rightfit_online.md section 11): the
// text of each PDF page comes from pdf.js here, the form (.xls) is read by the engine with the laptop's own
// ingest/maf_form.py, the AI reader answers with the laptop's prompt and schema, the engine checks the answer with
// ingest/validate_reading.py and RightFit's checks run on it. Every value comes back `extracted` or `unclear`: a
// person confirms it on the Readings step, as for a package read on the laptop.
// A scanned page has no text here, so the reader leaves what is only on it unclear (OCR stays for later).
import Anthropic from "@anthropic-ai/sdk";
import { json, logged, now, type Env, type User } from "./data";
import { access, keys, type Tables } from "./project_data";
import { mayAddPackage } from "./roles";
import { answerOf, keepConfirmed, fillMissing, sortFiles, type Reading } from "./read_rules";
import { CHECKS_VERSION, checks, engine as python } from "./review_edit";

const engine = (env: Env, body: unknown) => python<Record<string, unknown> & { error?: string }>(env, body);

export const READER_MODEL = "claude-sonnet-5-5"; // long packages with tables, as on the laptop (ingest/read_package.py)
export const ASKS_MODEL = "claude-haiku-5-5"; // short answers per BOQ line, as on the laptop (app/ai.py)
const BUSY = "Being read";
const STALE_MS = 15 * 60 * 1000; // a reading that started this long ago and never finished may start again
const asJson = { httpMetadata: { contentType: "application/json" } };

export async function readRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/packages\/(P\d+)\/read$/);
  if (!m || method !== "POST") return null;
  const [, projectId, code] = m;
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!mayAddPackage(me.role)) return json({ error: "The reviewers and the contractor have a package read." }, 403);
  if (!env.ENGINE) return json({ error: "The checks engine is not connected." }, 503);
  if (!env.ANTHROPIC_API_KEY) return json({ error: "The AI reader is not set up online yet." }, 503);

  const row = await env.DB.prepare(
    `SELECT p.uploaded_by AS byWhom, p.label, p.reviewed_at AS reviewedAt, a.answer FROM package p
       LEFT JOIN form_answer a ON a.project_id = p.project_id AND a.code = p.code WHERE p.project_id = ? AND p.code = ?`,
  ).bind(projectId, code).first<{ byWhom: string | null; label: string | null; reviewedAt: string | null; answer: string | null }>();
  if (!row) return json({ error: "No such package." }, 404);
  const tablesObj = await env.BUCKET.get(keys(projectId).tables);
  if (!tablesObj) return json({ error: "The rules come with the next import from the laptop." }, 404);
  const { results: fileRows } = await env.DB.prepare("SELECT name FROM package_file WHERE project_id = ? AND code = ?")
    .bind(projectId, code).all<{ name: string }>();
  const { pdfs, forms } = sortFiles(fileRows.map((f) => f.name));
  if (!forms.length) return json({ error: "Add the form (.xls) first: RightFit reads the package from it." }, 400);
  if (!pdfs.length) return json({ error: "Add the attachments (PDF) first: the values are read from them." }, 400);

  // One reading at a time: the package says it is being read, so a second click does not pay for a second one
  const started = now();
  const claim = await env.DB.prepare(
    `UPDATE package SET label = ?, reviewed_at = ? WHERE project_id = ? AND code = ?
       AND (label IS NOT ? OR reviewed_at IS NULL OR reviewed_at < ?)`,
  ).bind(BUSY, started, projectId, code, BUSY, new Date(Date.now() - STALE_MS).toISOString()).run();
  if (!claim.meta.changes) return json({ error: "Someone is having this package read right now: open it again in a few minutes." }, 409);
  // a reading that does not finish gives the package back as it was (unread, or with its earlier reading)
  const before = row.label === BUSY ? { label: null, reviewedAt: null } : row;
  const release = () => env.DB.prepare("UPDATE package SET label = ?, reviewed_at = ? WHERE project_id = ? AND code = ? AND label = ? AND reviewed_at = ?")
    .bind(before.label, before.reviewedAt, projectId, code, BUSY, started).run();

  try {
    const file = async (name: string) => {
      const obj = await env.BUCKET.get(`projects/${projectId}/packages/${code}/${name}`);
      if (!obj) throw new Error(`The file ${name} is missing from storage.`);
      return new Uint8Array(await obj.arrayBuffer());
    };
    // pdf.js is loaded only here, so no other request pays for it
    const { extractText, getDocumentProxy } = await import("unpdf");
    const pages: Record<string, string[]> = {};
    for (const name of pdfs) {
      const { text } = await extractText(await getDocumentProxy(await file(name)), { mergePages: false });
      pages[name] = text;
      await env.DB.prepare("UPDATE package_file SET pages = ? WHERE project_id = ? AND code = ? AND name = ?")
        .bind(text.length, projectId, code, name).run();
    }
    const formFiles = await Promise.all(forms.map(async (name) => ({ name, b64: base64(await file(name)) })));
    const asked = await engine(env, { tool: "read_prompt", code, forms: formFiles, pages });
    if (asked.error) return json({ error: asked.error }, 400);
    const { form, system, text } = asked as { form: unknown; system: string; text: string };

    const ai = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
    const message = await ai.beta.messages.stream({
      model: READER_MODEL,
      max_tokens: 64000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default", // a safety decline is read again by another model, which read_by names
      system,
      messages: [{ role: "user", content: text }],
    }).finalMessage();
    if (message.stop_reason === "refusal") return json({ error: "The AI declined to read this package: read it on the laptop." }, 502);
    if (message.stop_reason === "max_tokens") return json({ error: "The package is too long for one reading: read it on the laptop." }, 502);
    let answer: unknown;
    try {
      answer = answerOf(message.content.map((b) => (b.type === "text" ? b.text : "")).join(""));
    } catch {
      return json({ error: "The AI's answer was not a reading: try again." }, 502);
    }

    const { results: boqLines } = await env.DB.prepare(
      "SELECT file, sheet, row, nr, text, unit, qty, producer, standards, section FROM boq_line WHERE project_id = ?",
    ).bind(projectId).all();
    const done = await engine(env, { tool: "read_done", code, form, pages, answer, model: message.model, boq: boqLines });
    if (done.error) return json({ error: done.error }, 422); // the validator refused it: nothing is kept
    const { pkg, boq, asks, row: r } = done as {
      pkg: unknown; boq: Record<string, { text: string; requirements: unknown; read_by?: string; read_on?: string }> | null;
      asks: { system: string; schema: Anthropic.Tool.InputSchema; texts: string[] };
      row: { form_no: string; revision: number; discipline: string; items: string[] };
    };
    // What each BOQ line asks (ingest/prompts/boq_requirements.md), as the laptop's app/ai.py asks it; AI output,
    // only an input to the fixed checks. A line the AI does not answer stays "not read yet".
    const read = await Promise.all(asks.texts.map((line) => ai.messages.create({
      model: ASKS_MODEL, max_tokens: 4000, system: asks.system, messages: [{ role: "user", content: line }],
      tools: [{ name: "requirements", description: "What the BOQ line asks for", input_schema: asks.schema }],
      tool_choice: { type: "tool", name: "requirements" },
    }).then((m) => {
      const use = m.content.find((b) => b.type === "tool_use");
      return use ? { line, model: m.model, requirements: (use.input as { requirements: unknown }).requirements } : null;
    }).catch(() => null)));
    for (const ln of Object.values(boq ?? {})) {
      const got = read.find((a) => a?.line === ln.text);
      if (got) Object.assign(ln, { requirements: got.requirements, read_by: got.model, read_on: now().slice(0, 10) });
    }

    // RightFit's checks on the new reading, with each item's BOQ line found by position and duty (ingest/boq.py)
    const project = await env.DB.prepare("SELECT country FROM project WHERE id = ?").bind(projectId).first<{ country: string }>();
    // Read again: what a person confirmed before stays confirmed where the new reading says the same, and their
    // decisions on findings stay (keyed by finding, so a finding that is gone leaves its decision unused)
    const earlier = await env.BUCKET.get(keys(projectId, code).state);
    const old = earlier ? await earlier.json<{ pkg: Reading; boq?: unknown; decisions?: object }>() : null;
    // a package with its answer keeps its reading and BOQ lines and only takes the values it never had
    if (row.answer && !old) return json({ error: "This package has its answer and no reading online to complete." }, 409);
    if (old && !row.answer) keepConfirmed(old.pkg, pkg as Reading);
    const state = row.answer && old ? { pkg: fillMissing(old.pkg, pkg as Reading), boq: old.boq ?? null, decisions: old.decisions ?? {} }
      : { pkg, boq: boq ?? null, decisions: old?.decisions ?? {} };
    const reviewed = checks({ ...state, tables: await tablesObj.json<Tables>(), location: project?.country ?? "RO", reviewer: user.name });
    if (reviewed.error || !reviewed.view) return json({ error: reviewed.error ?? "The checks engine did not answer." }, 400);
    const view = reviewed.view as { status: { letter: string; label: string }; counts: Record<string, number> };
    const k = keys(projectId, code);
    await env.BUCKET.put(k.state, JSON.stringify({ ...state, pkg: reviewed.pkg }), asJson);
    await env.BUCKET.put(k.view, JSON.stringify({ ...view, checks: CHECKS_VERSION }), asJson);
    const c = view.counts;
    await env.DB.batch([
      env.DB.prepare(
        `UPDATE package SET form_no = ?, revision = ?, discipline = ?, items = ?, pages = ?, letter = ?, label = ?, problems = ?,
           questions = ?, to_confirm = ?, readings = ?, reviewed_at = ? WHERE project_id = ? AND code = ?`,
      ).bind(r.form_no, r.revision, r.discipline, JSON.stringify(r.items), Object.values(pages).reduce((n, p) => n + p.length, 0),
        view.status.letter, view.status.label, c.problems, c.questions, c.to_confirm, c.readings, now(), projectId, code),
      logged(env, user.id, "package.read", projectId, {
        code, model: message.model, pages: Object.values(pages).flat().length, ms: Date.now() - Date.parse(started), // the reading, timed
      }),
    ]);
    return json({ review: view });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : "The package could not be read." }, 502);
  } finally {
    await release(); // a reading that did not finish leaves the package free to be read again
  }
}

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

