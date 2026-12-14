# Feature spec: the knowledge graph of products that come back (MAF-36)

Status: 26 Nov 2026. Luca asked for it and answered the questions the same day (section 10). First kinds: cables, pipes, valves and boilers. The first part of MAF-36a is built: the product lines read from the forms, the register of the previous project and the BOQ (`ingest/products.py`, `ingest/graph.py`, with tests), drawn for admins on the Inside RightFit page (section 7) and listed for the consultant's people on each project's Product lines page (section 6). MAF-36b is built: every file online carries its fingerprint, and a package's Readings step offers what a person confirmed on the same file in another package (section 6). MAF-36c is built: the BOQ page shows where each line stands, and a reviewer records on a package the answer its form got (section 6).

## 1. What it does

Some products come back from one project to the next: pipes and fittings, cables, insulation, valves, cable trays and conduits, radiators, perhaps boilers. For those, RightFit keeps what it learned in one project for the next: which product line was submitted, by which producer, in which form, with which documents, what the answer was, and which lines of the BOQ it covered. When the same product line comes back, the consultant sees that history beside the new package.

Pumps and air handling units are left out. The same unit with the same duty point almost never comes back in another project, so there is little to reuse (Luca, 26 Nov 2026). Boilers and valves are in (Luca, the same day).

## 2. Why

- the register of Luca's previous project holds 80 forms: 12 are pipes, 9 fittings, 7 valves and 2 insulation, from 7 pipe brands and 7 valve brands;
- the current project has 4 cable packages (two fire resistant E30 PH30, one NHXH, one FTP cat 6a), 2 insulation packages, a cable tray, a flexible conduit and junction boxes;
- a product line answered once, with documents still in date, need not be read and checked from nothing;
- one form covers a range, for example 30 diameters of one pipe, so the BOQ register (MAF-34) has to know which lines a product line covers.

## 3. The graph

A product line is the node everything hangs on. It is a producer, a kind (pipe, fitting, cable, insulation, valve, tray, conduit, radiator, boiler), a series or type designation (for example PPR PN20, NHXH E30, FTP cat 6a) and the range of sizes submitted (diameters, cross-sections, thicknesses).

| Node | What it holds |
|---|---|
| product line | producer, kind, designation, size range |
| project | as in RightFit online |
| form | number and revision, in a project |
| document | a fingerprint (SHA-256 of the file, and of its text), its kind, issuer, issue date, valid until |
| BOQ line | as `boq_line` online, never the price |

| Edge | Meaning |
|---|---|
| form submits product line | with the sizes submitted |
| form was answered | A, B or C, when and by which role: from the review online, or from the register |
| document supports product line | a declaration of performance, a technical approval or a certificate, found in a form |
| BOQ line asks for product line | same kind and designation, size within the range |
| form revises form | the chain of revisions |

What makes two descriptions the same product line, by kind (Luca, 26 Nov 2026):

| Kind | Same product line when these agree | Range |
|---|---|---|
| pipe | producer, material, pressure class, standard, and the use: drinking water or not; the series only when given | the diameters: a pipe data sheet usually lists many |
| cable | producer, type designation (NHXH, JE-H(St)H ...), fire behaviour (E30, E90, PH30, PH120, FE180), CPR reaction class, standard | the cross-sections or pairs: a catalogue page or data sheet usually lists many (NHXH in P20 lists about 24); some producers add one sheet per construction (P19), and a data cable has one construction (P23) |
| valve | producer, type (ball, gate, check, balancing ...), connection (thread, union, flange), pressure class, use | the nominal diameters |
| boiler | producer, series and fuel | the output powers of the series |

A part that a description does not give stays unknown, and two lines that differ only by an unknown part are a near match, shown as a question. A product line whose main part (a pipe's material, a cable's type, a valve's type, a boiler's series) is not given is never linked to anything.

