<h1 align="center">RightFit</h1>

<p align="center">
Checks a material approval form for MEP equipment before the consultant signs it<br>
Sahil Khan, Jeff El Khoury, Luca Obejdeanu<br>
IAAC MaAI01 · Operable Futures · 2026–27
</p>

<p align="center">
<a href="checks/"><img alt="Checks in plain Python, with no AI" src="https://img.shields.io/badge/checks-plain_Python,_no_AI-0E3B2E?style=flat-square&logo=python&logoColor=white"></a>
<a href="#where-ai-is-used"><img alt="An AI reader reads, a person confirms" src="https://img.shields.io/badge/reading-AI_reader,_a_person_confirms-0E3B2E?style=flat-square"></a>
<a href="#for-agents"><img alt="The checks as MCP tools for agents" src="https://img.shields.io/badge/agents-MCP_tools-0E3B2E?style=flat-square"></a>
<a href="web/"><img alt="RightFit online on Cloudflare Workers, with D1 and R2" src="https://img.shields.io/badge/online-Cloudflare_Workers-0E3B2E?style=flat-square&logo=cloudflareworkers&logoColor=white"></a>
<a href="web/"><img alt="The page in React and TypeScript" src="https://img.shields.io/badge/page-React_%2B_TypeScript-0E3B2E?style=flat-square&logo=react&logoColor=white"></a>
<a href="revit/"><img alt="The fit check in Revit, through pyRevit" src="https://img.shields.io/badge/fit_check-Revit_%2B_pyRevit-0E3B2E?style=flat-square&logo=autodesk&logoColor=white"></a>
<a href="https://blog.iaac.net/rightfit-ai-reads-rules-decide-a-person-signs/"><img alt="The story on the IAAC blog" src="https://img.shields.io/badge/story-IAAC_blog-EB6834?style=flat-square"></a>
</p>

RightFit checks a material approval form (MAF) for MEP equipment before the consultant signs it. It reads the documents attached to the form and checks them against the law in force, the project's bill of quantities (BOQ), a checklist built from past reviewers' comments and the consultant's own rules. Then it drafts the answer, with the page behind every finding. The reviewer decides and signs.

