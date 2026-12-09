# RightFit roadmap

Full version for 12 Nov 2026, brought up to date on 16 Nov 2026. It is built on the MAF direction the team agreed on 5 Nov 2026. Open questions are marked [O].

## 1. IAAC milestones

| Date | What IAAC asks for |
|---|---|
| 29 Oct 2026 | Problem segmentation tree, data mapping, repository setup, initial agent test |
| 5 Nov 2026 | Midterm submission |
| 6 Nov 2026 | Midterm presentation |
| 12 Nov 2026 | Full SDD constitution, first feature with tests, first MCP connection attempt. Target: we can argue why AI is needed, and a first feature can be measured against the baseline |
| Between 12 and 26 Nov | Hackathon week, no studio. Target: a beta version |
| 26 Nov 2026 | Full plan and build harness, MCP connectors to all mapped sources, next features from the roadmap |
| 3 Dec 2026 | Features and tests, comparison against the non-AI method, problem and data map refined |
| 10 Dec 2026 | Physical or digital proof of concept; limits and ethics check (data ownership, bias, responsibility) |
| 14 Dec 2026 | Interface, testing in realistic conditions, narrative draft |
| 17 Dec 2026 | Final presentation |

## 2. Where we are on 16 Nov

We have the feature spec, the rules and checklist tables, two packages read into JSON, the checks with 107 tests, one application for the whole review, the checks as MCP tools, and Luca's reference answers for both packages. Since 12 Nov the application works per project, reads the project's BOQ, takes the consultant's own rules, follows the law in force on the review date, and checks the drinking water approval and the liquid temperature of pumps. Luca has also set two engineering inputs: no tolerance on the duty point, and the control panel for pumps as a consultant's rule, not a legal one. The midterm on 6 Nov showed the pump workflow, and the jury's main comment was that RightFit has to differ clearly from a general chatbot.

Luca checked what the AI read on 28 Nov: 95 of 116 values and all 15 documents are confirmed, and 21 values are confirmed as not stated in the documents, so they stay unclear. The comparison with his answers can now run on confirmed values. All 28 legal rules have been read on the official text, the last nine on 16 Nov; the other four are practice or an engineer's input. 48 more packages from the same project came in on 6 Nov; the app lists them and none is read yet. The chatbot test has its protocol and a frozen test set, and no run.

## 3. Phases

By 29 Oct we handed in the repository, `AGENTS.md`, the constitution draft, the problem tree, the data map and the first agent test. They describe the MAF review; the hood versions stay in the Git history.

The midterm on 5 and 6 Nov showed the pump workflow on real files: package check, booster sizing and standby test. The plan was for Luca to verify the extracted values before it. That didn't happen, and it moves to the next phase, with the draft status rules and the reading of the Romanian law and the Spanish RITE article on the official journals.

By 12 Nov: the full constitution, the feature spec, and a first feature with tests that can be measured against a baseline, which is the page classifier against a keyword search (MAF-16): 62 % of locked real package pages right, against 35 %. The first MCP connection is done: the checks are tools an agent can call (`app/mcp_server.py`), and an agent connects to it through `.mcp.json`. [O] The team confirms which agent.

From 13 to 26 Nov, with the hackathon week in the middle. Done by 16 Nov: the BOQ reader with check Q, the consultant's rules, projects, the Romanian rules under the new construction Code, document rules for nine families of the second batch, and every legal rule read on its official text. Still to do: Luca verifies the values of P01 and P02 in the app and we compare the tool with his reference answers again, writing the result in the repository, good or bad. We run the chatbot baseline (MAF-20), Luca answered the three questions on set A labels on 28 Nov, and the second page classifier was scored once on set A: 68 % of pages right against 27 % for the keyword search. We read the first packages of the second batch with page citations, and a person checks them before any check uses them. By 26 Nov we also need the full plan and build harness and MCP connectors to the mapped sources. The first one was built on 17 Nov: the rule watch asks the official law sources (the Publications Office, the BOE, legislatie.just.ro) about every legal rule (MAF-10). [O] Whether the manufacturer documents library comes next.

