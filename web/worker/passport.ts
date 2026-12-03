// Reading, saving and confirming the pump passport (spec/features/pump_passport.md). handover.ts has already checked
// that this person may open the record and that the product is a pump.
import { json, logged, now, readBody, type Env, type MemberRow, type User } from "./data";
import { check, current, mayConfirm, mayEnter, SECTIONS, view, type Entry } from "./passport_rules";

export interface Pump {
  projectId: string; code: string; itemId: string; approved: boolean;
  product: string; // the product's name and model today
}

async function rows(env: Env, p: Pump) {
  const { results } = await env.DB.prepare(
    `SELECT e.id, e.unit, e.field, e.value, e.product, e.recorded_by AS recordedById, r.name AS recordedBy,
            e.recorded_at AS recordedAt, e.confirmed_at AS confirmedAt, c.name AS confirmedBy
       FROM passport_entry e LEFT JOIN "user" r ON r.id = e.recorded_by LEFT JOIN "user" c ON c.id = e.confirmed_by
      WHERE e.project_id = ? AND e.code = ? AND e.item_id = ? ORDER BY e.id`,
  ).bind(p.projectId, p.code, p.itemId).all<Entry>();
  return results;
}

// A database where migration 0010 has not been applied yet: the record still opens, without the passport. Only that
// one error is caught; any other is a fault and stays one
const noTable = (err: unknown) => /no such table: passport_entry/.test(String(err));
const unavailable = () => json({ error: "The passport is not available yet: nothing was saved." }, 503);

// The passport as this person sees it, or null while it is not available
export async function passport(env: Env, p: Pump, me: MemberRow, user: User) {
  try {
    return view(await rows(env, p), me.role, user.id, p.approved, p.product);
  } catch (err) {
    if (noTable(err)) return null;
    throw err;
  }
}

// save or confirm, answering clearly when there is no table to write to
export async function change(action: typeof save, ...args: Parameters<typeof save>) {
  try {
    return await action(...args);
  } catch (err) {
    if (noTable(err)) return unavailable();
    throw err;
  }
}

const notApproved = () => json({ error: "This pump is not approved now, so nothing new is recorded." }, 409);

// POST .../passport {section, values}: one section; only what changed adds a row, and a new value is not confirmed
export async function save(request: Request, env: Env, p: Pump, me: MemberRow, user: User) {
  const body = await readBody(request);
  const section = SECTIONS.find((s) => s.id === body.section);
  if (!section) return json({ error: "No such section." }, 400);
  if (!mayEnter(me.role, section.id)) return json({ error: "Your role does not enter this section." }, 403);
  if (!p.approved) return notApproved();
  const before = Object.fromEntries([...current(await rows(env, p))].map(([field, e]) => [field, e.value]));
  const checked = check(section.id, body.values, before);
  if ("error" in checked) return json({ error: checked.error }, 400);
  const changed = Object.entries(checked.values).filter(([field, value]) => value !== (before[field] ?? ""));
  if (changed.length) {
    const at = now();
    await env.DB.batch([
      ...changed.map(([field, value]) => env.DB.prepare(
        "INSERT INTO passport_entry (project_id, code, item_id, field, value, product, recorded_by, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).bind(p.projectId, p.code, p.itemId, field, value, p.product, user.id, at)),
      // who changed what section, never the values
      logged(env, user.id, "passport.saved", p.projectId, { code: p.code, item: p.itemId, section: section.id }),
    ]);
  }
  return json({ passport: await passport(env, p, me, user) });
}

// POST .../passport/confirm {section, ids}: the values this person saw; refused if one is no longer the current one
export async function confirm(request: Request, env: Env, p: Pump, me: MemberRow, user: User) {
  const body = await readBody(request);
  if (!mayConfirm(me.role)) return json({ error: "The reviewers confirm the passport." }, 403);
  const section = SECTIONS.find((s) => s.id === body.section);
  const ids = Array.isArray(body.ids) ? body.ids : [];
  if (!section || !ids.length) return json({ error: "Nothing to confirm." }, 400);
  if (!p.approved) return notApproved();
  const may = view(await rows(env, p), me.role, user.id, true, p.product).sections.find((s) => s.id === section.id)!.toConfirm;
  if (!ids.every((id) => may.includes(id as number))) {
    return json({ error: "These values changed, are confirmed already, or are your own: open the record again." }, 409);
  }
  const at = now();
  await env.DB.batch([
    ...ids.map((id) => env.DB.prepare("UPDATE passport_entry SET confirmed_by = ?, confirmed_at = ? WHERE id = ? AND confirmed_at IS NULL")
      .bind(user.id, at, id)),
    logged(env, user.id, "passport.confirmed", p.projectId, { code: p.code, item: p.itemId, section: section.id }),
  ]);
  return json({ passport: await passport(env, p, me, user) });
}