An air damper (clapetă) is not a valve: a clapetă counts as a valve only when it holds water back (de reținere, de sens). PE written alone is the material only in capitals, since a lower-case "pe" is the Romanian "on"; a black pipe (țeavă neagră) is steel, and Zn is galvanised steel.

The graph is kept as tables in D1, next to the project's data. No graph database is needed: the nodes and edges are rows.

## 4. How it is filled, with no AI and no cost

- forms: `ingest/maf_form.py` reads each form's products (description, producer, type) for the 51 packages, and the register of the previous project gives description, brand and answers for its 80 forms;
- documents: a fingerprint of every file; its kind from the form's list of attachments, or from our page classifier, labelled as AI;
- BOQ lines: `ingest/boq.py`, as now, never the prices;
- normalisers, one per kind: plain rules that pull the designation and the sizes out of a description, such as `DN 20-110`, `Ø20x2.8`, `3x2.5 mm²`, `E30 PH30`, `cat 6a` or a thickness of `13 mm`; each rule has tests on made-up descriptions and is written with Luca;
- matching: two descriptions are the same product line when producer, kind and designation agree once normalised, by rules Luca approves. There is no fuzzy guess for a match that counts: a near match is shown as a question for a person.

## 5. Who sees it

What the graph holds is the consultant's knowledge, not a project's. It is shown to the consultant's own people across their projects, never to a contractor or subcontractor of another project. A document stays in its project: the graph keeps its fingerprint and what was decided, and opens the document only for a member of that project. A manufacturer's declaration of performance, which the CPR obliges it to publish, can be linked from its public source. Version 2026-11-26 of the data processing agreement (clause 1.4), of the privacy policy and of the terms says so (Luca, 26 Nov 2026). A project counts across projects only once a consultant of it has accepted that version or a later one; a project opened before keeps the version it accepted until then, and a consultant accepts the new one on the project's Product lines page. The page puts together only projects the viewer is a consultant of, and a locked one only with the team password, so nobody sees a project they are not in. A BOQ belongs to its project: the page shows this project's BOQ lines only.

## 6. What it shows

- on a package: this product line was answered B in another project, form IS 013 rev 1, on a date; its declaration of performance is the same file (same fingerprint) and still in date at delivery;
- an earlier approval lowers what is checked again (Luca, 26 Nov 2026): the readings confirmed on the same file in an approved form count as confirmed here, marked with where they were confirmed, while the documents are still checked for the new review and delivery dates;
- the same file in another package (built 26 Nov 2026, MAF-36b): every file online carries its fingerprint, the first 16 characters of its SHA-256, from the import on the laptop or from the upload on the site, so a file is recognised whatever it is called. On a package's Readings step, a reviewer sees each file that sits in another package of this project or, for the consultant's people, of their other projects (section 5), with the readings a person confirmed there. A reading counts as the same when it is the same thing, read on the same page of the same file, with the same value; a document's when its kind, issuer, dates and what it covers agree. Those are offered, never applied: a reviewer confirms them with one click, under their own name, and each keeps where it was confirmed first. A reading confirmed there with another value is listed as a difference, for a person to look at. The checks still judge the documents' dates for this review and delivery. For now the offer comes from any package, whatever its answer: online, RightFit keeps its own draft letter, not the answer the form got, so "confirmed in an approved form" waits until the answer is recorded;
- in the BOQ register (MAF-34): for each chapter, the BOQ lines covered by a product line already approved, by kind, designation and size range, and the lines still without a form;
- the BOQ register (built 26 Nov 2026, MAF-36c), on the project's BOQ page: every line with where it stands and the forms that reach it, filtered by chapter and by status, each status with its colour and its word. Approved: a form of this project covers it and got A or B; submitted: it waits for its answer; returned: its forms got C; approved before: not submitted here, the same product line got A or B in the earlier project (the consultant's people only, section 5); perhaps covered: a near match, a person decides; no form: a line of a kind RightFit reads, with no form; not matched yet: a kind RightFit does not match to forms yet. A line counts as covered by the product line rules above for cables, pipes, valves and boilers, and by the BOQ line RightFit found for each product of a read package. The answer a form got is recorded by a reviewer on its package (A, B or C, with who and when), apart from RightFit's draft letter and kept through an import from the laptop; one form approved among the revisions is enough;
- per producer: forms, returns and their causes, from the register and from the reviews online;
- the Product lines page of a project (built 26 Nov 2026), for the consultant's people only: each product line with what RightFit read, its sizes, the forms that submitted it and their answers, the documents that came with it and the lines of this project's BOQ it covers or might cover, from this project, the register of the earlier project and the consultant's other projects.

