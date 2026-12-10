// Saving and confirming the pump passport (spec/features/pump_passport.md): the real Worker with real sign-up and
// sessions, on a throwaway SQLite database made from schema.sql. All data made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

registerHooks({
  resolve(specifier, context, next) {
    const ours = context.parentURL?.includes("/web/worker/") && /^\.\.?\/[^.]+$/.test(specifier);
    return next(ours ? `${specifier}.ts` : specifier, context);
  },
});
const worker = (await import("./index.ts")).default;
const { booklet } = await import("../src/booklet.ts");

function d1(db: DatabaseSync) {
  const run = (sql: string, args: any[]) => {
    const prepared = db.prepare(sql);
    if (prepared.columns().length) return { success: true, results: prepared.all(...args), meta: { changes: 0, last_row_id: 0 } };
    const done = prepared.run(...args);
    return { success: true, results: [] as any[], meta: { changes: Number(done.changes), last_row_id: Number(done.lastInsertRowid) } };
  };
  const statement = (sql: string, args: any[] = []) => ({
    bind: (...more: any[]) => statement(sql, more),
    all: async () => run(sql, args),
    run: async () => run(sql, args),
    first: async () => run(sql, args).results[0] ?? null,
  });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { all: () => Promise<unknown> }[]) => Promise.all(list.map((s) => s.all())),
    exec: async (sql: string) => db.exec(sql),
  };
}

const ORIGIN = "https://rightfit.test";
const database = new DatabaseSync(":memory:");
database.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
const stored = new Map<string, string>();
const env = {
  DB: d1(database), BETTER_AUTH_SECRET: "a-made-up-secret-for-tests-only-0123456789", TEAM_PASSWORD: "made-up team password",
  BUCKET: { get: async (key: string) => (stored.has(key) ? { json: async () => JSON.parse(stored.get(key)!) } : null) },
};
let people = 0; // each new account comes from its own address, or the sign-up limit stops the test
const call = (path: string, cookie = "", body?: unknown, origin = ORIGIN) =>
  (worker.fetch as (r: Request, e: unknown) => Promise<Response>)(new Request(ORIGIN + path, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: { Origin: origin, "Content-Type": "application/json", Cookie: cookie, "X-Forwarded-For": `198.51.100.${people}` },
  }), env);

database.exec(
  "INSERT INTO project (id, name, country, created_by, created_at, dpa_version, dpa_accepted_by, dpa_accepted_at, locked) VALUES " +
  "('pr1','Sample','RO','x','2026-11-01','','','',0), ('pr2','Locked','RO','x','2026-11-01','','','',1)",
);
const userId = (email: string) => (database.prepare('SELECT id FROM "user" WHERE email = ?').get(email) as { id: string }).id;
async function person(name: string, role: string | null) {
  const email = `${name}@example.org`;
  people += 1;
  const made = await call("/api/auth/sign-up/email", "", { email, password: "a long made-up password", name });
  assert.equal(made.status, 200, await made.clone().text());
  const cookie = made.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  await call("/api/terms/accept", cookie, {});
  for (const project of role ? ["pr1", "pr2"] : []) {
    database.prepare("INSERT INTO member (id, project_id, user_id, role, company, joined_at) VALUES (?, ?, ?, ?, '', '2026-11-01')")
      .run(`${project}-${name}`, project, userId(email), role);
  }
  return cookie;
}
const consultant = await person("consultant", "consultant");
const designer = await person("designer", "designer");
const supervisor = await person("supervisor", "site_supervisor");
const client = await person("client", "client");
const contractor = await person("contractor", "contractor");
const subcontractor = await person("subcontractor", "subcontractor");
const stranger = await person("stranger", null);

const addPackage = () => database.exec(
  "INSERT INTO package (project_id, code, form_no, revision, imported_at) VALUES ('pr1','P01','IS 001',0,'2026-11-01')");
addPackage();
database.exec("INSERT INTO form_answer (project_id, code, answer, answered_at) VALUES ('pr1','P01','A','2026-11-20T10:00:00Z')");
const items = [{ id: "P01-1", name: "Pump", model: "M", family: "pump", values: [] }, { id: "P01-2", name: "Unit", model: "U", family: "ahu", values: [] }];
stored.set("projects/pr1/state/P01.json", JSON.stringify({ pkg: { items } }));
stored.set("projects/pr1/reviews/P01.json", JSON.stringify({ items, documents: [] }));

