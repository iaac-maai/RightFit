# Feature spec: MAF checker for MEP equipment

Status: proposed by Luca on 28 Oct 2026, agreed by the team on 5 Nov 2026 (see docs/decisions.md).

## 1. What it does
RightFit checks a material approval form (MAF; in Romania "fișă pentru transmitere și aprobare materiale") for MEP equipment before the reviewer signs it. It reads every attached document, checks it against the law, the project's requirements and a checklist written from reviewers' past comments, and drafts a review that points to the page behind each finding. AI reads, rules decide, a person signs.

- user: the reviewer who signs the MAF, most often the consultant (also the site supervisor or the designer); the contractor can run the same check before sending;
- first families: pumps and air handling units, because we hold two complete real packages for them;
- not in this feature: visual search, product suggestions, doors, the space check.

## 2. How it fits the constitution
Unchanged: the data rule (value, unit, source, page, status, checked_by), deterministic checks in checks/ with no AI, results as pass, flag or unclear with sources, humans decide, nothing confidential in Git, decisions in docs/decisions.md, Python, pytest.

Changed by the team's decision: the first use case becomes the MAF review of MEP equipment instead of hood selection; the user becomes the reviewer instead of the interior designer; FEAT-02 and FEAT-03 (visual and keyword search) are not needed for it.

## 3. Inputs

### The MAF form
Romanian standard form, one per package, old .xls (read with xlrd in ingest/). Stored under "form" in the extracted JSON, with roles only, never company or person names.

| Form field | JSON field | P01 example |
|---|---|---|
| Formular Nr, Revizia Nr, Data | form_no, revision, date | IS 015, 0, 2026-03-16 |
| Disciplina, Grupa lucrari | discipline, works_group | INSTALATII SANITARE, ALIMENTARE CU APA |
| Denumirea, Producator / Brand, Model, Origine | items[]: name, family, brand, model, origin | Grup pompare apa menajera, pump, Grundfos, Hydro Multi-E 2 CME 15-2 U2 A-A-A-A-A |
| Pozitie in BOQ | boq_ref | IS06 |
| A se folosi la | items[].used_for, items[].duty (flow, head, units, duty and standby) | booster set: 1 duty + 1 standby, Q=15 m³/h, H=50 mCA |
| Detalii livrare | delivery_weeks | 3 |
| Atasamente (tip, nr pagini) | attachments_listed[]: label, pages | Declaratie de conformitate SLV1, 1 |
| Mostra transmisa | sample_sent | No |
| STATUS | status_scale | Aprobat; Aprobat conform notatii; Revizie si retransmitere; Neaprobat; Se solicita mostra |
| Signature boxes | signers (roles only) | subcontractor, general contractor, specialist designer, general designer, site supervisor, project manager, LEED consultant, client |

### Packages
| id | form | items | attachments |
|---|---|---|---|
| P01 | IS 015 rev 0 | water booster set Hydro Multi-E 2 CME 15-2 (1 duty + 1 standby, 15 m³/h at 50 mCA); stormwater pumps DPK.15.80.30.5.0D (P1/P2, 38 m³/h at 15 mCA); drainage pumps Unilift AP12.50.11.3 (3 l/s at 10 mCA) and AP12.40.06.3 (1 l/s at 10 mCA) | 4 data sheets, 2 declarations |
| P02 | IV 004 rev 4 | one AHU FläktGroup CAIRplus (supply 9000 m³/h, return 7000 m³/h) with DX coil; 2 outdoor units Hisense AVW-54HKFHH2; AHU kit HZX-6BEJ | AHU data sheet, outdoor unit data sheet, 2 Hisense declarations, AHU kit sheet, TÜV certificate, Eurovent certificate, 2 DX simulation reports (+6 °C, -15 °C) |

Originals in data/raw/P01 and data/raw/P02: git-ignored, never committed. Families: pump, ahu, outdoor_unit, dx_kit. From the second batch, with document rules only so far (12 Nov 2026): fire_damper, radiator, elastomeric_insulation, fire_detection_panel, visual_alarm_device, voice_alarm_control, voice_alarm_loudspeaker, fire_alarm_power_supply, cable.

### Project settings
location (RO or ES), review date, delivery date (form date + delivery weeks unless given), requirements from the specification or BOQ when available: the required pressure (bar) and, per pump application, the water temperature range the pump must take (°C).

## 4. Reading (ingest/)
An AI reader reads each attachment and writes data/maf/extracted/<package>.json.

