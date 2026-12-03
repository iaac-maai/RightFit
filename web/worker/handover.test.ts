// Who may read a handover record (spec/features/handover_record.md, section 6): the real Worker, with real sign-up
// and sessions, on a throwaway SQLite database made from schema.sql and a bucket held in memory. All data made up.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

// The Worker's files import each other without ".ts", as the bundler allows; Node needs to be told
registerHooks({
  resolve(specifier, context, next) {
    const ours = context.parentURL?.includes("/web/worker/") && /^\.\.?\/[^.]+$/.test(specifier);
    return next(ours ? `${specifier}.ts` : specifier, context);
  },
});
const worker = (await import("./index.ts")).default;

// As much of D1 as the Worker and Better Auth use
function d1(db: DatabaseSync) {
  const statement = (sql: string, args: any[] = []) => ({
    bind: (...more: any[]) => statement(sql, more),
    all: async () => run(sql, args),
    run: async () => run(sql, args),
    first: async () => run(sql, args).results[0] ?? null,
  });
  const run = (sql: string, args: any[]) => {
    const prepared = db.prepare(sql);
    if (prepared.columns().length) return { success: true, results: prepared.all(...args), meta: { changes: 0, last_row_id: 0 } };
    const done = prepared.run(...args);
    return { success: true, results: [] as any[], meta: { changes: Number(done.changes), last_row_id: Number(done.lastInsertRowid) } };
  };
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

const call = (path: string, cookie = "", body?: unknown) =>
  (worker.fetch as (r: Request, e: unknown) => Promise<Response>)(new Request(ORIGIN + path, {
    method: body ? "POST" : "GET", body: body ? JSON.stringify(body) : undefined,
    headers: { Origin: ORIGIN, "Content-Type": "application/json", Cookie: cookie, "X-Forwarded-For": "203.0.113.1" },
  }), env);

// A new account that has accepted the terms: its cookie
async function person(email: string) {
  const made = await call("/api/auth/sign-up/email", "", { email, password: "a long made-up password", name: email.split("@")[0] });
  assert.equal(made.status, 200, await made.clone().text());
  const cookie = made.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  await call("/api/terms/accept", cookie, {});
  return cookie;
}
const userId = (email: string) => (database.prepare('SELECT id FROM "user" WHERE email = ?').get(email) as { id: string }).id;
function join(email: string, role: string, project = "pr1") {
  database.prepare("INSERT INTO member (id, project_id, user_id, role, company, joined_at) VALUES (?, ?, ?, ?, '', '2026-11-01')")
    .run(`${project}-${role}`, project, userId(email), role);
}

const consultant = await person("consultant@example.org");
const subcontractor = await person("subcontractor@example.org");
const stranger = await person("stranger@example.org");
for (const [id, locked] of [["pr1", 0], ["pr2", 1]]) {
  database.prepare("INSERT INTO project (id, name, country, created_by, created_at, locked, dpa_version, dpa_accepted_by, dpa_accepted_at) VALUES (?, 'Sample project', 'RO', ?, '2026-11-01', ?, '', '', '')")
    .run(id, userId("consultant@example.org"), locked);
}
join("consultant@example.org", "consultant");
join("consultant@example.org", "consultant", "pr2");
join("subcontractor@example.org", "subcontractor");
// another project's member is not on this one
database.prepare("INSERT INTO project (id, name, country, created_by, created_at, dpa_version, dpa_accepted_by, dpa_accepted_at) VALUES ('other', 'Other', 'RO', ?, '2026-11-01', '', '', '')")
  .run(userId("stranger@example.org"));
join("stranger@example.org", "consultant", "other");

function addPackage(code: string, formNo: string, answer: string | null, families: string[]) {
  database.prepare("INSERT INTO package (project_id, code, form_no, revision, letter, label, imported_at) VALUES ('pr1', ?, ?, 0, 'C', 'DRAFT-LABEL', '2026-11-01')")
    .run(code, formNo);
  if (answer) database.prepare("INSERT INTO form_answer (project_id, code, answer, answered_at) VALUES ('pr1', ?, ?, '2026-11-20T10:00:00Z')").run(code, answer);
  database.prepare("INSERT INTO package_file (project_id, code, name, size) VALUES ('pr1', ?, 'sheet.pdf', 1)").run(code);
  const items = families.map((family, n) => ({ id: `${code}-${n + 1}`, name: `Product ${n + 1}`, brand: "Maker", model: "M", family, values: [] }));
  stored.set(`projects/pr1/state/${code}.json`, JSON.stringify({ pkg: { items } }));
  stored.set(`projects/pr1/reviews/${code}.json`, JSON.stringify({
    status: { letter: "C", label: "DRAFT-LABEL" }, answer: { text: "DRAFT-COMMENT", lines: ["DRAFT-COMMENT"] }, documents: [],
    items: items.map((i) => ({ ...i, values: [] })),
  }));
}
addPackage("P01", "IS 001", "A", ["pump", "ahu"]);
addPackage("P02", "IS 002", "C", ["pump"]);
addPackage("P03", "HV 001", "B", ["ahu", "outdoor_unit"]);
addPackage("P04", "IS 003", null, ["pump"]);

const LIST = "/api/projects/pr1/handover";
const ONE = "/api/projects/pr1/handover/P01/P01-1";

test("signed out: refused", async () => {
  for (const path of [LIST, ONE]) assert.equal((await call(path)).status, 401);
});

test("signed in but not on this project: refused, as for the package itself", async () => {
  for (const path of [LIST, ONE, "/api/projects/pr1/packages/P01"]) assert.equal((await call(path, stranger)).status, 404);
});

test("a subcontractor: refused, as for the package itself", async () => {
  for (const path of [LIST, ONE, "/api/projects/pr1/packages/P01"]) assert.equal((await call(path, subcontractor)).status, 404);
});

test("a locked project: refused without the team password", async () => {
  const answer = await call("/api/projects/pr2/handover", consultant);
  assert.equal(answer.status, 403);
  assert.equal(((await answer.json()) as { need: string }).need, "team");
});

test("on the project: allowed, with only the approved forms' pumps and nothing of the draft", async () => {
  const answer = await call(LIST, consultant);
  assert.equal(answer.status, 200);
  const text = await answer.text();
  const list = JSON.parse(text) as { forms: { code: string; pumps: { id: string }[] }[] };
  assert.deepEqual(list.forms.map((f) => [f.code, f.pumps.map((p) => p.id)]), [["P01", ["P01-1"]]]);
  assert.ok(!text.includes("DRAFT"));
});

test("on the project: the record of an approved pump", async () => {
  const answer = await call(ONE, consultant);
  assert.equal(answer.status, 200);
  const text = await answer.text();
  const r = JSON.parse(text);
  assert.deepEqual([r.approved, r.answer, r.formNo, r.product.id], [true, "A", "IS 001", "P01-1"]);
  assert.ok(!text.includes("DRAFT"));
});

test("a form no longer approved says so and shows no values or documents", async () => {
  const r = (await (await call("/api/projects/pr1/handover/P02/P02-1", consultant)).json()) as Record<string, unknown>;
  assert.equal(r.approved, false);
  for (const key of ["values", "documents", "otherFiles"]) assert.ok(!(key in r), key);
});

test("not a pump, an unknown package or an unknown product: not found", async () => {
  for (const tail of ["P01/P01-2", "P03/P03-1", "P99/P99-1", "P01/nothing"]) {
    assert.equal((await call(`${LIST}/${tail}`, consultant)).status, 404, tail);
  }
});
