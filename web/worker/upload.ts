// A package added on the site (spec/features/rightfit_online.md, section 11): its files go into the private bucket,
// next to the packages imported from the laptop, and the package waits there until RightFit's reader has read it.
// The reviewers and the contractor add packages; an import from the laptop leaves a package added here as it is.
import { json, logged, now, readBody, type Env, type MemberRow, type User } from "./data";
import { access, keys } from "./project_data";
import { REVIEWERS, mayAddPackage } from "./roles";
import { engine } from "./review_edit";
import { xlsxSheets } from "./xlsx";

const MAX = 60 * 1024 * 1024; // the largest file, as on the laptop
const TYPES: Record<string, string> = {
  pdf: "application/pdf", xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
};

export async function uploadRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const add = path.match(/^\/api\/projects\/([\w-]+)\/packages\/new$/);
  const put = path.match(/^\/api\/projects\/([\w-]+)\/packages\/(P\d+)\/upload\/([^/]+)$/);
  const del = path.match(/^\/api\/projects\/([\w-]+)\/packages\/(P\d+)$/);
  const boq = path.match(/^\/api\/projects\/([\w-]+)\/boq\/([^/]+)$/);
  if (boq && method === "PUT") {
    const me = await access(request, env, boq[1], user);
    if (me instanceof Response) return me;
    if (!REVIEWERS.includes(me.role)) return json({ error: "The reviewers add the project's BOQ." }, 403);
    if (!env.ENGINE) return json({ error: "The checks engine is not connected." }, 503);
    return putBoq(request, env, boq[1], boq[2], user);
  }
  if (!(add && method === "POST") && !(put && (method === "PUT" || method === "DELETE")) && !(del && method === "DELETE")) return null;
  const projectId = (add ?? put ?? del)![1];
  const me = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!mayAddPackage(me.role)) return json({ error: "The reviewers and the contractor add packages." }, 403);
  if (del) return deletePackage(env, projectId, del[2], me, user);
  if (method === "DELETE") return removeFile(env, projectId, put![2], put![3], user);
  return add ? newPackage(request, env, projectId, me, user) : putFile(request, env, projectId, put![2], put![3], user);
}

// DELETE /api/projects/:id/packages/:code: a package added on the site, while no answer is recorded on it, goes
// with its files, its reading and its review; the log keeps who deleted it. A package from the laptop stays, and the
// contractor deletes only their own.
async function deletePackage(env: Env, projectId: string, code: string, me: MemberRow, user: User) {
  const row = await env.DB.prepare(
    `SELECT p.uploaded_by AS byWhom, p.form_no AS formNo, a.answer FROM package p
       LEFT JOIN form_answer a ON a.project_id = p.project_id AND a.code = p.code WHERE p.project_id = ? AND p.code = ?`,
  ).bind(projectId, code).first<{ byWhom: string | null; formNo: string; answer: string | null }>();
  if (!row) return json({ error: "No such package." }, 404);
  if (!row.byWhom) return json({ error: "This package came from the laptop: it stays." }, 403);
  if (!REVIEWERS.includes(me.role) && row.byWhom !== user.id) return json({ error: "The contractor deletes only the packages they added." }, 403);
  if (row.answer) return json({ error: "This package has its answer: it stays, as the record of what was answered." }, 409);
  const prefix = `projects/${projectId}/packages/${code}/`;
  for (let more = true, cursor: string | undefined; more;) {
    const page = await env.BUCKET.list({ prefix, cursor });
    if (page.objects.length) await env.BUCKET.delete(page.objects.map((o) => o.key));
    more = page.truncated;
    cursor = page.truncated ? page.cursor : undefined;
  }
  const k = keys(projectId, code);
  await env.BUCKET.delete([k.state, k.view, k.extra]);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM package_file WHERE project_id = ? AND code = ?").bind(projectId, code),
    env.DB.prepare("DELETE FROM passport_entry WHERE project_id = ? AND code = ?").bind(projectId, code),
    env.DB.prepare("DELETE FROM package WHERE project_id = ? AND code = ?").bind(projectId, code),
    logged(env, user.id, "package.deleted", projectId, { code, form: row.formNo }),
  ]);
  return json({ deleted: code });
}