Per document: file, pages, text_layer, languages, method (text or page image); doc_type (data_sheet, eu_declaration_of_conformity, declaration_of_performance, product_certificate, other_certificate, selection_report, drinking_water_approval (the Romanian sanitary approval or notification for contact with drinking water, or the EU declaration of conformity under Regulation (EU) 2024/370), manual, epd (an environmental product declaration under ISO 14025 or EN 15804), other); covers (the ranges or models it names; for declarations, the exact list declared); issuer, issue_date, valid_until; for declarations, the directives, regulations and standards cited; listed_as (the form's attachment label it corresponds to, or null).

Per item: the values in section 5, each as value, unit, source (file), page, quote (at most 15 words, never a name from data/raw/NAMES.txt), status and checked_by. Values read by the AI reader start as extracted. Luca verifies them in the app; verified values get status verified and checked_by Luca. A value not found is empty, with status unclear and a note on where it was looked for. Never guess. File names are never trusted for what a document is.

## 5. Values per family
- pump: application (booster, circulation for heating or cooling, dhw_circulation for hot water recirculation, dhw_charging between the hot water store and its heat exchanger, stormwater, drainage), model, product number, flow and head at the duty point, motor power P2, voltage, starting method, maximum working pressure (PN), liquid temperature range, controller or panel included, BMS communication (protocol; module included or optional), motor efficiency class if given, dimensions and weight of the set as delivered;
- ahu: model, airflow per unit, external static pressure, heat recovery type, heat recovery efficiency (as printed, with its standard), SFPint and SFPint_limit, filter classes (ISO 16890) for supply and extract, filter warning, energy class (Eurovent or RLT) if given, dimensions and weight, sound power (info); for a DX coil, its refrigerant's GWP and ODP if given;
- outdoor_unit: model, cooling and heating capacity, refrigerant, refrigerant charge, GWP and ODP if given, refrigerant leak detection if given, SEER and SCOP if given;
- dx_kit: model, compatible outdoor units, control and communication;
- the second batch families (fire_damper, radiator, elastomeric_insulation, fire_detection_panel, visual_alarm_device, voice_alarm_control, voice_alarm_loudspeaker, fire_alarm_power_supply, cable): the model only, for now; their checks look at the documents, not at values.

## 6. Checks (checks/maf/, plain Python, one test each in tests/)
Results: pass, flag, unclear, info. A check passes only on verified values; extracted or missing values give unclear. A check with no requirement to compare against gives info "no requirement given". Rules come from data/maf/rules.csv, resolved by location as in docs/jurisdictions.md.

| id | Check | Logic | Rules |
|---|---|---|---|
| D1 | Required documents | for each item, every document in data/maf/family_documents.csv for its family and the location chain is present (by doc_type and covers); an item whose family has no row in that table gives unclear, so it is never let through unchecked | data/maf/family_documents.csv |
| D2 | Declarations match the items | each declaration covers at least one submitted item; flag a declaration that covers none, and name the items left without one | EU-MACH-DOC, EU-LVD-DOC |
| D3 | Documents in date | valid_until on or after the review date, else flag; on or after the delivery date, else flag "renew before delivery"; no date: info | CL-02 |
| D4 | Documents are what the form says | each attachment's doc_type agrees with the label it is listed as; every listed attachment exists | practice |
| V1 | Duty point | data sheet flow and head at the duty point meet the form's duty, with no tolerance (the designer's margins are already in the duty) | ENG-DUTY-TOL |
| V2 | Pressure rating | PN at least the required pressure; no requirement: info | CL-05 |
| V3 | Liquid temperature | the pump's liquid temperature range covers the project's temperature range for its application; for hot water pumps with no project range, at least the temperature of the location's hot water rule (RO 60 °C, ES 70 °C); otherwise info, with the range from the data sheet | ANY-PRACTICE-LIQUID-TEMP, RO-I9-23-7, ES-RD487-DHW-70 |
| E1 | Ecodesign, ventilation units | heat recovery efficiency against EU-ECO-VU-HRS (or -RAC); SFPint at most SFPint_limit; filter warning present | EU-ECO-VU-* |
| H1 | Drinking water approval | a booster set or a hot water pump (dhw_circulation, dhw_charging) has a document approving it for contact with drinking water that names it; heating and cooling circulation pumps are not asked (Luca, 12 Nov 2026); flag if none; no rule for the location: unclear | RO-OMS275-DW, ES-RD3-DTU-DW (until 30 Dec 2026), EU-DW-DOC (from 31 Dec 2026) |
| C | Checklist | every item of data/maf/checklist.csv for the family, with its source rows as the reason | data/maf/checklist.csv |
| P | Consultant's rules | every active rule in data/maf/consultant_rules.csv for the item's family (and application, when the rule names one); see below | data/maf/consultant_rules.csv |
| Q | BOQ line | for each item, the line of the project's BOQ it answers, and each thing that line asks for, checked against the readings; see below | the project's BOQ files |
| R | Location reminders | the location's delivery documents (RO: declaration, quality certificate, guarantee; ES: CTE 7.2 and RITE 20) as info | RO-PRACTICE-DELIVERY, ES-CTE-7-2, ES-RITE-20 |
| G | Sustainability credits | what the package shows for LEED, BREEAM and VERDE: supply filter class (SUS-1), zero ODP (SUS-2), GWP at most 10 (SUS-3), refrigerant, GWP, ODP and charge stated (SUS-4), an EPD in the package or the library (SUS-5); a GWP the package doesn't state comes from data/maf/refrigerant_gwp.csv (Regulation (EU) 2024/573, blends by Annex VI) once Luca verified the rows, labelled as such (#35); always info with met, not met, missing or unclear, so it never changes the draft status; project-level sums wait for MAF-12 (docs/sustainability_values.md) | data/maf/sustainability.csv |

