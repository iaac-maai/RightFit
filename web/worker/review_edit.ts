// Changes to a review made online (spec/features/rightfit_online.md, section 11): ticks on readings, decisions on
// findings and on AI suggestions, and the consultant's own rules. This Worker keeps the data in the private bucket and
// applies each change and runs the checks again itself (maf_review.ts, the laptop's Python ported line by line and
// tested against it), so a review online and on the laptop agree. The booster sizing still runs in the Python engine.
import { json, logged, now, readBody, type Env, type User } from "./data";
import { run } from "./maf_review.ts";
import { access, keys, rulesView, type Tables } from "./project_data";
import { mayChangeReview, mayChangeRules } from "./roles";
import { secondLooks } from "./score_rules";
import { formFix } from "./form_fix.ts";

const PACKAGE_CHANGES = new Set(["confirm", "decide", "decisions", "settings", "form"]);
const RULE_CHANGES = new Set(["new_rule", "rule_active"]);
const EVENT: Record<string, string> = {
  confirm: "review.confirmed", decide: "review.ai_decided", decisions: "review.decided", settings: "review.dated", form: "review.form_corrected",
  new_rule: "rules.added", rule_active: "rules.switched",
};
const TRIES = 3; // two people changing the same thing at once: the later one starts again from the other's change
const asJson = { httpMetadata: { contentType: "application/json" } };

// settings: the review and delivery dates a reviewer chose for this package (none: the form's own, as on the laptop)
interface State { pkg: unknown; boq: unknown; decisions: Record<string, unknown>; settings?: { review: string | null; delivery: string | null } }
const DATE = /^\d{4}-\d{2}-\d{2}$/;
interface View { status: { letter: string; label: string }; counts: Record<string, number>; checks?: string }
interface Answer { pkg?: unknown; decisions?: Record<string, unknown>; consultant?: Tables["consultant"]; view?: View; error?: string }
type Change = Record<string, unknown> & { op: string };

export async function editRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const tool = path.match(/^\/api\/projects\/([\w-]+)\/booster$/);
  if (tool && method === "POST") return booster(request, env, user, tool[1]);
  const m = path.match(/^\/api\/projects\/([\w-]+)\/(?:packages\/(P\d+)\/change|rules\/change)$/);
  if (!m || method !== "POST") return null;
  const [, projectId, code] = m;
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  const change = (await readBody(request)) as Change;
  if (!(code ? PACKAGE_CHANGES : RULE_CHANGES).has(String(change.op))) return json({ error: "No such change." }, 400);
  if (code ? !mayChangeReview(me.role) : !mayChangeRules(me.role)) {
    return json({ error: code ? "Only the reviewers change a review." : "Only the consultant changes the consultant's rules." }, 403);
  }
  const project = await env.DB.prepare("SELECT country FROM project WHERE id = ?").bind(projectId).first<{ country: string }>();
  const location = project?.country ?? "RO";
  return code ? changePackage(env, projectId, code, change, user, location) : changeRules(env, projectId, change, user, location);
}

async function changePackage(env: Env, projectId: string, code: string, change: Change, user: User, location: string) {
  const k = keys(projectId, code);
  const tables = await env.BUCKET.get(k.tables);
  if (!tables) return json({ error: "The rules come with the next import from the laptop." }, 404);
  const data = await tables.json<Tables>();
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const stored = await env.BUCKET.get(k.state);
    if (!stored) return json({ error: "This package can be changed online after the next import from the laptop." }, 404);
    const state = await stored.json<State>();
    let settings = state.settings ?? { review: null, delivery: null };
    if (change.op === "settings") { // new dates: the engine reviews the package again with them, nothing else changes
      const date = (v: unknown) => (v ? String(v) : null);
      settings = { review: date(change.review), delivery: date(change.delivery) };
      if (Object.values(settings).some((d) => d !== null && !DATE.test(d))) return json({ error: "A date is written like 2026-03-16." }, 400);
    }
    let pkg = state.pkg as { form?: Record<string, unknown> };
    const fix = change.op === "form" ? formFix(change) : null;
    if (typeof fix === "string") return json({ error: fix }, 400);
    if (fix) pkg = { ...pkg, form: { ...pkg.form, form_no: fix.form_no, revision: fix.revision } };
    const answer = checks({
      ...state, pkg, tables: data, location, reviewer: user.name,
      change: change.op === "settings" || change.op === "form" ? undefined : change, ...settings,
    });
    if (answer.error || !answer.view) return json({ error: answer.error ?? "The checks engine did not answer." }, 400);
    const saved = await env.BUCKET.put(k.state, JSON.stringify({ ...state, pkg: answer.pkg, decisions: answer.decisions, settings }),
      { ...asJson, onlyIf: { etagMatches: stored.etag } });
    if (!saved) continue; // someone else changed this package meanwhile: start again from their change
    await publish(env, projectId, code, answer.view);
    if (fix) {
      await env.DB.prepare("UPDATE package SET form_no = ?, revision = ?, discipline = ? WHERE project_id = ? AND code = ?")
        .bind(fix.form_no, fix.revision, fix.discipline, projectId, code).run();
    }
    await logged(env, user.id, EVENT[change.op], projectId, { code, ...detail(change) }).run();
    if (change.op === "decisions" && change.decisions && typeof change.decisions === "object") {
      // the change is saved: a failure here only loses the scoreboard's count
      await secondLook(env, projectId, code, state, change, user).catch(() => undefined);
    }
    return json({ review: answer.view });
  }
  return json({ error: "Someone else is changing this package right now: try again." }, 409);
}