From 27 Nov to 10 Dec we evaluate on packages we did not use while building: findings against the reference, draft status against the reviewer's, time by hand against time with the tool, and RightFit against the non-AI method (3 Dec). On 10 Dec comes the limits and ethics check. [O] A second reviewer outside the team.

The last week, 11 to 17 Dec, is for testing in realistic conditions, writing up the results (the negative ones too), the Lean Canvas, the pitch, the demo and the IAAC blog post.

## 4. Features

The hood features (image search, keyword baseline, re-ranking from a designer's picks) are not needed for this use case, so the list below replaces them. The IDs are new to avoid mixing them up with the FEAT numbers on `main`.

| ID | Feature | How it works | Status |
|---|---|---|---|
| MAF-01 | Reading a package into sourced values | The AI reads; a person verifies each value | Done for P01 and P02; 95 of their 116 values and all 15 documents confirmed on 28 Nov, 21 values confirmed as not stated. The 25 test set packages of the second batch on the laptop were read on 27 Nov and kept out of Git: the 5 timed packages are a project in the app, the 20 accuracy packages stay out of it until Luca's reference answers (P18's zip is incomplete); none confirmed yet; issues #10, #14 |
| MAF-02 | Reading the form (.xls), roles only | Plain Python | Done |
| MAF-03 | Document checks D1–D4 | Rules | Done, tested; since 12 Nov D1 also knows the documents of nine families of the second batch |
| MAF-04 | Value checks V1, V2, V3 and ecodesign E1 | Rules | Done, tested; no tolerance on the duty point (Luca) |
| MAF-05 | Reviewers' checklist (C) and delivery reminders by location (R) | Rules | Done, tested |
| MAF-06 | Draft status and draft comments | Written rules and templates | Done; the status rules wait for Luca |
| MAF-07 | Review application | Standard library server, plain HTML, CSS and JavaScript | New version 11 Nov: one application for the packages, the review, confirming readings and the answer; it replaces the Streamlit page and the midterm page. Since 12 Nov also the Rules screen, the projects and the BOQ files; issue #21 |
| MAF-08 | Comparison with the reference answers | A small script and a table | Run on confirmed readings on 27 Nov (`eval/reference_answers/`): draft B against Luca's A for P01 and P02; three questions for Luca; issue #11 |
| MAF-09 | MCP server with the checks | Integration: the official MCP Python SDK; seven read-only tools (list the packages, review one, list the rules, classify pages, watch the rules' sources, compare revisions, find a manufacturer's document in the library) | First version 10 Nov, tested over stdio; each person approves the server once in their agent |
| MAF-10 | Rule watch: asks the official source of every legal rule whether its act changed since the rule was read | Plain Python against the Publications Office, the BOE and legislatie.just.ro; a fifth read-only MCP tool (`watch_rules`) | Built 17 Nov (`ingest/rule_watch.py`). Run on 17 Nov: all 28 legal rules unchanged. It only reports: a person reads a changed act again and decides. [O] How often it runs and who reads the report |
| MAF-11 | Manufacturer documents library. When a package lacks a document (a declaration, a data sheet for the exact model, a certificate, a manual), the AI looks for it on the manufacturer's official site (Grundfos, Wilo, FläktGroup, Hisense, Danfoss, Siemens and so on) and records the models it covers, the directives or standards, the date and the link. A person confirms each entry once, and later projects reuse it. The review then says whether the document exists and was only left out | AI searches and reads; a rule compares | Started 29 Oct in `data/maf/library.json`: Grundfos publishes the two declarations missing from P01 (the Hydro Multi-E one dates from 2011); FläktGroup doesn't publish one for CAIRplus. Since 27 Nov an agent asks the library through the MCP tool `find_manufacturer_document` (issue #15) |
| MAF-15 | AI matching of documents to products: for each document, which submitted products it covers and how (exact model, row in a range table, range only, related), with page and quote; the checks use these matches and the reviewer confirms them | AI matches, a person confirms | Done for P01 and P02; agrees with the old text matching on all 51 document-product pairs and adds how each document covers the product; instructions in `ingest/prompts/matching.md` |
| MAF-14 | Second AI reviewer: proposes issues no rule covers, each with page evidence, in its own tab; the reviewer adds a suggestion to the answer or marks it not relevant | AI proposes, a person decides | First run on P01 (3 suggestions) and P02 (5); instructions in `ingest/prompts/second_reviewer.md` |
| MAF-12 | Certification dossier for BREEAM, LEED or VERDE, built from the confirmed values, with what is still missing for each credit (the outdoor units' GWP, for one) | AI drafts from confirmed values | Idea; [O] which credits, with Sahil or Jeff |
| MAF-13 | Add a package in the app. The form is read on the spot; the attachments go to the AI reader, which returns values with page and quote for the reviewer to confirm | AI reads, a person confirms | Pumps only since the midterm: the text, the declarations and the curves are read on the spot with fixed patterns and OCR. A package added this way can be saved into the project (12 Nov). Other families and the AI reader after the PoC; [O] which model and its cost; real packages may be sent to it (Luca, 27 Nov); issues #14, #18 |
| MAF-16 | Page classifier: what kind of document each PDF page is | Our own model, trained from scratch, against a keyword search | First version 29 Oct: 25 % right against 27 % on real package pages, 87 % against 45 % on manuals (`eval/page_classifier/`). Second version 11 Nov, also trained on the second batch: 62 % right against 35 % on 184 locked pages of real packages. On set A, scored once on 28 Nov after Luca's three label answers: 68 % right against 27 % (`results_2026-11-28.md`); set B not yet run; issue #16 |
| MAF-17 | Pump package check on added files: the declaration, and MEI and IE class where they apply | Fixed patterns and OCR read the files; rules decide | Done for the midterm, tested; Luca still has to confirm three inferences about which rules apply to a pump |
| MAF-18 | Booster sizing: peak flow (DIN 1988-300), head (CTE DB-HS4), 289 Lowara sets | Rules | Done, tested |
| MAF-19 | Standby test: does the set meet its duty with one pump out | The curve is read from the data sheet's vector drawing; rules decide | Done, tested |
| MAF-20 | Chatbot baseline: the same packages go to general chatbots, and findings are judged with the source hidden | Comparison | Protocol written 10 Nov and tightened on 13 Nov, with a frozen test set of 21 unseen packages for accuracy and 5 for time (`eval/chatbot_baseline/`); no run yet; issues #12, #13, #19 |
| MAF-21 | Drinking water approval for booster sets and hot water pumps (H1), and the hot water temperature in V3 | Rules | Done 12 Nov, tested; asked for by a practising MEP consultant |
| MAF-22 | The consultant's own rules (check P), added on the Rules screen by hand or typed in words | Rules decide; an AI turns the words into a rule, which the consultant saves or not | Done 12 Nov, tested |
| MAF-23 | The project's BOQ (check Q): reading it, finding a product's line, checking what the line asks | Plain Python reads and matches; an AI lists what a line asks; rules check it | Done 12 and 13 Nov, tested. The way a line is found was chosen in a study on 24 products (`eval/boq_matching/`) |
| MAF-24 | Projects: each one keeps its packages, their original files and its BOQs in a folder that can be shared | Plain Python | Done 12 Nov, tested |
| MAF-25 | The law in force on the review date: each rule has the dates it applies between | Rules | Done 12 Nov for Romania (Law 10/1995, then the construction Code) and for the machinery rules |
| MAF-26 | What changed since the previous revision of a form: each attachment unchanged, changed, new or removed | Plain Python: file digests, then text similarity (TF-IDF), or the look of the pages for a scan; the similarity search of the AI Methods hackathon, with no trained model | Built 17 Nov (`ingest/revisions.py`, the review page, a sixth MCP tool `compare_revisions`); shown on P10 to P02 only, as the other two pairs are in the frozen chatbot test set |
| MAF-27 | Product family from the form's row, so check D1 knows which documents to ask for in unread packages | Our second own model (letter groups and logistic regression, trained from scratch) against the family's words | Built 17 Nov on 59 rows labelled by Luca; scored once on 37 locked rows: 28 right against 35 for the words, which win. The words can serve D1 once Luca approves them; the model needs more labelled rows, for example BOQ lines (`eval/family_classifier/`) |
| MAF-28 | The fit check in Revit: the architect clicks the pump in the project's model; RightFit reads its room, doors, contents, pipes and circuit and checks the set where it stands (S1-S6), with every candidate listed for the same place | Rules (`checks/space/`), a pyRevit add-in reads the model | Built 17 Nov, 17 tests, tried in Revit 2026 on a test room. Spec `spec/features/revit_fit_check.md` |
| MAF-29 | Swap in place: a candidate replaces the set in the model (the maker's family, or a type of the same family), keeps the mark and comments, carries RightFit's verdict in three parameters; one Undo puts it back | Plain Python in Revit | Built 17 Nov, tried on the test room; needs the makers' .rfa files [O] |
| MAF-30 | What a swap changes: pipe ends at the pump (size, reducer, ends now inside or short of the set), the circuit's load (back to the electrical engineer when it grows), the weight on the plinth | Rules | Built 17 Nov, tested; the rules wait for Luca |
| MAF-31 | RightFit online, the project space: accounts with Google or an email, projects, a role per project and the chain of invitations (the consultant invites the contractor and the other reviewers, the contractor its subcontractors; suppliers left out for now) | Cloudflare Workers, Better Auth and D1; who may invite whom and who sees whom in one tested module (`web/worker/roles.ts`) | Started 20 Nov. Spec `spec/features/rightfit_online.md`; issue #21 |
| MAF-32 | Forms online: a subcontractor prepares a form and its files, the contractor checks and sends it, the reviewers answer; everyone sees whose turn it is and since when | D1 and R2 | Spec written 20 Nov |
| MAF-33 | The engine: the online app sends a package and a person's change to RightFit's checks and shows the new draft, labelled as RightFit's | The same Python checks as the tests, in a Python Worker on Cloudflare (21 Nov: not Render); reading new packages online later | Checks and editing online 21 Nov; reading online to do; issues #18, #20 |
| MAF-35 | The project's own data online: the packages, their files, RightFit's draft reviews and the BOQ lines (never the prices), imported from the laptop into a locked project that opens with the team password as well | Plain Python reads the project as the review app does (`web/scripts/import_project.py`); files in R2, rows in D1 | Built 20 Nov, at Luca's request; issue #18 |
| MAF-36 | The knowledge graph of products that come back from one project to the next (pipes, cables, insulation, valves, trays, boilers), not pumps | Product lines from the forms, the register and the BOQ, matched by plain rules Luca approves; the consultant sees the history | Spec written 26 Nov (`spec/features/knowledge_graph.md`); Luca answered its questions the same day: cables and pipes first, with valves and boilers. Built 26 Nov: the first part of MAF-36a (the product lines read from the forms, the register and the BOQ, `ingest/products.py` and `ingest/graph.py`, on each project's Product lines page and, for admins, on Inside RightFit); MAF-36b (every file online carries its fingerprint, and a package's Readings step offers the readings a person confirmed on the same file in another package); MAF-36c (the BOQ register, MAF-34) |
| MAF-43 | The pump passport: on each approved pump's record, its manufacturer, delivery, installation and warranty, entered by people and confirmed by the reviewers; later, AI fill from a nameplate photo and the declaration | A D1 table and role rules; no AI in step 1 | Proposed 3 Dec 2026, pending Luca. Spec `spec/features/pump_passport.md` |
| MAF-42 | The handover record: a page and a QR code for each approved pump, with the answer, the confirmed values and the documents | Read from what is already stored; no AI | Proposed 3 Dec 2026, pending Luca. Spec `spec/features/handover_record.md` |
| MAF-41 | Drawings for architects across the site: the project's timeline as a coloured band, each product's identity card, what the form asks against what the product gives, and a Sankey of the building's water and its pressure | Plain geometry on values RightFit already has, no AI | Built 1 Dec 2026, asked for by Luca. Spec `spec/features/drawings.md` |
| MAF-40 | The scoreboard: problems caught (first), reviews, uploads, floor freed in the fit check, a second reviewer's agreement, active days and badges; and editing a member's company and role in Management | Counts on the activity log, the packages and the reviewers' decisions; no AI, nothing typed in | Built 1 Dec 2026, asked for by Luca. Spec `spec/features/scoreboard.md` |
| MAF-39 | The right fit: when the set in the model does not fit its room, RightFit suggests the smallest candidate that serves the building (S5) and fits (S1 to S4), and draws what that does to the room: both plans at one scale, the floor given back, the smallest room that still works, and both sets in 3D | Fixed geometry on the fit check's own checks, no AI; drawn on the Fit check page from the check Revit sends | Built 30 Nov by Jeff, after the instructors' review; Luca's questions in the spec §7. Spec `spec/features/right_fit.md` |
| MAF-38 | The practice survey: a public, anonymous page asks people who prepare and review submittals how the work goes today (review time, returns, delays, cost of equipment that does not fit), as the baseline for what RightFit saves | A public page on the site, answers in D1 with the day only; results for signed-in people, comments and CSV for admins | Built 26 Nov by Jeff. Spec `spec/features/survey.md` |
| MAF-37b | Preview in Revit: on the Fit check page, a person sends a message to their own open, linked Revit, which draws that pump set in the pump's place and sends the check back | The site keeps the message; the add-in asks for it every 4 seconds and runs it through Revit's external event; no server inside Revit | Built 26 Nov by Jeff. Spec `spec/features/revit_link.md` §9 |
| MAF-37 | The Revit link: a computer with Revit is linked to a person's account by a code approved on the site (no password in Revit); Revit gets the project's pump sets from the site and sends each check, with a picture, to the project's Fit check page, where the reviewers mark the set they choose | Device sign-in on the site's Worker, hashed tokens in D1, checks in R2; .NET HTTP in the add-in, no new dependency | Built 26 Nov by Jeff, tested end to end on a local Worker. Spec `spec/features/revit_link.md` |
| MAF-34 | The BOQ register: for each category of the BOQ, which lines an approved form already covers; one form covers a range, as a data sheet for 30 diameters of one pipe covers all 30 lines | Plain Python on the BOQ reader (MAF-23) and the forms of MAF-32 | Asked for by Luca on 20 Nov, after the online app. Built 26 Nov as MAF-36c: the project's BOQ page shows where each line stands and the forms that reach it |

A feature is done when it has a spec, passing tests and a review against the spec.

## 5. Who does what

| Person | Leads | Checks |
|---|---|---|
| Sahil | Integration, AI reading, documentation, evaluation | That the work matches the constitution |
| Jeff | The fit check in Revit (MAF-28 to MAF-30), merged on 17 Nov. Still to agree with Jeff [O]: the spec leaves two things open that fit his side: sustainability values for the checklist (LEED, BREEAM, VERDE) and the items the architect has to see (CL-10) | The design side of the checklist |
| Luca | Rules and checklist, reference answers, verifying the values the AI read | Engineering correctness |

All three of us share the research, testing and presentation.

## 6. Testing

Every check has unit tests with hand written cases, which Luca approves. Data tests make sure every value has a source, page and status, quotes stay short, and no name from the local names list ends up in Git. Reference answers are written before the tool's output is seen, live in `data/maf/reference/`, and are never used for tuning. And since the checklist was built from the register, we never evaluate it on the register. Each AI part is compared with the plain way of doing the same job, as listed in `mission.md` §8.

## 7. Risks

| Risk | What we do about it |
|---|---|
| Two packages are very few | 48 more from the same project are on the laptop, not read yet; results stay a demonstration until they are |
| All packages come from one project | We say so with every result; packages from other practitioners need the owning company's permission [O] |
| The AI misreads or misses a value | Every value starts as `extracted`, with page and quote; checks wait for a person to verify it |
| A rule goes out of date | Each rule carries its source, its status and the date it was read. By 16 Nov all 28 legal rules were read on the official text. One of them had been repealed three months earlier without anyone noticing (Law 10/1995), so since 17 Nov the rule watch (MAF-10) asks each rule's official source whether its act changed. [O] How often it runs |
| A general chatbot finds as much as RightFit | We measure it (MAF-20), keep the result whichever way it goes, and change course if it does |
| Luca built the checklist and is also the only reviewer | He writes the reference before seeing the tool; [O] a second reviewer |
| Scanned PDFs without text | They are read from the page image and marked for a closer check |

Changes to this file are recorded in `docs/decisions.md`.