## 7. The page for admins: inside RightFit

Luca asked on 26 Nov 2026 for a page, and on 14 Dec 2026 for the process drawn like the knowledge graph, for admins only, that shows how RightFit and all its tools work, the way the hackathon app's Look inside explained its network with the network's own numbers. It sits in Management:

- the project's packages as bands, from their discipline to RightFit's draft and the reviewer's answer, the wider the band the more packages;
- where the time goes, package by package: upload, AI reading and active review as bars, each on its own scale (from `/timing`, `spec/features/package_timing.md`);
- the path of a package, drawn as columns joined by lines (its files, the products read from them, the checks, the rules, the draft, the reviewer's decisions, the answer), - the path of a package, drawn as columns joined by lines (its files, the products read from them, the checks, the rules, the draft, the reviewer's decisions, the answer), from the package the admin picks; Play walks it step by step, and dots run along its lines (Luca, 14 Dec 2026: other forms, with motion);
- every package at a glance: one bar per read package, its readings confirmed and to confirm, its open problems and questions, its draft letter and the reviewer's answer;
- from a finding to its rule and its page, for the same package, by problems and questions, pass once confirmed, passed, dismissed;
- the revisions: each earlier revision, the comments it got carried to the new one (resolved, open, to check) and the new revision;
- where the BOQ lines stand: a ring of the line statuses, then the project's forms, the BOQ chapters they reach and how many lines are approved, submitted, returned, perhaps covered or without a form;
- the fit check between Revit and the site: the pump sets, the linked Revit, the checks sent back and the set chosen;
- the tools: the checks engine, the checks with their rules, our two models, booster sizing, the revision comparison, the rule watch, the tools for agents, each in plain words (Luca, 14 Dec 2026: no one-line figures under the cards). The drawings come in column by column and dots run along their lines; with reduced motion asked for, nothing moves;
- the knowledge graph drawn: product lines in the middle, the forms of each project around them, the BOQ lines they cover, the documents that support them.

Management itself still never opens a project's data: the page shows a project only to an admin who is a member of it, with the team password for a locked project, exactly as the project's own pages do.

## 8. Phases

| ID | What | Done when |
|---|---|---|
| MAF-36a | The inventory: product lines from the 51 forms, the register and the BOQ, with the normalisers for cables and pipes first; a page online for the consultant | each kind's normaliser has tests, and the page lists the product lines with their forms, answers and BOQ lines |
| MAF-36b | Documents by fingerprint across projects, and confirmed readings offered for reuse | the same file in two packages is recognised, and a reuse needs a person's confirmation |
| MAF-36c | The BOQ register (MAF-34) on top of the graph | each BOQ line shows the approved product line that covers it, or none |


## 9. Tests

The normalisers on made-up descriptions (never a real company or project name), the matching rules, and who sees what: a consultant sees the graph across their own projects; a contractor or subcontractor never sees another project's history.

## 10. Questions, answered by Luca on 26 Nov 2026

1. Pipes: producer, material, pressure class, standard and use (drinking water or not), the series not necessarily; a data sheet usually lists many diameters.
2. Cables: studied on our own sheets; Luca approved the proposal in section 3 the same day.
3. An earlier approval may lower what is checked again.
4. Boilers are in; valves too.
5. Yes: clause 1.4 of the data processing agreement, with the privacy policy and the terms, all version 2026-11-26.
6. Yes: cables and pipes first, with valves and boilers.
