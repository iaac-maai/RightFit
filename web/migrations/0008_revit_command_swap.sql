-- 30 Nov 2026: a message from the site may also ask Revit to swap the set in the model ("Place in Revit", the right fit,
-- spec/features/right_fit.md §5). SQLite can't change a CHECK, so the table is made again with 'swap' allowed and its
-- rows copied over. Runs once, through wrangler d1 migrations apply.
create table revit_command_new (
  id text primary key,
  user_id text not null references "user" ("id") on delete cascade,
  project_id text not null references project (id) on delete cascade,
  kind text not null check (kind in ('preview', 'swap')),
  set_id text not null,
  set_label text not null default '',
  created_at text not null,
  state text not null default 'waiting' check (state in ('waiting', 'taken', 'done', 'failed', 'expired')),
  taken_by text,
  taken_at text,
  done_at text,
  message text not null default ''
);
insert into revit_command_new (id, user_id, project_id, kind, set_id, set_label, created_at, state, taken_by, taken_at, done_at, message)
  select id, user_id, project_id, kind, set_id, set_label, created_at, state, taken_by, taken_at, done_at, message from revit_command;
drop table revit_command;
alter table revit_command_new rename to revit_command;
create index if not exists revit_command_user_idx on revit_command (user_id, state, created_at);
