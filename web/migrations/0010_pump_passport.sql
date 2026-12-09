-- 3 Dec 2026: the pump passport (MAF-43, spec/features/pump_passport.md): what a person records about an approved
-- pump. Apart from package, as form_answer is, so an import from the laptop never loses it. One row per change of one
-- field; the newest is the current value. For a database made before this date; a new one gets it from schema.sql.
create table if not exists passport_entry (
  id integer primary key autoincrement,
  project_id text not null references project (id) on delete cascade,
  code text not null,                -- the package: P01, P02 ...
  item_id text not null,             -- the pump on that form
  unit integer not null default 1,   -- several physical pumps of one product are later; 1 for now
  field text not null,
  value text not null,               -- empty: the field was cleared
  product text not null,             -- the product's name and model when it was entered
  recorded_by text references "user" ("id") on delete set null,
  recorded_at text not null,
  confirmed_by text references "user" ("id") on delete set null,
  confirmed_at text
);
create index if not exists passport_entry_pump_idx on passport_entry (project_id, code, item_id);