A value read by the AI and not yet confirmed that misses its limit in V1, V2, P or Q by no more than 5% (`READ_MARGIN`, Luca, 14 Dec 2026) is a question, not a flag: too close to decide from a reading. Confirmed, it is checked as above.

### Consultant's rules (check P)
Rules the consultant adds on top of the law and the checklist: preferences, not requirements, and the answer says so ("the consultant asks"). Luca, 12 Nov 2026: a control panel for pumps is such a preference, not in any normative; other examples are "pumps only Grundfos" or "balancing valves only IMI or Danfoss".

One row per rule in data/maf/consultant_rules.csv: rule_id (CR-01, CR-02...), family ("all" or families separated by ";"), application (optional, pump applications separated by ";"), kind, field, operator, value, unit, effect, text (what the reviewer reads), source, added_on, active (yes or no). Five kinds:
- brand: the item's brand is one of the brands in value ("Grundfos" or "IMI;Danfoss");
- value: the reading in field compares with value by operator (>=, <= or =), in the same unit; no reading, or another unit: unclear;
- document: the package has a document of type field that names the item;
- included: one of the readings in field ("controller_included|float_switch") is yes;
- reminder: always info, for what the reviewer checks by hand.

Effect when a rule is not met: B (a comment), C (revise and resubmit, blocking) or info. The consultant adds a rule and switches it on or off on the Rules screen; the rules apply to every package. Shortcut: one set of rules for every project and consultant; per project sets come when a second project needs different ones. The consultant can also type a rule in words ("pumps only from Grundfos"): an AI turns it into a row, shown as a sentence labelled AI, and nothing is saved until the consultant saves it. The AI is Claude, through the Claude command line on the laptop (no tools, structured answer); without it the consultant fills the form by hand.

### The BOQ (check Q)
The project's bill of quantities, one or more Excel files (.xlsx or .xls), sits in the project's boq folder, which is git-ignored because a BOQ holds prices (for the project of P01 and P02 that folder is data/raw/boq/). The reader (ingest/boq.py, no AI) finds the header row of each sheet (number, description, unit, quantity; producer and standards when the sheet has them) and keeps every line with a description; prices are never read.

- which line: the position the form names (`E02.ICS01.01`, `T03 pozitia 2 si 4`); when it names several, the one whose text is closest to the item (TF-IDF on character n-grams, cosine); with no position, the line in the form's sheet with the item's duty (Q=..., H=...), else the closest text, which the result marks as matched by text only; no BOQ sheet for the form's code: no Q result, and CL-04 says so. Chosen in a study on 24 products (eval/boq_matching/results_2026-11-13.md): the old duty rule found 4, positions then text found 24;
- what the line asks: an AI reads the line once and lists what it asks for, each as a consultant-style rule (included, brand, value, reminder) with the exact words it comes from; a reference model or "or equivalent" is a reminder, not a brand rule; the list is cached next to the BOQ files and labelled AI;
- the motor power in a BOQ is the designer's estimate, not a limit (Luca, 12 Nov 2026): shown as information;
- the check is deterministic: each thing asked is checked like a consultant's rule, from the readings; the BOQ line is AI output, so a result stays unclear until the reviewer confirms it ("would be" otherwise).