**[Open RightFit online](https://rightfit.hackathon-team6-cubicasa-app.workers.dev)** · **[Read the story on the IAAC blog](https://blog.iaac.net/rightfit-ai-reads-rules-decide-a-person-signs/)** · [the final presentation](https://htmlpreview.github.io/?https://github.com/iaac-maai/RightFit/blob/main/docs/presentation/index.html) · [the tools for agents](#for-agents) · [the fit check in Revit](#the-fit-check-in-revit) · [how it works: the backend](#how-it-works-the-backend)

![RightFit at work: a material approval form and its PDFs come in, a violet line reads the data sheet and marks the product number, the duty point and the BMS module, the findings appear one by one with their page, a red B stamp lands, approved as noted, and a person signs](docs/images/hero.svg)

<p align="center"><b>AI reads, rules decide, a person signs.</b></p>

## The problem

On the last project Luca worked on, 80 MEP approval forms went through review. 22 came back with notes or for resubmission, and 17 needed at least one revision (one of them needed six). A form usually came back after about 12 days. After the last reviewer had answered, it still sat for a median of 7 days before anyone sent it back to the contractor.

8 of those 22 returns were plain gaps in the package: a data sheet for a whole range with nothing marked, a technical approval past its date, pump panels without the BMS module. Someone has to find these by reading every PDF, and they are exactly the kind of thing a computer can point at.

## What it does

A project holds its MAF packages, its BOQ and its rules. For each package RightFit:

- reads the form (.xls) and every attachment, and keeps each value with its file, page, a short quote and a status. A value stays `extracted` until a person confirms it;
- checks the documents: the ones the law asks for, whether a declaration names the product, whether a certificate is still valid on the review date and at delivery, the approval for contact with drinking water where a pump needs one, and whether each attachment is what the form says it is;
- checks the values: the duty point, the pressure rating, the liquid temperature, the voltage, the sizes and the ecodesign limits of air handling units. Values compare as numbers with their measure, in any spelling, unit or range (see [how values are compared](#how-values-are-compared));
- checks how the parts work together: whether a pump needs a separate control panel (then BMS and the starting method come with the panel and are not flagged on the pump), whether the refrigerant of a DX coil matches its outdoor units (K1), whether the AHU's control signal matches the DX kit (K2), whether the DX kit is listed for the outdoor unit submitted with it (K3), whether the parts of an AHU outdoors stand the project's lowest outdoor temperature (O1), and whether an outdoor casing has a declared corrosion class (O2);
- on a reviewer's request, looks on the makers' sites for the papers a package leaves out (the EU declaration, the drinking water approval, whether PED or ATEX applies) and brings each one back as an AI suggestion with its link, page and quote, to accept or reject;
- checks the reviewers' checklist, the consultant's own rules and what the product's BOQ line asks for;
- follows the law in force on the review date. In Romania that is Law 10/1995 until 24 Aug 2026 and the construction Code (Law 169/2026) from 25 Aug 2026;
- on a resubmission, shows what changed since the previous revision of the form: the same files (renamed or not), the files that changed, and the new and removed ones;
- recognises the same file in another package by its fingerprint, and offers what a person already confirmed on it there;
- drafts the answer, A (approved), B (approved as noted) or C (revise and resubmit), with one comment per issue and the page behind each;
- marks on the BOQ where each line stands: approved, submitted, returned, or with no form yet;
- shows what the package does and does not show for the LEED, BREEAM and VERDE credits (check G), as information only: it never changes the draft letter. When the package names a refrigerant but not its GWP, the value comes from the table of Regulation (EU) 2024/573, labelled as such; Luca checked all 32 rows of that table on 15 Dec against the regulation's column of the Umweltbundesamt table;
- on a new revision, brings back the previous revision's comments, each marked resolved, not resolved or to check;
- shows red only when a document shows something wrong; what a data sheet does not state, or a value read just short of its limit, is a question for the reviewer, not a problem;
- says in each finding what closes it: the page where it shows, and the document or value the contractor sends back;
- counts the days each form has waited for its answer against the project's answer time (14 calendar days unless the consultant sets another) and lists the forms past it;
- times each package on the site (upload, AI reading, review up to the answer), on the package page and as a CSV;
- gives every approved pump a handover record with a QR code: the answer and its date, the values a person confirmed and the approved documents, and a pump passport, opened as a booklet from its QR code, where delivery, installation and warranty are entered by hand and confirmed by the reviewers.

A check passes only on confirmed values. Until then it shows what the result would be.

```mermaid
flowchart LR
    A["MAF package<br/>form and PDFs"] --> B["AI reads<br/>each value with its file,<br/>page and a short quote"]
    B --> C["The reviewer confirms<br/>what the AI read"]
    C --> D["Rules check<br/>law · checklist · BOQ ·<br/>consultant's rules"]
    D --> E["Draft answer<br/>A · B · C, one comment<br/>per issue, with its page"]
    E --> F["The reviewer<br/>decides and signs"]
    F --> G["The BOQ line<br/>shows the answer"]
    classDef ai fill:#ece9fb,stroke:#6250d6,color:#1b1446
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    classDef person fill:#fdeee4,stroke:#eb6834,color:#3d1a09
    class B ai
    class D,E,G rule
    class A,C,F person
```

Violet is AI, green is fixed rules, orange is a person. The same three colours are used in every diagram below.

## RightFit online, in four tabs

![A walk through RightFit online on the example project: the Overview with its numbers and the forms waiting, the scoreboard, the Packages list with RightFit's draft letter for each, a package's problems beside its page, confirming what the AI read, the answer ready to copy, an air handling unit at its fourth revision, and the rules searched for drinking water](docs/images/tour.gif)

<sub>Recorded on the example project, P01 and P02, the two packages whose readings are in Git. The PDF pages are stand-ins drawn from those readings: the real files stay out of Git.</sub>

Everything a reviewer does happens in RightFit online, at https://rightfit.hackathon-team6-cubicasa-app.workers.dev. A project opens on four tabs and a Library menu:

| Tab | What it shows |
|---|---|
| **Overview** | the numbers that matter (packages read, forms waiting for an answer, BOQ lines, fit checks), the forms waiting for you, the activity, the team, and a scoreboard |
| **Packages** | every MAF package, filtered by state and discipline, with RightFit's draft letter, a card for the one picked and a timeline of every answer; a package opens on its review in three steps |
| **Fit check** | the checks Revit sent, the options board, the right fit drawn on the plan, the way in, and the simulators |
| **BOQ** | every line of the bill of quantities, with where it stands, a search and filters; prices are never put online |
| **Library ▾** | **Rules** (the law's, the reviewers' checklist and the consultant's own), **Product lines** (the knowledge graph), **Booster sizing** and **Handover** (the approved pumps, each with its record, QR code and passport) |

### Overview and the scoreboard

The Overview answers "what is waiting for me" first: each form still without an answer, with its draft letter and its number of problems and questions, and the latest fit check. Below it the team, with what each role may do, and who can be brought in. The scoreboard counts what the team did with RightFit, never what RightFit did alone: the real problems kept in an answer, the packages answered and added, the floor freed by a smaller set swapped in Revit, how often a second reviewer agreed, and each person's active days, with a few badges (the first MAF checked, ten reviews, the first clash found in Revit).

### The Packages list: right-click and ticks

![The Packages list of the example project with a package right-clicked: Open, Open in a new tab, Copy the form number, Copy the link, Show the BOQ lines it covers, The answer form to save as PDF, Record the answer A, B or C, and Correct the form number or revision](docs/images/packages_menu.png)

Since 14 Dec every package, BOQ line and rule has a right-click menu. A package opens (or opens in a new tab), copies its form number or link, shows the BOQ lines its form covers, gives the answer form as a PDF, records the answer A, B or C, corrects the form number or revision, is read again or deleted. Each menu shows only what the person's role allows, by the same rules as the package's own page. Ticks pick several packages to read or delete at once. A BOQ line copies itself, shows only its chapter, section or status, finds its producer and opens the forms that cover it; a rule copies itself, opens the official text, or switches a consultant's own rule on or off.

### The review in three steps

![The review in three steps. 01 The problems: a declaration page gets its product line marked in red, and the finding D2 beside it says the declaration names SL1 and SLV, none of the items submitted. 02 The readings: P01's duty point, 15 m3/h at 50 m, is violet and dashed until a person ticks it, then black and solid, while the maximum pressure, 10 bar, stays violet. 03 The answer: a red B stamp, approved as noted, four comments, a button to copy the answer, and a person signs](docs/images/steps.svg)

A package opens with RightFit's draft letter at the top, "not an answer yet", and why it is that letter. Then three steps:

1. **The problems.** The page of the document sits large beside the work, with the quoted lines marked; a click on a problem turns to its page. Every PDF also opens in the browser's own viewer at the cited page, with its page thumbnails, each quoted phrase listed once to copy for Cmd+F, and a second document beside it on the whole screen. Each problem is kept in the answer or marked not a problem, with the reason. The products are drawn as cards (their size and weight when the documents give them) and each duty point as asked against offered.
2. **The readings.** What the AI read, line by line or a whole page at a time. Violet with a dashed line is what the AI read, black with a solid line is what a person confirmed. Every file carries its fingerprint, so the same file is recognised in another package whatever it is called: the reviewer confirms what a person already confirmed on it there with one click, or sees what was read differently.
3. **The answer.** The comments in order, ready to copy or to download, or the MAF form filled in with the status and comments as a PDF, with the confirmed values and what was marked not a problem. Once the form is signed, the reviewer records the answer it got (A, B or C), and the BOQ shows it.

Every tick and every decision runs the checks again, online, in a fraction of a second (see [how it works](#how-it-works-the-backend)). The review and delivery dates can change, and the checks follow the law in force on them. On a resubmission, "Since revision 3" lists each file as unchanged, renamed, changed, new or removed, and the previous revision's comments come back, each resolved when its check now passes on confirmed readings, not resolved when it still flags, or to check (`web/worker/carry.ts`, no AI).

### The BOQ: where each line stands

![The BOQ page: a search for pipe pp-r dn20 is typed, the status counts change and the list folds to the one line that matches, with its words lit up](docs/images/boq.svg)

The BOQ tab has every line of the project's bills of quantities, read from the project's .xls files: the execution quantity, the chapter headings, and the lines written "IDEM" that repeat the one above (`ingest/boq.py`). Each line says where it stands, from the forms that cover it and the answer a reviewer recorded on each package:

| Where it stands | Meaning |
|---|---|
| Approved | a form that covers it got A or B |
| Submitted | a form covers it, with no answer yet |
| Returned | the form that covers it got C |
| Approved earlier | the same product line was approved in the consultant's earlier project |
| Perhaps covered | a form names the same product line, but not this size for sure |
| No form | nothing submitted for it yet |
| Not matched yet | RightFit could not tell |

The search finds every word typed, in any order, with or without diacritics, "DN 20" as "DN20" and Ø as Φ. It filters by file, by chapter and by state, and hides the lines with quantity 0 unless asked. Cables, pipes, valves and boilers are matched by their product line with fixed rules; pumps and air handling units by the BOQ line their package names. The register asks no AI, and no price leaves the laptop.

### The rules

<p align="center"><img alt="The Rules page searched for drinking water: none of the consultant's own rules matches, and two rules of the law do, the Romanian order on products in contact with drinking water and the EU regulation, each with its source, what it applies to and when it was read in the official journal" src="docs/images/rules_search.png" width="900"></p>

The Rules page (Library ▸ Rules) has the consultant's own rules first, switched on or off, then the 28 rules of the law and practice with their source, what they apply to, the dates they apply between and when each was read in the official journal, then the reviewers' checklist. One search box finds a rule by a word, a law, a product or an id. A consultant's rule is a preference: the answer says "the consultant asks", never that the law asks. A rule not read in the official text is never presented as a legal requirement.

### The fit check, and the right fit

![The right fit: a plant room in plan with its door swing and a tank; the set in the model clashes, candidate 06 does not fit, candidate 04 fits but does not serve the building, candidate 02 fits and serves it, and the floor it gives back is hatched green](docs/images/right_fit.svg)

The MAF review checks what a product is; the fit check shows where it goes. It runs in Revit, in the project's own model (details [below](#the-fit-check-in-revit)), and every check comes to the project's Fit check tab through the Revit link. There RightFit:

- finds **the right fit**: among the candidate sets, the smallest that serves the building (one pump alone carries the duty, S5) and fits the room (S1 to S4), and says why every other one was left out;
- draws the **options board**: every candidate in the same room, each with its verdict, and for the one picked the check by check table that says where each answer comes from (the Revit model, the data sheet as read, the consultant's service space, the BOQ) and which rule it uses;
- draws **what it does to the room**: the two plans side by side, the floor given back, the smallest room that still works, the floor split into equipment, set, service space, door swing and free floor, and the two sets in 3D at the same scale;
- draws **the way in** on the project's floor plan (from the DXF drawing, `ingest/floor_plan.py`): the route a set is brought in by, drawing itself door by door, with the set's footprint travelling along it and each door and the narrowest passage saying whether it gets through (`ingest/delivery_route.py`);
- sends a set back to Revit: **Preview in Revit** draws it in the person's own open model, **Place in Revit** swaps it in after they confirm there.

<p align="center"><img alt="The options board: seven made-up candidates in the same room, the set in the model, the right fit, one that fits but is larger, two that do not serve the building, one that does not fit and one whose need is unknown; below, for Maker Low, fits the room with a tick, serves the building with a cross, one pump gives 44 m where the building needs 50 m, and the table of S1 to S6 with where each answer comes from and its rule" src="docs/images/options_board.png" width="900"></p>

<sub>The options board on a made-up room and made-up sets.</sub>

**Simulators.** Fit check ▸ Simulators has three: the room in 3D, where a set can be dragged across the floor and turned while a quick look on boxes says whether it still clears the walls, the equipment and the door swing (a simulator, not the check: S1 to S4 in Revit decide); the building's water, a section through an illustrative 11 floor building showing how the picked set lifts the water to the top tap at the peak hour; and **augmented reality**: a QR code opens the set at real size on a phone (Quick Look on iPhone, Chrome on Android), standing on the floor with the floor it takes marked, alone or with a technician servicing it and a motor lifting out. The AR link carries only the set's sizes, so it opens with no account and no project data.

### Product lines and booster sizing

Since 26 Nov RightFit keeps a knowledge graph of the products that come back from one project to the next: pipes, cables, valves and boilers. Pumps and air handling units stay out, because the same unit with the same duty point almost never comes back. Fixed rules read each product line (producer, type, sizes) out of the forms, the register of the previous project and the BOQ lines, with no AI and no cost (`ingest/products.py`, `ingest/graph.py`, spec `spec/features/knowledge_graph.md`), and the import puts the graph online. **Product lines** (Library) is that graph for the consultant's people: the products that come back from one project to the next (pipes, cables, valves, boilers), with what RightFit read, their sizes, the forms that submitted them and their answers, their documents and the BOQ lines they cover, also from the consultant's other projects that accepted the data processing agreement of 26 Nov 2026. **Booster sizing** gives the peak flow and head a building needs from its flats, floors and supply, the submitted set's curve against it and the catalogue sets that fit; it comes from the midterm's pump tools. The standby test, the other pump tool, runs when a pump package is added on the laptop.

## How it works: the backend

### The parts and how they talk

```mermaid
flowchart LR
    subgraph people["People"]
        U["Consultant, reviewers,<br/>contractor, subcontractors"]
        PH["A phone<br/>AR, from a QR code"]
    end
    subgraph laptop["A laptop, for development"]
        L["Laptop app<br/>app/review_server.py<br/>scans with OCR"]
        AI["AI reader<br/>a language model,<br/>through the Claude<br/>command line"]
        M["Our two models<br/>scikit-learn,<br/>page type and family"]
        MCP["MCP server<br/>app/mcp_server.py<br/>7 read-only tools"]
    end
    subgraph win["The Revit computer"]
        R["pyRevit add-in<br/>Check Pump, Next Option,<br/>Swap · S1 to S6 in Python"]
    end
    subgraph cf["Cloudflare"]
        W["Site Worker<br/>TypeScript · Better Auth<br/>accounts, roles, team password,<br/>the MAF checks, no AI"]
        E["Python engine<br/>a Python Worker<br/>form reader, validator,<br/>booster sizing, no AI"]
        AIW["AI reader and finder<br/>a language model<br/>through the Anthropic API"]
        D[("D1 · SQL<br/>projects, people,<br/>packages, BOQ lines")]
        S[("R2 · private bucket<br/>files, page images,<br/>reviews, graph")]
    end
    U -->|"Google or email"| W
    PH -.->|"public /ar link,<br/>no project data"| W
    W <-->|"the form, the reader's<br/>prompt and its validator"| E
    W -->|"PDF text, prompts"| AIW
    W --> D
    W --> S
    L --> AI
    L --> M
    L -->|"import_project.py<br/>files and readings"| S
    L --> D
    R <-->|"Revit link<br/>a token per computer"| W
    A["An agent"] --> MCP
    classDef ai fill:#ece9fb,stroke:#6250d6,color:#1b1446
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    classDef person fill:#fdeee4,stroke:#eb6834,color:#3d1a09
    class AI,M,AIW ai
    class E,R,MCP rule
    class U,PH,A person
```

The site is one Cloudflare Worker that serves the React page and answers `/api/...`. Before it reads D1 or R2 it checks the account, that the terms were accepted, the person's role in the project and, for a locked project, the team password. Since 9 Dec the MAF checks run in that Worker: `web/worker/maf_checks.ts` and `maf_review.ts` are `checks/maf/`, `app/review_core.py` and `app/engine.py` ported line by line to TypeScript. The Python stays the original, and a test (`web/worker/maf_engine.test.ts`) runs both on P01, P02 and 400 made-up variants on every push and fails on any difference. The Python engine is a second Worker with no address of its own, which only the site's Worker can call: it keeps the booster sizing, reads the form (.xls) and checks the AI reader's answer. A package can be added on the site and read there too: **Read with RightFit** takes the text of each PDF page with pdf.js, asks the AI reader (Sonnet, through the Anthropic API) and refuses any answer the validator rejects; every value stays `extracted` or `unclear` until a person ticks it. A package goes in as its files, as one zip or as several zips at once (each its own package, read one after another). The reader quotes a value only the form states from the form itself, takes a pump's duty point from the data sheet, and finds the package's BOQ lines by duty point, then by the form's position; a BOQ file can be added or replaced on the site too, its lines kept without prices. Until its answer is recorded, a package added on the site can be read again, have a file taken out, have its form number and revision corrected, or be deleted. Scans that need OCR, the page marks and the page images still come from the laptop, which reads a package with the Claude command line and puts the project online with one button (`web/scripts/import_project.py`), sending only what is new and keeping what was confirmed or decided online. **Find what's missing** on a package asks the same model, with web search, for the papers the package leaves out (`web/worker/find.ts`). Agents reach the same checks through the MCP server (`app/mcp_server.py`), which only reads.

It is built like the AI Methods hackathon app, a Cloudflare Worker with a React page, Better Auth and D1, on Luca's Cloudflare account. On the laptop it runs with `npm run dev` in `web/`, and `npm test` there runs its 172 tests; [`web/README.md`](web/README.md) has the steps.

### One tick, there and back

![One tick, there and back: the reviewer ticks a reading, the site Worker checks the account and role and sends the change with the readings, decisions and rules to the checks engine, the new review comes back, is stored, and the page shows the draft letter checked again](docs/images/round_trip.svg)

```mermaid
sequenceDiagram
    autonumber
    actor Rev as Reviewer
    participant P as Page (React)
    participant W as Site Worker
    participant E as MAF checks (TypeScript, in the Worker)
    participant DB as D1 and R2
    Rev->>P: ticks a reading, or keeps a finding
    P->>W: POST the change
    W->>W: account, terms, role, team password
    W->>DB: the package's readings, decisions, BOQ lines, rule tables
    W->>E: one review and the one change
    E->>E: apply the change, run every check, draft A, B or C
    E-->>W: the new review (it keeps nothing)
    W->>DB: store the review and the activity
    W-->>P: the new review
    P-->>Rev: the letter, the comments and the counts, again
```

### Where AI is, and where it is not

```mermaid
flowchart TB
    subgraph read["Reading, with AI"]
        direction LR
        R1["AI reader<br/>values, quotes, pages<br/>from the PDFs"]
        R2["Page classifier<br/>what kind of page"]
        R3["Family classifier<br/>which product family"]
        R4["Rule in words<br/>to a rule row"]
        R5["What a BOQ line asks<br/>to items to check"]
        R6["Find what's missing<br/>papers on the makers'<br/>sites, web search"]
    end
    subgraph gate["A person"]
        G1["confirms each reading:<br/>extracted to verified"]
        G2["saves the rule,<br/>or not"]
    end
    subgraph decide["Deciding, with fixed rules"]
        direction LR
        C1["D1 to D4<br/>documents"]
        C2["V1 to V3, E1<br/>values, ecodesign"]
        C3["C, P, Q<br/>checklist, consultant,<br/>BOQ"]
        C4["H1<br/>drinking water"]
        C6["Control panel, K1, K2, K3,<br/>O1, O2<br/>parts working together"]
        C5["S1 to S6, K1 to K3<br/>fit check in Revit"]
        ST["draft_status<br/>A, B or C"]
    end
    R1 --> G1
    R2 --> G1
    R3 --> G1
    R5 --> G1
    R6 --> G1
    R4 --> G2
    G1 --> decide
    G2 --> decide
    C1 & C2 & C3 & C4 & C6 --> ST
    ST --> H["The reviewer decides and signs"]
    classDef ai fill:#ece9fb,stroke:#6250d6,color:#1b1446
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    classDef person fill:#fdeee4,stroke:#eb6834,color:#3d1a09
    class R1,R2,R3,R4,R5,R6 ai
    class C1,C2,C3,C4,C5,C6,ST rule
    class G1,G2,H person
```

Everything in `checks/` is plain Python with no AI and no network: the same package and the same dates give the same result every time, and every result names its rule and that rule's status. The AI only reads, and what it reads counts only once a person confirms it. Every AI output is labelled as AI output on the page.

### How our own models work

RightFit has two models of its own, trained from scratch with scikit-learn on real packages (`model/`). They are not neural networks: each is a TF-IDF text representation followed by a logistic regression, which is a single linear layer with a softmax at its end. We chose that on purpose. With the few labelled examples we have (21 form rows for 13 families, for the family model), a deep network would learn them by heart; a linear model trains in seconds on a laptop, and its weights show which words made it choose.
 Neither is used online: since 9 Dec the AI reader reads every page there, and the page classifier is left only as a tool for agents on the laptop.
```mermaid
flowchart LR
    T["The text of one PDF page<br/>(or one form row)"] --> N["normalize<br/>lower case, no diacritics,<br/>single spaces"]
    N --> C["character 3 to 5-grams<br/>'dec', 'ecl', 'cla', ..."]
    N --> Wd["words and word pairs<br/>'declaratie', 'de conformitate'"]
    C --> TF["TF-IDF<br/>a weight for each n-gram:<br/>frequent here, rare elsewhere"]
    Wd --> TF
    TF --> X["one long vector x<br/>thousands of numbers,<br/>almost all zero"]
    X --> LR["logistic regression<br/>score per type = w · x + b<br/>softmax to probabilities"]
    LR --> O["for example<br/>data sheet 0.81<br/>declaration 0.09<br/>certificate 0.04 ..."]
    O --> K["the page type,<br/>labelled as AI output"]
    classDef ai fill:#ece9fb,stroke:#6250d6,color:#1b1446
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    class LR,O,K ai
    class N,C,Wd,TF,X rule
```

Training finds one weight per n-gram for each page type, balanced so a rare type counts as much as a common one. Character n-grams let it read words cut by a bad PDF text layer, or written with and without diacritics. Each model is scored once, on locked pages it never saw, against the plain way (keyword search, or the family's own words); the scores are in [where AI is used](#where-ai-is-used). The trained files are not in Git, because they keep words learned from real documents; they are in a private repository on Hugging Face.

The AI reader is a different thing: a general language model (through the Claude command line on the laptop, or the Anthropic API online), asked for each value with its unit, the file, the page and the quoted line, as JSON. Its answers are kept as `extracted` and count only once a person confirms them; a stricter schema and validator for it are in review.

### Inside RightFit, drawn from a project's own data

Management has a page for RightFit's own team, Inside RightFit, that draws how RightFit works with the numbers of a project the admin is a member of (`web/src/pages/InsideFlows.tsx`, since 14 Dec). The diagrams come in column by column and dots run along their lines; they stay still for people who ask their system for less motion.

![The path of package P01 played step by step: its seven files, what was read from them, the 14 checks, the rules behind them, draft B, the reviewer's three AI ideas to decide and the answer; each step is picked in turn and explained below with the package's own numbers](docs/images/inside_path.gif)

<sub>Play the path: the package, the readings, the checks, the rules, the draft, the reviewer and the answer, each step with the package's own numbers. Recorded on the example project, P01 and P02.</sub>

![From a finding to its rule and its page: P01's three red problems and its dashed questions, each joined to the rule behind it and to the file where it is found](docs/images/inside_finding.gif)

<sub>From a finding to its rule and its page: red is a problem a document shows, dashed violet a question for the reviewer.</sub>

The page also draws the project's packages as bands from their discipline to RightFit's draft and the reviewer's answer, every package as a bar of its readings (confirmed or to confirm) and its open findings, the revisions with the comments carried from the previous one, the time each package took (upload, AI reading, active review), where the BOQ lines stand as a ring, and the fit check between Revit and the site.

### How a value travels

```mermaid
stateDiagram-v2
    direction LR
    [*] --> extracted: the AI reads it,<br/>with file, page and quote
    extracted --> verified: a person ticks it
    extracted --> unclear: not stated in the documents
    verified --> [*]: checks may pass
    unclear --> [*]: checks say unclear
    note right of extracted
        a check on it shows
        what it would say,
        never pass
    end note
```

### How values are compared

Since 14 Dec a value compares as a number with its measure, whatever way the form, the data sheet or the BOQ prints it (`checks/maf/checks.py`, `measure`, `amounts`, `compare_amounts`, `compare_sides`; rules set by Luca):

| What is asked | What the document gives | Result |
|---|---|---|
| 400 V | a rated range of 380 to 415 V | pass: the range covers it |
| a head of 50 mCA | a pressure in bar | compared, with 1 bar = 10 mCA |
| PN 10 | PN 16 | pass: a higher rating than the minimum passes |
| a flow and a head (the duty point) | the data sheet's operating point | pass only when the data sheet gives at least what is asked; more flow or head passes |
| a limit with ≥ or ≤ | a range | pass when any part of the range reaches the limit |
| sizes, such as 2000 × 1000 × 2200 mm | the product's sizes | side by side: one limit for every side, or each side against its own |
| a class, such as IE3 | "IE3 premium efficiency" | pass: the word is found inside the longer text |
| m³/h, mc/h, mCA, mH2O, °C ranges such as "0 .. 40 °C" | any of these spellings | the same units |

Different measures never compare, and text that names no known unit stays unclear, with what was read. Red is kept for what a document shows to be wrong; a data sheet that does not state a value gives a question for the reviewer, not a problem. A booster set with no drinking water approval in the package is a question too. Reviews made with older checks run again when they are opened, so a package shows today's rules.

### How the draft letter is decided

```mermaid
flowchart TD
    A["Every check's result<br/>pass · info · flag · unclear"] --> B{"A blocking check flags?<br/>no data sheet naming the model,<br/>a blocking checklist item missing"}
    B -->|yes| C["C · Revise and resubmit"]
    B -->|no| D{"Any flag or unclear,<br/>or an AI suggestion<br/>the reviewer added?"}
    D -->|yes| E["B · Approved as noted"]
    D -->|no| F["A · Approved"]
    C & E & F --> G["A draft: the reviewer<br/>changes it and signs"]
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    classDef person fill:#fdeee4,stroke:#eb6834,color:#3d1a09
    class A,B,C,D,E,F rule
    class G person
```

Written rules, not a model (`checks/maf/status.py`). Only a flag from a document that shows something wrong is red; what a document leaves unsaid is a question. The letter is computed twice: on the values as they stand, and on what they would be once confirmed.

### The Revit link

```mermaid
sequenceDiagram
    autonumber
    participant Rv as Revit (pyRevit)
    participant W as RightFit online
    actor Pe as The person, in a browser
    Rv->>W: Connect this computer
    W-->>Rv: a short code, a long secret
    Rv->>Pe: opens the approval page
    Pe->>W: signs in, checks the code, approves
    Rv->>W: asks again with its secret
    W-->>Rv: a token, given once (only its SHA-256 is kept)
    Rv->>W: Send project data: the pump sets
    Rv->>Rv: Check Pump: S1 to S6 in the room
    Rv->>W: the check, its results and a 3D picture
    Pe->>W: Preview in Revit, on the Fit check tab
    W-->>Rv: the command, for that person's linked Revit
    Rv->>Rv: draws the set in the open model
```

Revit never sees a password; a token acts for one person with their role in each project, and unlinking the computer stops it at once. The makers' families and the project's Revit files stay on the computer that runs Revit.

## The fit check in Revit

Jeff's part, merged on 17 Nov 2026 and grown since: `revit/` and `checks/space/`, with its specs in `spec/features/revit_fit_check.md`, `revit_link.md` and `right_fit.md`. It runs inside the project's own Revit model through pyRevit, a free add-in that runs Python in Revit, on the Windows computer that has Revit.

The architect clicks the pump set in the model. RightFit finds the room it stands in, also in a linked model, and reads the room's outline and height, its doors, everything else standing in it, the pipes that end at the pump and the pump's circuit. It checks the set where it stands and lists how each alternative from the data sheets would do in the same place:

| Check | Question | Rule and its status |
|---|---|---|
| S1 | Does the set stand inside the room and under its ceiling? | I9-2022 art. 19.2 |
| S2 | Does it hit anything drawn in the model, the door swings included? | I9-2022 art. 19.2 |
| S3 | Is the service space around it free? | the consultant's own figures for the project; there is no legal one |
| S4 | Does it go through a door of the room, standing, on its narrow side? | I9-2022 art. 17.11 |
| S5 | Does one pump alone give the building's flow at its head, read on the data sheet's curve? | I9-2022 art. 6.56 |
| S6 | Is there an approval for contact with drinking water? | Order MS 275/2012, read on the official text |

The rules in `data/space/rules.csv` were approved by Luca on 26 Nov 2026, with the values of the IS 015 candidates.

```mermaid
flowchart LR
    A["Click the pump<br/>in the Revit model"] --> B["RightFit reads its room<br/>doors, contents,<br/>pipes, circuit"]
    B --> C["S1 to S6<br/>fits the room, clashes,<br/>service space, door,<br/>one pump, drinking water"]
    C --> RF["The right fit<br/>the smallest set that<br/>fits and serves"]
    RF --> D["Next Option<br/>each alternative<br/>in its place"]
    D --> E["Swap, once you confirm<br/>Ctrl+Z puts it back"]
    E --> F["K1 to K3<br/>pipes, circuit, weight"]
    C -.->|"Revit link"| O["The Fit check tab<br/>online"]
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    classDef person fill:#fdeee4,stroke:#eb6834,color:#3d1a09
    class B,C,RF,F,O rule
    class A,D,E person
```

Next Option shows each alternative in the pump's place as a preview: the maker's Revit family or 3D DWG when the project has it, otherwise a stand-in drawn from the catalogue sizes. A family is drawn from a shape saved once by Prepare Models, because loading the makers' families froze Revit; `revit/README.md` says how. Swap puts the chosen alternative into the model once the architect confirms it. It keeps the mark and comments, writes RightFit's verdict into the element and shows what the swap changes: pipe ends that no longer meet the set (K1), more motor power on the circuit, which goes back to the electrical engineer (K2), and the change in weight, which goes to the structural engineer (K3). Ctrl+Z undoes the whole swap.

The checks are the same plain Python file the tests run, with no AI and no network. A value read from the model counts as the design's own; a value from a data sheet stays `extracted` until a person confirms it, and until then a verdict is what the check would say. Every result names its rule and the rule's status, and the report says that RightFit does not certify. The project's own data (the alternatives, the service space, the makers' files) stays in `data/projects/<project>/revit/`, outside Git. It has been tried by hand in Revit 2026 on a test room built from D-04 (`docs/decisions.md`, 17 and 30 Nov), not yet on the project's model.

What the review of the code on 17 Nov 2026 found:

- the door check takes the door's width parameter, not the clear opening, so a set within a few centimetres of the width passes and may still not get through;
- the circuit check compares the motors' output power, not the power they draw, so a less efficient set with the same motors adds load without a flag;
- every door is taken to open into the room and every obstacle as a box along the model's axes, so a diagonal pipe or a turned set can show a clash that is not there; these are false alarms, never missed clashes;
- a set whose data sheet leaves a size empty stops the check with an error, and Test Room deletes any room named like the test room, so it must not be pressed in the project's model; both are to fix before it is used on the project's model.

## Where AI is used

AI reads, rules decide. The reading is probabilistic, so every AI part is measured against the plain way of doing the same job. The checks are deterministic: the same package gets the same result every time, and every result names its rule.

| Job | Done by | Compared with | Result so far |
|---|---|---|---|
| What kind of document each PDF page is | Our own classifier, trained from scratch | Keyword search | 62 % of pages right against 35 %, on 184 locked pages of real packages; on set A (111 pages of P01 and P02), scored once, 68 % against 27 %, macro F1 0.70 against 0.47; set B not scored. Not used online: only the laptop's `classify_pages` tool for agents |
| Which product family a form's row belongs to | Our second classifier, trained from scratch on 21 rows | The family's words (keyword rule) | 28 of 37 locked rows right, against 35 for the words: the words win, so the model is not used and is marked retired on its card |
| Which products each document covers | AI matching | Text matching | The same answer on all 51 pairs; the AI also says how a document covers a product |
| Reading values from the documents | AI reader, whose answer a validator refuses when a quote is not on its page, is too long or claims a value is verified (`ingest/validate_reading.py`) | A person | The reader gate (`eval/reader_gate/`), since 14 Dec: against the 95 values Luca confirmed on P01 and P02, 71 right, 14 wrong, 10 missed and 1 invented. A change to the reader's instructions, the shape of its answer or its model fails the tests until it scores no worse |
| Finding the papers a package leaves out | AI with web search (Find what's missing), labelled as AI output | A reviewer searching the makers' sites | Not measured; each paper found is accepted or rejected by a person |
| Turning a rule typed in words, or a BOQ line, into items to check | AI, labelled as AI output | | Not measured; the reviewer sees each item before it counts |
| The whole review | RightFit | General AI chatbots | The protocol was written before any run (`eval/chatbot_baseline/`). Scored on P01 and P02 on 9 Dec ([`results.md`](eval/chatbot_baseline/results.md)): every chatbot run answered C on both, RightFit B, Luca A. Chatbots found more real problems on P02, but most of their findings were not worth raising (52 groups against 15 real); RightFit raised 4 against 8 and gave no wrong page or quote. A demonstration: both packages helped build the rules |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/models-dark.svg">
  <img alt="Our own models against the plain way, scored once on locked data. Page type, 184 pages: our model 62 %, keywords 35 %. Product family, 37 rows: our model 76 % (28 of 37), family words 95 % (35 of 37)" src="docs/images/models.svg">
</picture>

More in [`spec/constitution/mission.md`](spec/constitution/mission.md) §8 and in [`eval/`](eval/). The trained models are not in Git: the page classifier keeps the words it learned from real documents, and a few of them are names. They are in a private repository on Hugging Face, `lucaobejdeanu/rightfit-models`, with a card that explains them, last brought up to date on 16 Dec. Neither model is used online: since 9 Dec the AI reader reads every page there, and the page classifier is left only in the laptop's MCP tool `classify_pages`.

The two models taught us two things. The first page classifier learned only from public manufacturer PDFs and found 15 % of the data sheet pages of real packages; trained on real packages as well, the second finds 69 %, so a model has to learn from pages like the ones it will read. And words written by someone who knows the trade can beat a model that had too few examples: with 21 training rows for 13 families, the family model got 28 of 37 locked rows right, the family's words 35.

## Who gets in, and what they see

RightFit online has been live since 20 Nov 2026 (`web/`, spec `spec/features/rightfit_online.md`). The consultant opens a project and invites the other reviewers, the client and the contractor, and the contractor invites its subcontractors. Each person signs in with Google or with an email and sees what their role lets them see; a subcontractor never sees another subcontractor's part. The team that runs it has a Management page and an activity log, and Management never opens a project's packages, files or BOQ.

![Who invites whom: the consultant opens the project and invites the designer, the site supervisor and the client, who review, and the contractor, who invites two subcontractors. Each subcontractor sees its own branch and never the other's. An invitation is a link for one email, valid 14 days. A locked project opens its packages, files, review and BOQ only with the team password as well, and Management sees people and projects, never the packages](docs/images/chain.svg)

![How a person gets in, in four steps along a line: 01 your account, with Google or an email and a password; 02 the terms, which open the first time and again when they change, with a box ticked, I agree; 03 your role, from an invitation link for your email or a project you open; 04 the team password, for a locked project and its own data, as a field fills with dots and a lock opens](docs/images/way_in.svg)

A person gets in in four steps: an account, with Google or with an email and a password; the terms, which open the first time and again when they change; a role in the project, from an invitation for their email or from a project they open; and, for a locked project, the team password as well. The person who invites sends the link in their own email, because RightFit online sends no email.

The project's own data (the 51 packages with their original files, RightFit's review of the packages already read, the rules, the BOQ lines without prices) sits in a locked project, and the files in a private bucket in Western Europe. Management has a page for RightFit's own team, Inside RightFit, that shows how a package goes through RightFit with its own numbers, every tool with who does the work (AI, rules or a person) and its score, and the knowledge graph drawn; it opens a project only for an admin who is a member of it. A public, anonymous practice survey at `/survey` asks people in the industry how material approval forms go today, as the baseline for what RightFit saves.

The terms, privacy policy, data processing agreement, cookie policy and legal notice are in `web/legal/`. They are drafts: the operator's details and a lawyer's review are still missing.

## Parts, and when they came

| Part | Where | Since |
|---|---|---|
| The rules tables, the documents of each family and the reviewers' checklist | [`data/maf/`](data/maf/) | 28 Oct 2026 |
| The review page on the laptop, which grew into the review app | [`app/`](app/) | 29 Oct 2026 |
| Our page classifier, version 1, and its comparison with a keyword search | [`model/`](model/), [`eval/`](eval/) | 29 Oct 2026 |
| The checks as MCP tools for agents | [`app/mcp_server.py`](app/mcp_server.py) | 11 Nov 2026 |
| The page classifier, version 2, trained on real packages as well | [`model/`](model/) | 11 Nov 2026 |
| The rule watch, what changed since the last revision, and the family classifier | [`ingest/`](ingest/), [`app/`](app/), [`model/`](model/) | 17 Nov 2026 |
| The fit check in Revit | [`revit/`](revit/), [`checks/space/`](checks/space/) | 17 Nov 2026 |
| RightFit online: accounts, roles, invitations, Management and the legal documents | https://rightfit.hackathon-team6-cubicasa-app.workers.dev | 20 Nov 2026 |
| The project's data online, the checks engine, and the review done online | the same site, [`web/engine/`](web/engine/) | 21 Nov 2026 |
| Our two models on Hugging Face | a private repository | 21 Nov 2026 |
| The Revit link, the knowledge graph, Product lines, the same file recognised in another package, the BOQ register and the practice survey | [`web/`](web/), [`ingest/`](ingest/) | 26 Nov 2026 |
| The right fit, Place in Revit, and the drawings on the Fit check tab | [`checks/space/`](checks/space/), [`web/src/`](web/src/) | 30 Nov 2026 |
| The project's floor plan, the options board, the scoreboard and editing the team | [`ingest/floor_plan.py`](ingest/floor_plan.py), [`web/`](web/) | 1 Dec 2026 |
| The new look: four tabs and a Library menu, the simulators, AR from a QR code, rules search, the page large beside the review, BOQ search and filters | [`web/`](web/), [`ingest/boq.py`](ingest/boq.py) | 2 Dec 2026 |
| The way in: the route a set is brought in by, door by door | [`ingest/delivery_route.py`](ingest/delivery_route.py) | 3 Dec 2026 |
| The AI reader's instructions, the shape of its answer and its validator; check G for the sustainability credits and the GWP table of Regulation (EU) 2024/573 | [`ingest/`](ingest/), [`checks/maf/`](checks/maf/), [`data/maf/`](data/maf/) | 9 Dec 2026 |
| The handover record with its QR code and the pump passport | [`web/`](web/) | 9 Dec 2026 |
| Reading a package online, Find what's missing, the MAF checks in TypeScript in the site's Worker, and the checks for the control panel, K1, K2, O1 and O2 | [`web/worker/`](web/worker/), [`checks/maf/`](checks/maf/) | 9 Dec 2026 |
| The limits and ethics check and the narrative draft | [`docs/limits_and_ethics.md`](docs/limits_and_ethics.md), [`docs/narrative.md`](docs/narrative.md) | 9 Dec 2026 |
| K3, zips and several zips at once, the BOQ read and added on the site, correcting, reading again and deleting a package, the answer as a PDF, the time per package, the previous revision's comments, the chatbot baseline's results and the session sheet for a new reviewer | [`web/`](web/), [`checks/maf/`](checks/maf/), [`eval/`](eval/) | 10 Dec 2026 |
| The pump passport as a booklet from its QR code | [`web/src/pages/Booklet.tsx`](web/src/pages/Booklet.tsx) | 10 Dec 2026 |
| The first presentation as one offline file | [`docs/presentation/`](docs/presentation/) | 13 Dec 2026 |
| Values compared by measure, unit and range; red only for what a document shows; right-click menus and ticks; reading again for missing values; Inside RightFit drawn and animated | [`checks/maf/`](checks/maf/), [`web/`](web/) | 14 Dec 2026 |
| The days each form waits and the overdue ones, what closes each finding, a rule's link opening the official text at its sentence, misses and false alarms counted apart, the reader gate, and the Python tests on GitHub | [`web/`](web/), [`checks/maf/`](checks/maf/), [`eval/`](eval/), [`.github/workflows/`](.github/workflows/) | 14 Dec 2026 |
| B counts as approved at handover; the GWP table checked row by row | [`docs/decisions.md`](docs/decisions.md), [`data/maf/`](data/maf/) | 15 Dec 2026 |
| Every PDF in the browser's viewer at the cited page; the final presentation; the story on the IAAC blog | [`web/`](web/), [`docs/presentation/`](docs/presentation/), [the blog](https://blog.iaac.net/rightfit-ai-reads-rules-decide-a-person-signs/) | 16 Dec 2026 |

## Where we are (16 Dec 2026)

- Two packages are read and checked by a person: P01, a set of Grundfos pumps, and P02, an air handling unit with its outdoor units, at revision 4. Luca confirmed 95 of 116 values and all 15 documents; 21 values are not stated in the documents and stay unclear. On those confirmed values RightFit drafts B for both, where Luca's own reference answer is A (`eval/reference_answers/`): the gap is what we study next.
- 51 packages of the same project are in RightFit online, in a locked project, with their original files and the BOQ lines.
- All 28 legal rules in `data/maf/rules.csv` were read in the official text, and each rule's dates pick the law in force on the review date. The other four rules are reviewers' practice and one engineer's input, and each rule shows which it is. Since 17 Nov the rule watch asks the official sources whether the act behind a rule changed (all 28 unchanged on its first run).
- The fit check finds the right fit in the room, has been tried in Revit 2026 on a test room, and draws the room, the options, the way in and the simulators online; its rules were approved by Luca on 26 Nov.
- RightFit online has been live since 20 Nov, with Google sign-in, and since 21 Nov the reviewers do the review there and only there. Since 9 Dec a package is also added and read there, so a reviewer needs nothing but a browser; the laptop app is kept for development and for scanned pages that need OCR.
- Since 21 Nov our two scored models are in a private repository on Hugging Face, with a card for the whole project. Neither is used online; the page classifier stays only as a tool for agents on the laptop, and the family classifier, beaten by the family's words, is marked retired.
- Check G, the GWP table, the handover record and the pump passport are in. Luca decided on 15 Dec that a B answer counts as approved for the handover, answered the four questions in `docs/sustainability_values.md` (check G stays information only, the scheme is chosen per project, an EPD is kept as its own document) and checked all 32 rows of the GWP table.
- Since 9 Dec a package can be read online, Find what's missing looks for the papers a package leaves out, and the MAF checks run in TypeScript in the site's Worker, checked against the Python on every push. Five new checks (control panel, K1, K2, O1, O2) came from Luca's reading of what the chatbots found; with them P01 goes from 13 flags to 8, still B. Their new readings stay unclear until a person confirms them.
- On 10 Dec the proof of concept (#18) ran on a package RightFit had never seen, a MAGNA3 pump: sent as a zip in 7 s and read online in 1 min 22 s. What stopped it became fixes the same day (zips, the duty point from the form and the data sheet, the BOQ line by duty).
- The chatbot baseline is scored on P01 and P02 (`eval/chatbot_baseline/results.md`): every chatbot answered C on both, RightFit drafts B, Luca's answer is A. The session sheet for a new reviewer and a practising one is in `eval/reviewer_session/protocol.md` (#21, #22).
- A pump on the primary of a domestic hot water exchanger is read as circulation, so it no longer asks for the drinking water approval.
- Since 14 Dec values compare as numbers with their measure, in any spelling, unit or range, and red is kept for what a document shows to be wrong; a value a data sheet does not state is a question. A package that already has its answer can be read again for the values it never had, without touching what a person confirmed.
- The AI reader has a gate since 14 Dec: on P01 and P02 it reads 71 of the 95 confirmed values right, 14 wrong, misses 10 and invents 1, and no change to it goes in that scores worse.
- The final presentation, for 17 Dec, is one offline file with its animations ([open it](https://htmlpreview.github.io/?https://github.com/iaac-maai/RightFit/blob/main/docs/presentation/index.html), or download `docs/presentation/index.html`; the longer first version is `long.html`, and the demo plays when `demo.mp4` sits beside it: arrows to move, N for the speaker notes, F for full screen). The story of the project is on the [IAAC blog](https://blog.iaac.net/rightfit-ai-reads-rules-decide-a-person-signs/).
- 314 tests for the Python part (`pytest`, 9 skipped) and 183 for RightFit online (`npm test` in `web/`) pass.
- All the packages come from one project, so for now the results are a demonstration, not an evaluation.

The project started as a kitchen hood selector. On 5 Nov 2026 the team moved it to MAF review, and the hood version stays in the Git history.

## For developers: running it on a laptop

A reviewer needs none of this: adding a package, reading it, the review and the answer all happen in [RightFit online](https://rightfit.hackathon-team6-cubicasa-app.workers.dev). This section is for working on the code. Tested with Python 3.14 on macOS.

```
pip install -r requirements.txt
brew install tesseract           # OCR for scanned pages when a pump package is added (macOS)
pytest
python app/review_server.py      # the laptop app, for development and OCR of scans: http://127.0.0.1:8520
python3 web/scripts/import_project.py --project-id <the project online> --remote   # puts it online
python app/mcp_server.py         # the checks as MCP tools; an agent starts it from .mcp.json
python -m ingest.rule_watch      # has the act behind each legal rule changed since it was read?
```

The laptop app can still add a package to a project, read it with the AI (including scans, with OCR) and the standby test, and `web/scripts/import_project.py` puts it online; an import never overwrites what was confirmed or decided online, and the app's review screens open the same package online. The app works on one project at a time, picked in the left rail. Each project is a folder in `data/projects/` (not in Git): its packages, their original files and its BOQs. To share projects, point the app at a shared folder, for example on Google Drive: `python app/review_server.py --projects "<the shared folder>"`. With no project, the app shows P01 and P02 from `data/maf/extracted/`, which is in Git; their original PDFs and forms stay on our laptops in `data/raw/`. Each person starts it with their own name, `python app/review_server.py --reviewer "Jeff"`, which is kept next to every confirmation and decision (Luca when no name is given). The app answers only its own page, so another site open in the same browser can neither read the packages nor confirm or decide anything.

The AI parts on the laptop (reading a package, a rule typed in words, what a BOQ line asks) use the Claude command line (`claude`) installed and signed in there. Online, a consultant's rule is written by hand for now.

## For agents

`app/mcp_server.py` gives any agent that speaks MCP seven read-only tools: list the packages, review one, list the rules with their status, classify a package's pages, compare a package with the previous revision of its form, ask the official sources whether the act behind each legal rule changed since it was read, and say whether a manufacturer publishes a document a package lacks, from RightFit's library of manufacturer documents (`data/maf/library.json`). No tool can confirm a reading or approve a package; that stays with the reviewer. The project's `.mcp.json` tells the agent how to start it, and `.codex/config.toml` does the same for a second agent client.

## How the repository is organised

The code follows the way a package travels: the files are read, the rules check them, and the application shows the result. Each folder has a short README of its own.

```mermaid
flowchart LR
    raw[("data/raw<br/>the original forms and PDFs,<br/>on the laptops only")] --> ingest["ingest/<br/>reads the files"]
    ingest --> data[("data/<br/>the rules tables and<br/>what the AI read")]
    data --> checks["checks/<br/>the rules, in plain Python"]
    checks --> app["app/<br/>the application and<br/>the tools for agents"]
    model["model/<br/>our own models"] --> app
    checks --> revit["revit/<br/>the add-in in Revit"]
    tests["tests/"] -.-> checks
    eval["eval/<br/>every comparison"] -.-> model
    classDef ai fill:#ece9fb,stroke:#6250d6,color:#1b1446
    classDef rule fill:#e3efe8,stroke:#1e5a3c,color:#0f2e1f
    class model ai
    class checks rule
```

| Folder | What is in it |
|---|---|
| [`app/`](app/) | the laptop app, for development and scans, the review code RightFit online runs as well (`review_core.py`, `engine.py`, `booster.py`), and the checks as tools for AI agents |
| [`web/`](web/) | RightFit online: the project space where the consultant, the contractor and the subcontractors meet, with Google sign-in, roles, invitations, the project's review and rules, edited by the reviewers, Management and the legal documents |
| [`checks/`](checks/) | every check, in plain Python with no AI |
| [`ingest/`](ingest/) | reading the forms, the BOQs, the official sources of the rules and the revisions, and the product lines of the knowledge graph |
| [`data/`](data/) | the rules tables, and what the AI read from P01 and P02 |
| [`model/`](model/) | our own models |
| [`eval/`](eval/) | every comparison with the plain way |
| [`tests/`](tests/) | the tests: run `pytest` |
| [`revit/`](revit/) | Jeff's fit check in Revit |
| [`spec/`](spec/) | the plan: mission, roadmap, tools and each feature |
| [`docs/`](docs/) | decisions, the data map, the rules, the other notes and the images of this README; `docs/images/make_diagrams.py` draws the animated drawings: the three steps, the chain of invitations, the way in, the BOQ search, the right fit and one tick through the backend |

The files in the root:

| File | What it is for |
|---|---|
| [`AGENTS.md`](AGENTS.md) | how anyone, a person or an agent, works in this repository |
| `CLAUDE.md` | one line that points Claude Code to `AGENTS.md` |
| `.mcp.json` | tells an agent how to start the MCP server, `app/mcp_server.py` |
| `.codex/config.toml` | the same, for Codex, a second agent client |
| [`DESIGN.md`](DESIGN.md), [`PRODUCT.md`](PRODUCT.md) | the look of the application, and who it is for |
| `requirements.txt`, `pytest.ini` | the Python packages to install, and where the tests are |
| `.gitignore` | what never goes into Git: the originals, the projects, the BOQs and local tool files |

## A few rules

The repository is public, so nothing confidential goes into Git: no client, project, company or personal names, no prices, no original PDFs and no models trained on them. Manufacturer names and model codes are fine. Every technical value needs a source, and when we can't find one the value stays `unclear`. Decisions go in `docs/decisions.md` so they don't get lost in chat.