const ONE = "/api/projects/pr1/handover/P01/P01-1";
const save = (cookie: string, section: string, values: unknown) => call(`${ONE}/passport`, cookie, { section, values });
const confirm = (cookie: string, section: string, ids: unknown) => call(`${ONE}/passport/confirm`, cookie, { section, ids });
const read = async (cookie: string) => (await (await call(ONE, cookie)).json()) as any;
const section = async (cookie: string, id: string) => (await read(cookie)).passport.sections.find((s: any) => s.id === id);
const delivery = { delivered_on: "2026-12-01", supplied_by: "Sample Supplier", delivery_note: "DN-7" };

test("signed out: nothing saved or confirmed", async () => {
  assert.equal((await save("", "delivery", delivery)).status, 401);
  assert.equal((await confirm("", "delivery", [1])).status, 401);
});

test("not on the project, or a subcontractor: not found", async () => {
  for (const cookie of [stranger, subcontractor]) {
    assert.equal((await save(cookie, "delivery", delivery)).status, 404);
    assert.equal((await confirm(cookie, "delivery", [1])).status, 404);
    assert.equal((await call(ONE, cookie)).status, 404);
  }
});

test("a locked project needs the team password; another site's page is refused", async () => {
  assert.equal((await call("/api/projects/pr2/handover/P01/P01-1/passport", consultant, { section: "delivery", values: delivery })).status, 403);
  const other = await call(`${ONE}/passport`, consultant, { section: "delivery", values: delivery }, "https://evil.example");
  assert.equal(other.status, 403);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM passport_entry").get()!.n, 0);
});

test("only the roles of a section save it; the others only read", async () => {
  for (const cookie of [designer, client]) assert.equal((await save(cookie, "delivery", delivery)).status, 403);
  assert.equal((await save(supervisor, "warranty", { warranty_start: "2026-12-01" })).status, 403);
  assert.equal((await save(designer, "manufacturer", { manufacturer_name: "Maker" })).status, 403);
  for (const cookie of [designer, client]) assert.equal((await call(ONE, cookie)).status, 200);
  assert.equal((await section(designer, "delivery")).mayEdit, false);
});

const prompt = async (cookie: string) => booklet(await read(cookie))!.prompt;

test("under the booklet, nothing entered: only a role that enters is told", async () => {
  for (const cookie of [designer, client]) assert.equal(await prompt(cookie), null);
  for (const cookie of [consultant, contractor]) assert.equal(await prompt(cookie), "Nothing entered yet for Manufacturer");
  assert.equal(await prompt(supervisor), "Nothing entered yet for Delivery");
});

test("the contractor reaches the record from the list and saves a delivery, with who and when", async () => {
  assert.equal((await call("/api/projects/pr1/handover", contractor)).status, 200);
  assert.equal((await section(contractor, "delivery")).mayEdit, true);
  assert.equal((await save(contractor, "delivery", delivery)).status, 200);
  const entry = (await section(client, "delivery")).fields[1].entry;
  assert.deepEqual([entry.value, entry.recordedBy, entry.confirmedAt], ["Sample Supplier", "contractor", null]);
  assert.match(entry.recordedAt, /^\d{4}-\d{2}-\d{2}T/);
  const log = database.prepare("SELECT detail FROM event WHERE action = 'passport.saved'").get() as { detail: string };
  assert.ok(!log.detail.includes("Sample Supplier"));
});

test("under the booklet, values waiting: only a role that confirms is told", async () => {
  for (const cookie of [consultant, designer, supervisor, client]) assert.equal(await prompt(cookie), "3 values await your confirmation");
  assert.equal(await prompt(contractor), "Nothing entered yet for Manufacturer"); // enters, never confirms
});

test("a reviewer confirms; the contractor cannot, and nobody confirms their own", async () => {
  const ids = (await section(client, "delivery")).toConfirm;
  assert.equal(ids.length, 3);
  assert.equal((await confirm(contractor, "delivery", ids)).status, 403);
  assert.equal((await confirm(client, "delivery", ids)).status, 200);
  assert.equal((await section(client, "delivery")).fields[0].entry.confirmedBy, "client");
  await save(consultant, "installation", { location: "Plant room level -1" });
  const own = (await section(supervisor, "installation")).toConfirm;
  assert.equal((await confirm(consultant, "installation", own)).status, 409);
  assert.equal((await confirm(supervisor, "installation", own)).status, 200);
});

