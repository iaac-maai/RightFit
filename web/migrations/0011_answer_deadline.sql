-- 14 Dec 2026: the contractual time to answer a form, set per project (spec/features/answer_deadline.md).
-- For a database made before this date; a new one gets it from schema.sql.
alter table project add column answer_days integer not null default 14;
alter table project add column answer_working integer not null default 0; -- 1: the days are working days (Mon to Fri)
