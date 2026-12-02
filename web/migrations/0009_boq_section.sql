-- 2 Dec 2026: each BOQ line keeps the section heading it sits under (ingest/boq.py), for the BOQ page's section filter
-- and its grouped rows. Lines imported before stay without one until the next import. Runs once.
alter table boq_line add column section text;