async function changeRules(env: Env, projectId: string, change: Change, user: User, location: string) {
  const k = keys(projectId);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const stored = await env.BUCKET.get(k.tables);
    if (!stored) return json({ error: "The rules come with the next import from the laptop." }, 404);
    const data = await stored.json<Tables>();
    const answer = checks({ tables: data, reviewer: user.name, change });
    if (answer.error || !answer.consultant) return json({ error: answer.error ?? "The checks engine did not answer." }, 400);
    const tables = { ...data, consultant: answer.consultant };
    const saved = await env.BUCKET.put(k.tables, JSON.stringify(tables), { ...asJson, onlyIf: { etagMatches: stored.etag } });
    if (!saved) continue;
    // Every package already read is reviewed again with the new rules.
    const { results } = await env.DB.prepare("SELECT code FROM package WHERE project_id = ? AND letter IS NOT NULL")
      .bind(projectId).all<{ code: string }>();
    for (const { code } of results) {
      const st = await env.BUCKET.get(keys(projectId, code).state);
      if (!st) continue;
      const before = await st.json<State>();
      const again = checks({ ...before, tables, location, reviewer: user.name, ...(before.settings ?? {}) });
      if (again.view) await publish(env, projectId, code, again.view);
    }
    await logged(env, user.id, EVENT[change.op], projectId, detail(change)).run();
    return json({ ...rulesView(tables, location), mayEdit: true });
  }
  return json({ error: "Someone else is changing the rules right now: try again." }, 409);
}

// A review stored with older checks, run again from its saved state with today's checks; null when it cannot be
export async function recheck(env: Env, projectId: string, code: string, reviewer: string): Promise<View | null> {
  const k = keys(projectId, code);
  const [stored, tables] = await Promise.all([env.BUCKET.get(k.state), env.BUCKET.get(k.tables)]);
  if (!stored || !tables) return null;
  const state = await stored.json<State>();
  const project = await env.DB.prepare("SELECT country FROM project WHERE id = ?").bind(projectId).first<{ country: string }>();
  const again = checks({ ...state, tables: await tables.json<Tables>(), location: project?.country ?? "RO", reviewer, ...(state.settings ?? {}) });
  if (!again.view) return null;
  await publish(env, projectId, code, again.view);
  return { ...again.view, checks: CHECKS_VERSION } as View;
}

// POST /api/projects/:id/booster: the booster set sizing, run by the engine as on the laptop's Booster sizing screen.
// {sets: true} lists the catalogue's sets; {flats, floors, submitted, mains_m} sizes one building.
async function booster(request: Request, env: Env, user: User, projectId: string) {
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!env.ENGINE) return json({ error: "The checks engine is not connected." }, 503);
  const body = await readBody(request);
  const answer = await engine(env, body.sets ? { tool: "booster_sets" } : { tool: "booster", args: body }) as Record<string, unknown>;
  return json(answer, answer.error ? 400 : 200);
}

// The checks change what they are given, as the Python did on its own copy: so they get a copy here too
export const checks = (body: Record<string, unknown>) => run(structuredClone(body)) as Answer;

// The Python engine: the booster sizing and the package reader (read.ts)
export async function engine<T extends { error?: string } = Answer>(env: Env, body: unknown): Promise<T> {
  const response = await env.ENGINE!.fetch("https://engine.internal/", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
  });
  return response.json<T>().catch(() => ({ error: `The checks engine answered ${response.status}.` }) as T);
}

// The new review goes where the package's page reads it, and its letter and counts to the list of packages
// Raise when a check changes (checks/maf and maf_checks.ts): a review stored before is run again when it is opened,
// so a fixed false flag goes away on every package, not only on those someone edits afterwards.
export const CHECKS_VERSION = "2026-12-14b";

export async function publish(env: Env, projectId: string, code: string, view: View) {
  const c = view.counts;
  await env.BUCKET.put(keys(projectId, code).view, JSON.stringify({ ...view, checks: CHECKS_VERSION }), asJson);
  await env.DB.prepare(
    `UPDATE package SET letter = ?, label = ?, problems = ?, questions = ?, to_confirm = ?, readings = ?, reviewed_at = ?
      WHERE project_id = ? AND code = ?`,
  ).bind(view.status.letter, view.status.label, c.problems, c.questions, c.to_confirm, c.readings, now(), projectId, code).run();
}

// What the activity log keeps of a change: what kind, and how many, never the values themselves
function detail(change: Change): Record<string, unknown> {
  if (change.op === "confirm") return { readings: Array.isArray(change.targets) ? change.targets.length : 0 };
  if (change.op === "decisions") return { findings: change.decisions && typeof change.decisions === "object" ? Object.keys(change.decisions).length : 0 };
  if (change.op === "decide") return { status: String(change.status) };
  if (change.op === "settings") return { review: change.review ?? null, delivery: change.delivery ?? null };
  if (change.op === "form") return { form_no: change.form_no ?? null, revision: change.revision ?? null };
  if (change.op === "rule_active") return { rule: String(change.rule_id), active: Boolean(change.active) };
  return {};
}

// The scoreboard's accuracy: a decision on a finding someone else already decided agrees with them or overturns them.
// The review keeps the first reviewer's name; the log keeps their user id, found among the project's members.
async function secondLook(env: Env, projectId: string, code: string, state: State, change: Change, user: User) {
  const looks = secondLooks(state.decisions as Record<string, { decision?: string; decided_by?: string }>,
    change.decisions as Record<string, { decision?: string } | null>, user.name);
  for (const [name, n] of Object.entries(looks)) {
    const of = await env.DB.prepare(`SELECT u.id FROM member m JOIN "user" u ON u.id = m.user_id WHERE m.project_id = ? AND u.name = ?`)
      .bind(projectId, name).first<{ id: string }>();
    if (of) await logged(env, user.id, "review.second_look", projectId, { code, of: of.id, ...n }).run();
  }
}
