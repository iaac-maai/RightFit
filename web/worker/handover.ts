// The handover record (spec/features/handover_record.md): the approved pumps of a project and what was approved.
// The record reads what is already stored: nothing is copied; the pump passport (passport.ts) adds what people record.
// Who may read it is exactly who may open a package's review: signed in with the terms accepted (index.ts), then
// access() and seesForms() of project_data.ts.
import { json, type Env, type MemberRow, type User } from "./data";
import { approved, laterRevision, pumpIds, record, type HandoverForm, type Review } from "./handover_rules";
import { change, confirm, passport, save, type Pump } from "./passport";
import { access, keys, seesForms } from "./project_data";

interface Row {
  code: string; formNo: string; revision: number; answer: string | null; answeredAt: string | null; answeredBy: string | null;
}
const notFound = () => json({ error: "No such record, or you cannot see it." }, 404);

export async function handoverRoute(request: Request, env: Env, user: User, path: string, method: string): Promise<Response | null> {
  const m = path.match(/^\/api\/projects\/([\w-]+)\/handover(?:\/(P\d+)\/([\w-]+)(\/passport(?:\/confirm)?)?)?$/);
  if (!m || method !== (m[4] ? "POST" : "GET")) return null;
  const [, projectId, code, itemId, action] = m;
  const me: MemberRow | Response = await access(request, env, projectId, user);
  if (me instanceof Response) return me;
  if (!seesForms(me)) return notFound();
  const project = await env.DB.prepare("SELECT name FROM project WHERE id = ?").bind(projectId).first<{ name: string }>();
  const { results: rows } = await env.DB.prepare(
    `SELECT p.code, p.form_no AS formNo, p.revision, a.answer, a.answered_at AS answeredAt, u.name AS answeredBy
       FROM package p LEFT JOIN form_answer a ON a.project_id = p.project_id AND a.code = p.code
       LEFT JOIN "user" u ON u.id = a.answered_by
      WHERE p.project_id = ? ORDER BY p.code`,
  ).bind(projectId).all<Row>();
  const name = project?.name ?? "This project";
  if (!code) return list(env, projectId, name, rows);
  return one(request, env, { projectId, code, itemId, action }, name, rows, me, user);
}

// A package's review and its products' families; null while it is not read
async function read(env: Env, projectId: string, code: string) {
  const k = keys(projectId, code);
  const [view, state] = await Promise.all([env.BUCKET.get(k.view), env.BUCKET.get(k.state)]);
  if (!view || !state) return null;
  const review = await view.json<Review>();
  const items = (await state.json<{ pkg: { items: { id: string; family?: string }[] } }>()).pkg.items;
  return review.items ? { review, items } : null;
}

async function files(env: Env, projectId: string, code: string) {
  const { results } = await env.DB.prepare("SELECT name FROM package_file WHERE project_id = ? AND code = ? ORDER BY name")
    .bind(projectId, code).all<{ name: string }>();
  return results.map((f) => f.name);
}

async function list(env: Env, projectId: string, project: string, rows: Row[]) {
  const forms = await Promise.all(rows.filter((r) => approved(r.answer)).map(async (r): Promise<HandoverForm | null> => {
    const [found, names] = await Promise.all([read(env, projectId, r.code), files(env, projectId, r.code)]);
    if (!found) return null;
    const pumps = pumpIds(found.items).flatMap((id) => {
      const p = record(found.review, found.items, id, names, r.answeredAt!);
      return p ? [{ ...p.product, confirmed: p.values.length, notShown: p.notShown, documents: p.documents.length + p.otherFiles.length }] : [];
    });
    return pumps.length ? { code: r.code, formNo: r.formNo, revision: r.revision, answer: r.answer!, answeredAt: r.answeredAt!, pumps } : null;
  }));
  return json({ project, forms: forms.filter((f) => f !== null) });
}

// One pump's record; with an action, a change to its passport
async function one(request: Request, env: Env, at: { projectId: string; code: string; itemId: string; action?: string },
  project: string, rows: Row[], me: MemberRow, user: User) {
  const { projectId, code, itemId, action } = at;
  const row = rows.find((r) => r.code === code);
  const found = row ? await read(env, projectId, code) : null;
  if (!row || !found || !pumpIds(found.items).includes(itemId)) return notFound();
  const full = record(found.review, found.items, itemId, await files(env, projectId, code), row.answeredAt ?? "");
  if (!full) return notFound();
  const product = [full.product.name, full.product.model].filter(Boolean).join(" · ");
  const pump: Pump = { projectId, code, itemId, approved: approved(row.answer), product };
  if (action) return change(action.endsWith("confirm") ? confirm : save, request, env, pump, me, user);
  const newer = laterRevision(rows, row);
  let later = null;
  if (newer) {
    const there = approved(newer.answer) ? await read(env, projectId, newer.code) : null;
    later = { code: newer.code, formNo: newer.formNo, revision: newer.revision, listed: (there && pumpIds(there.items)[0]) ?? null };
  }
  const head = { project, code, formNo: row.formNo, revision: row.revision, later, passport: await passport(env, pump, me, user) };
  if (!pump.approved) return json({ ...head, approved: false, product: full.product });
  return json({ ...head, approved: true, answer: row.answer, answeredAt: row.answeredAt, answeredBy: row.answeredBy, ...full });
}