test("a new value drops the confirmation, keeps the history, and an unchanged one is left alone", async () => {
  const old = (await section(client, "delivery")).fields.map((f: any) => f.entry.id);
  assert.equal((await save(contractor, "delivery", { ...delivery, delivery_note: "DN-8" })).status, 200);
  const [on, , note] = (await section(client, "delivery")).fields.map((f: any) => f.entry);
  assert.deepEqual([on.id, on.confirmedBy], [old[0], "client"]);
  assert.deepEqual([note.value, note.confirmedAt], ["DN-8", null]);
  assert.equal(database.prepare("SELECT COUNT(*) AS n FROM passport_entry WHERE field = 'delivery_note'").get()!.n, 2);
  // confirming what is no longer current is refused: nobody confirms a value they have not seen
  assert.equal((await confirm(client, "delivery", [old[2]])).status, 409);
});

test("the booklet is made from the record's own answer: confirmed, entered and not entered", async () => {
  const book = booklet(await read(client))!;
  const delivered = book.pages.find((p) => p.title === "Delivery")!;
  assert.deepEqual(delivered.fields.map((f) => f.state), ["confirmed", "confirmed", "entered"]);
  assert.deepEqual([delivered.stamps, delivered.awaiting], [[], true]); // the new delivery note waits
  assert.ok(book.pages.find((p) => p.title === "Warranty")!.fields.every((f) => f.state === "none" && f.value === null));
});

test("bad values, a product that is not a pump and an unknown one are refused", async () => {
  assert.equal((await save(contractor, "delivery", { delivered_on: "soon" })).status, 400);
  assert.equal((await save(contractor, "identity", { serial_number: "1" })).status, 400);
  for (const item of ["P01-2", "nothing"]) {
    assert.equal((await call(`/api/projects/pr1/handover/P01/${item}/passport`, contractor, { section: "delivery", values: delivery })).status, 404);
  }
});

test("entries survive an import that deletes and re-inserts the package, and a deleted account keeps no name", async () => {
  database.exec("DELETE FROM package WHERE project_id = 'pr1'");
  addPackage();
  database.exec("DELETE FROM member WHERE user_id IN (SELECT id FROM \"user\" WHERE name = 'contractor')");
  database.exec("DELETE FROM \"user\" WHERE name = 'contractor'");
  const entry = (await section(client, "delivery")).fields[2].entry;
  assert.deepEqual([entry.value, entry.recordedBy], ["DN-8", null]);
});

test("no longer approved: what was recorded still shows, nothing new is taken", async () => {
  database.exec("UPDATE form_answer SET answer = 'C' WHERE code = 'P01'");
  const r = await read(consultant);
  assert.equal(r.approved, false);
  assert.ok(!("values" in r));
  assert.equal(booklet(r), null); // no booklet for a pump that is not approved
  const d = r.passport.sections.find((s: any) => s.id === "delivery");
  assert.deepEqual([d.fields[2].entry.value, d.mayEdit, d.toConfirm], ["DN-8", false, []]);
  assert.equal((await save(consultant, "delivery", delivery)).status, 409);
  assert.equal((await confirm(client, "delivery", [d.fields[2].entry.id])).status, 409);
});

// last: it drops the table, as on a database where migration 0010 has not been applied
test("without the table the record still opens, and saving says why it cannot", async () => {
  database.exec("UPDATE form_answer SET answer = 'A' WHERE code = 'P01'");
  database.exec("DROP TABLE passport_entry");
  const answer = await call(ONE, consultant);
  assert.equal(answer.status, 200);
  const r = (await answer.json()) as any;
  assert.deepEqual([r.approved, r.answer, r.product.id, r.passport], [true, "A", "P01-1", null]);
  assert.equal((await call("/api/projects/pr1/handover", consultant)).status, 200);
  for (const refused of [await save(consultant, "delivery", delivery), await confirm(client, "delivery", [1])]) {
    assert.equal(refused.status, 503);
    assert.match(((await refused.json()) as { error: string }).error, /passport is not available yet/i);
  }
  // who may not save is still told that first
  assert.equal((await save(designer, "delivery", delivery)).status, 403);
});