// POST /api/projects/:id/packages/new {form}: a new package, numbered after the project's others (P52, P53 ...)
async function newPackage(request: Request, env: Env, projectId: string, me: MemberRow, user: User) {
  const form = String((await readBody(request)).form ?? "").replace(/\s+/g, " ").trim().slice(0, 40);
  const { results } = await env.DB.prepare("SELECT code FROM package WHERE project_id = ?").bind(projectId).all<{ code: string }>();
  const next = Math.max(0, ...results.map((r) => Number(r.code.slice(1)) || 0)) + 1;
  const code = `P${String(next).padStart(2, "0")}`;
  const at = now();
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO package (project_id, code, form_no, revision, discipline, items, files, imported_at, uploaded_by, uploaded_at)
       VALUES (?, ?, ?, 0, '', '[]', 0, ?, ?, ?)`,
    ).bind(projectId, code, form || "Not read yet", at, user.id, at),
    logged(env, user.id, "package.added", projectId, { code, role: me.role }),
  ]);
  return json({ code });
}

// PUT /api/projects/:id/packages/:code/upload/:name, the file as the body: one file of a package added on the site.
// The last file of a batch comes with ?last=<files sent>: the log notes when the upload ended (timing_rules.ts).
async function putFile(request: Request, env: Env, projectId: string, code: string, encoded: string, user: User) {
  const stop = await mayChangeFiles(env, projectId, code);
  if (stop) return stop;
  let name: string;
  try {
    name = decodeURIComponent(encoded).trim();
  } catch {
    return json({ error: "That file name cannot be read." }, 400);
  }
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (!name || name.length > 200 || /[\\/]|\.\./.test(name) || name.startsWith(".") || !TYPES[ext]) {
    return json({ error: "A package holds the form and its attachments: PDF, Excel, Word or images." }, 400);
  }
  const body = await request.arrayBuffer();
  const last = new URL(request.url).searchParams.get("last");
  if (!body.byteLength) return json({ error: "That file is empty." }, 400);
  if (body.byteLength > MAX) return json({ error: "A file is at most 60 MB." }, 413);
  await env.BUCKET.put(`projects/${projectId}/packages/${code}/${name}`, body, { httpMetadata: { contentType: TYPES[ext] } });
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO package_file (project_id, code, name, size, pages, sha) VALUES (?, ?, ?, ?, NULL, ?)")
      .bind(projectId, code, name, body.byteLength, await fingerprint(body)),
    env.DB.prepare("UPDATE package SET files = (SELECT COUNT(*) FROM package_file WHERE project_id = ? AND code = ?) WHERE project_id = ? AND code = ?")
      .bind(projectId, code, projectId, code),
    ...(last ? [logged(env, user.id, "package.uploaded", projectId, { code, files: Number(last) || 0 })] : []),
  ]);
  return json({ name, size: body.byteLength });
}

// A package's files change while it is a package added on the site with no answer recorded; a file with the same
// name replaces the old one, and "Read with RightFit" reads the package again from its files as they are now
async function mayChangeFiles(env: Env, projectId: string, code: string) {
  const row = await env.DB.prepare(
    `SELECT p.uploaded_by AS byWhom, a.answer FROM package p
       LEFT JOIN form_answer a ON a.project_id = p.project_id AND a.code = p.code WHERE p.project_id = ? AND p.code = ?`,
  ).bind(projectId, code).first<{ byWhom: string | null; answer: string | null }>();
  if (!row) return json({ error: "No such package." }, 404);
  if (!row.byWhom) return json({ error: "This package came from the laptop: its files are changed there." }, 403);
  if (row.answer) return json({ error: "This package has its answer: a new revision is a new package." }, 409);
  return null;
}

// DELETE /api/projects/:id/packages/:code/upload/:name: one file out of a package added on the site
async function removeFile(env: Env, projectId: string, code: string, encoded: string, user: User) {
  const stop = await mayChangeFiles(env, projectId, code);
  if (stop) return stop;
  let name: string;
  try {
    name = decodeURIComponent(encoded);
  } catch {
    return json({ error: "That file name cannot be read." }, 400);
  }
  const gone = await env.DB.prepare("DELETE FROM package_file WHERE project_id = ? AND code = ? AND name = ?").bind(projectId, code, name).run();
  if (!gone.meta.changes) return json({ error: "No such file in this package." }, 404);
  await env.BUCKET.delete(`projects/${projectId}/packages/${code}/${name}`);
  await env.DB.batch([
    env.DB.prepare("UPDATE package SET files = (SELECT COUNT(*) FROM package_file WHERE project_id = ? AND code = ?) WHERE project_id = ? AND code = ?")
      .bind(projectId, code, projectId, code),
    logged(env, user.id, "package.file_removed", projectId, { code, name }),
  ]);
  return json({ removed: name });
}

// PUT /api/projects/:id/boq/:name, the .xls or .xlsx file as the body: a BOQ file added on the site. Its lines replace
// the lines of the file with the same name; only the text, unit, quantity, producer, standards and section are kept,
// never the prices, as the laptop's import does (ingest/boq.py read_boq). The file itself is not stored.
async function putBoq(request: Request, env: Env, projectId: string, encoded: string, user: User) {
  let name: string;
  try {
    name = decodeURIComponent(encoded).trim();
  } catch {
    return json({ error: "That file name cannot be read." }, 400);
  }
  const ext = name.split(".").pop()?.toLowerCase();
  if (!name || name.length > 200 || /[\\/]/.test(name) || (ext !== "xls" && ext !== "xlsx")) {
    return json({ error: "The BOQ is an Excel file: .xls or .xlsx." }, 400);
  }
  const body = new Uint8Array(await request.arrayBuffer());
  if (!body.byteLength) return json({ error: "That file is empty." }, 400);
  if (body.byteLength > MAX) return json({ error: "A file is at most 60 MB." }, 413);
  let sheets: unknown;
  try {
    sheets = ext === "xlsx" ? xlsxSheets(body) : undefined;
  } catch {
    return json({ error: "That .xlsx file cannot be opened." }, 400);
  }
  const read = await engine<{ error?: string; lines?: Record<string, unknown>[] }>(env,
    ext === "xlsx" ? { tool: "boq_lines", name, sheets } : { tool: "boq_lines", name, b64: base64(body) });
  if (read.error || !read.lines) return json({ error: read.error ?? "The BOQ could not be read." }, 400);
  const lines = read.lines;
  if (!lines.length) return json({ error: "No BOQ line found: the sheets need a header row with the description, unit and quantity." }, 400);
  const cell = (v: unknown) => (v === null || v === undefined ? null : typeof v === "number" ? v : String(v));
  const insert = env.DB.prepare(`INSERT OR REPLACE INTO boq_line (project_id, file, sheet, row, nr, text, unit, qty, producer, standards, section)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const statements = [env.DB.prepare("DELETE FROM boq_line WHERE project_id = ? AND file = ?").bind(projectId, name),
    ...lines.map((l) => insert.bind(projectId, name, String(l.sheet), Number(l.row), cell(l.nr), String(l.text), cell(l.unit), cell(l.qty),
      cell(l.producer), cell(l.standards), cell(l.section))),
    logged(env, user.id, "boq.uploaded", projectId, { file: name, lines: lines.length })];
  await env.DB.batch(statements); // one batch: the file's old lines go only if all the new ones are in
  return json({ file: name, lines: lines.length });
}

function base64(bytes: Uint8Array) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

// The first 16 characters of the file's SHA-256, as ingest/graph.py makes it on the laptop: the same file in two packages
const fingerprint = async (body: ArrayBuffer) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", body))].slice(0, 8).map((b) => b.toString(16).padStart(2, "0")).join("");