### The rule watch (MAF-10)
`ingest/rule_watch.py` (no AI, standard library) asks the official source of every legal rule in data/maf/rules.csv whether the act behind it changed since the rule was read (verified_on). The act comes from the rule's source link:
- EU: the Publications Office's notice of the act (Cellar): its consolidated versions, whether it is in force, and its end of validity. Its SPARQL endpoint refused requests from the laptop on 17 Nov 2026, and EUR-Lex does not answer scripts. The rows of harmonised standards are watched through Implementing Decision (EU) 2019/451, which cites, replaces and withdraws them;
- ES: the BOE open data service: the date the consolidated text was last updated, and the repeal date if there is one. An ELI link is turned into the BOE id through the BOE's own page;
- RO: the act's page on legislatie.just.ro, which lists the dates of its consolidated forms.

Each legal rule comes back as one of three results:
- changed: a version dated after verified_on, or an end of validity that the rule's valid_to does not have, with the date;
- not_checked: the rule has no source link to an act, or the source did not answer or sent something else. A failed answer is never read as unchanged;
- unchanged: anything else, with the date of the latest version.

Rules from practice and engineer inputs are not asked about. The watch only reads: it never changes a rule or its status, and a person reads a changed act again and decides. It asks each act once, about 15 acts in half a minute, from `python3 -m ingest.rule_watch` or the MCP tool watch_rules. The BOE date moves with any update of its record, so a change there can turn out to be technical. Shortcut: a version dated before verified_on but published after it is only seen with the act's next version; reading the amending acts' dates would close that gap. Run on 17 Nov 2026: all 28 legal rules unchanged.


### What changed since the previous revision (MAF-26)

A resubmitted MAF comes back as a new revision of the same form: P02 is revision 4 of IV 004, and P10 its revision 3. `ingest/revisions.py` pairs each attachment of the new revision with the one of the previous revision that it continues, with no AI:

- the same file, byte for byte, whatever its name: unchanged, and marked when it was renamed;
- otherwise the closest attachment by its text (TF-IDF on groups of 3 to 5 characters, cosine similarity of at least 0.5) or, for a scan, by the look of its first three pages (32 by 32 grey thumbnails, correlation of at least 0.8): changed, with how many of its pages kept exactly the same text;
- nothing close enough: new; an attachment of the previous revision that nothing continues: removed.

Pairs are one to one, the closest first. The previous revision is the package next to it with the same form number and the highest lower revision; the form itself is not compared. The review page shows the list under "Since rev N" in its header, and the MCP tool `compare_revisions` gives it to an agent. A pair is a hint: the reviewer opens both files before relying on it. The method is the similarity search of the AI Methods hackathon (code every item once, then look for the nearest code), with codes that need no training. The thresholds were set on P10 to P02, the only pair of revisions outside the frozen chatbot test set; P12 to P13 and P14 to P15 are in it and were not opened. No real pair of scans backs the look threshold yet (`eval/revisions/`).

## 7. Draft status (written rules, not a model; Luca confirms or changes them)
- Revise and resubmit (C): an item has no data sheet, or its data sheet does not show the submitted model, or a checklist item marked blocking is missing;
- Approved as noted (B): no C condition, but at least one flag or unclear; one note per flag or unclear;
- Approved (A): everything pass or info;
- Not approved and Sample requested: only the reviewer chooses them;
- the app always shows "draft, the reviewer decides" and the reason for the status; every reason is explained in docs/maf_status_reasons.md.

A missing declaration stays B until the reviewer approves it by hand (Luca, 29 Oct 2026).

In the earlier register, missing declarations led to a reminder for the delivery, not to a C (three such MAFs were approved). That is why a missing declaration is a flag (B), not a C.

## 8. Draft comments (checks/maf/comments.py)
One comment per flag or unclear, from a template per check, in English, in the tone of the reviewers' past comments. A language model may only rephrase them, never add values. Each comment is something the contractor can close on the spot: what is wrong, the pages where it shows (" See {file}, p. {n}."), and " To close: " the one document to send and the value it must show (`FIXES`). Example for D2: "The declaration of conformity attached for {covers} matches no product in the MAF. To close: attach the declarations for {items}." Idea from Concrete Evidence (iaac-maai/AAD_Research_Studio_03, `fixes.py`); the idea only, their code is AGPL.

