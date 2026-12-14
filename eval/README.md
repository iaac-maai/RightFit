# eval: every comparison with the plain way

Each AI part of RightFit is measured against the way it would be done without AI. A test set is locked before the first score, and each version is scored on it once.

| Folder | What it compares | Result so far |
|---|---|---|
| `page_classifier/` | our page classifier against a keyword search | version 2: 62 % of pages right against 35 % on the locked second batch, 68 % against 27 % on set A |
| `family_classifier/` | our family model against the family's words | 28 of 37 rows against 35: the words win |
| `boq_matching/` | ways to find a product's BOQ line | 24 of 24 against 4 for the old rule |
| `revisions/` | what changed between two revisions of a form | the first run, on P10 and P02 |
| `reference_answers/` | RightFit's draft answer against Luca's reference answers, misses and false alarms counted apart, misses first | P01 and P02 (14 Dec): 0 misses, 2 false alarms (B against his A); 7 problems left, all on documents and refrigerant he did not check by hand |
| `reader_gate/` | the AI reader changes only if it reads P01 and P02 no worse against the 95 confirmed values (idea from Rooftops) | P01 and P02 (14 Dec): 62 right, 23 wrong, 10 missed, 1 invented of the 95 confirmed values; the starting point |
| `chatbot_baseline/` | RightFit against general AI chatbots | P01 and P02 (a demonstration): RightFit 8 of the 18 real problems with 4 not worth raising, the chatbots together 15 with 52; every chatbot run answered C, RightFit B, Luca A (`results.md`) |
| `reviewer_session/` | a reviewer new to RightFit, and a practising reviewer, on one package each (#21, #22) | the session sheet; no session yet |