## 9. Interface (app/)
One application over the checks, `app/review_server.py` with `app/review/`, which runs only on the laptop:
- Packages: the packages already read, each with its draft answer and what is left, and the packages not read yet; a search and a discipline filter;
- the review of one package, in three steps (Problems, Confirm readings, Answer), under a header with the form, the draft answer and its reasons, and how much is left;
- Problems: one finding at a time, grouped by product, then the whole package, then the AI suggestions, with the real page open beside it and the quoted line marked; the reviewer keeps it in the answer, marks it "not a problem" with a reason, or goes to the next; each decision is saved in the project folder with who took it and when, so it shows in any browser and to everyone who shares the folder;
- Confirm readings: document by document and page by page, each reading marked on the page, with a tick that records who confirmed it (checked_by); a page without a text layer says so and lists what to look for on it;
- Answer: the draft with one comment per issue, what was checked and what could not be checked; only here can the country and the dates be changed;
- exports: the answer, the confirmed values (item, value, unit, source, page) for the certification consultant and the O&M file, and the findings marked "not a problem" with their reasons;
- Packages also lists the BOQ files and takes a new one;
- Rules: the consultant's own rules first, in words or by hand, then every rule of the law for the location, with its source, its status and the dates it applies between;
- Add a package, Booster sizing and Standby test: the pump workflow of the midterm, as screens of the same application.

### Projects
The reviewer works on one project at a time and picks it in the rail; a new project needs a name and a country. Each project is a folder under data/projects/ (git-ignored, because it holds the client's documents; `--projects` points the application at another folder, such as a shared Google Drive folder):

    <project>/project.json   name, country (RO or ES), created; optional paths for packages, originals and boq
    <project>/packages/      the read packages (<package>.json) and, per package, a folder with its original files
    <project>/boq/           every BOQ of the project, read together, and the cache of what their lines ask
    <project>/decisions/     the reviewer's decisions on each package's findings (<package>.json): kept in the answer or not a problem, the reason, who and when

A package uploaded on "Add a package" can be saved into the project; it then shows as not read yet until the reader has been through it. A project's paths can point elsewhere: the project of P01 and P02 uses data/maf/extracted, data/raw and data/raw/boq, where they already are. Its decisions still sit in its own folder, never in the package files, which are in the public repository. With no project, the application shows those examples, and the decisions on them sit in decisions/ in the projects folder itself. Each finding is named by its check, product, document, rules and code, and for check Q by what the BOQ line asks, so a decision on one never closes another. Shortcut: the consultant's rules stay one set for every project; one set per project comes when a second project needs different ones.

## 10. Tests and evaluation
- pytest unit tests for every check, with hand written cases approved by Luca;
- a reference answer per package, written by Luca before he sees the tool's output, kept in data/maf/reference/ and never used for tuning;
- comparison: found by both, found only by the tool (real or not), missed by the tool;
- Luca's time to review each package by hand, against his time to check the tool's draft.

## 11. Data and privacy
- data/raw/ holds the originals and is git-ignored; so does data/projects/;
- a project's name is shown only on this laptop and never written into Git;
- the anonymised register of the earlier project stays outside Git, as docs/data_map.md says for the approval forms; docs/maf_register_findings.md keeps only counts and short anonymised examples, and the row ids (R01 to R80) refer to Luca's local copy;
- no client, project, company or personal names anywhere in Git; manufacturer names and model codes are fine;
- no prices.

## 12. Open questions
- the draft status rules (Luca);
- whether an ecodesign limit that is not met should be C instead of B, since such a unit may not be sold in the EU (Luca);
- whether the 0.76 that P02's data sheet prints under EN 13053 is the efficiency Regulation (EU) 1253/2014 means (Luca);
- whether the weight a BOQ line gives is a limit or the designer's estimate; the motor power is an estimate (Luca, 12 Nov 2026);
- which roles sit behind the four reviewer columns of the register (Luca);
- which LEED, BREEAM or VERDE values join each family's checklist: proposed in docs/sustainability_values.md and built as check G (Sahil, 1 Dec 2026), for Luca's review;
- the second batch: the electrical declaration of fire detection equipment, cable trays and conduits, fire resistant cables, pressure equipment and door hardware have no rule yet (docs/maf_rules.md);
- from 20 Jan 2027 a machinery declaration may be only a link in the instructions (Regulation (EU) 2023/1230 art. 10(8)); D1 does not look for one yet;
- how often the rule watch runs, and who reads its report (the team).

Answered since the first version: no tolerance on the duty point (Luca, 28 Oct 2026, ENG-DUTY-TOL); which pumps need a drinking water approval, and control panels as a consultant's preference, not a requirement (Luca, 12 Nov 2026); P01's pumps see no high temperatures, so V3 stays info for them; every legal rule, the CTE and RITE articles included, read on the official text (16 Nov 2026); RO-I9-23-7 links to the normativ's page on legislatie.just.ro, so the rule watch can check it (Luca, 17 Nov 2026).
