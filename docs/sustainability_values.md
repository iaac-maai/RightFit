# Sustainability values per family: proposal

Sahil, 1 Dec 2026, for Luca's review; built as check G (`checks/maf/checks.py`, rows in `data/maf/sustainability.csv`, tests in `tests/test_sustainability.py`). Answers the open question in `spec/constitution/mission.md` ("Which LEED, BREEAM or VERDE values belong in each family's checklist") and `docs/data_map.md` §4 step 4. Nothing here changes an engineering rule: these are checklist items that tell the reviewer and the LEED consultant what the package does or does not show. A rating is never awarded by RightFit; the assessor decides.

## 1. Principles

1. **Capture first, judge rarely.** Most values only need to be read with page and quote, like every other value. A check runs only where a credit states a plain threshold for a single product.
2. **Project-level sums stay out.** LEED's weighted refrigerant formula, BREEAM's DELC calculator and whole-building LCA need every unit of the project. They belong to the certification dossier (roadmap MAF-12), built later from confirmed values.
3. **Scheme and version are data, like a rule's dates.** Each row names the scheme and version it comes from, so the project's chosen scheme picks the rows that apply.
4. **Missing is a finding, not a failure.** "The package doesn't state the GWP" is what the reviewer and the LEED consultant need to know.

## 2. Values to capture

New values are marked **new**; the rest are already in `maf_checker.md` §5.

| Family | Value | Status | Why (credit) |
|---|---|---|---|
| outdoor_unit, dx_kit, ahu (DX coil) | refrigerant | have | all refrigerant credits |
| outdoor_unit, dx_kit, ahu (DX coil) | refrigerant charge (kg) | have | LEED v4/v4.1 EA Enhanced Refrigerant Management; LEED v5 EAp5 inventory; BREEAM Pol 01 |
| outdoor_unit, dx_kit, ahu (DX coil) | GWP | have for outdoor_unit ("if given"); **new** for the others | same as above; see #35 for when it isn't printed |
| outdoor_unit, dx_kit, ahu (DX coil) | ODP | **new** | LEED v4/v4.1 EA Enhanced Refrigerant Management; BREEAM Pol 01 (ODP zero) |
| outdoor_unit | cooling and heating capacity (kW) | have | weighting in LEED's formula; BREEAM DELC per kW |
| outdoor_unit, dx_kit | leak detection included | **new** | BREEAM Pol 01 leak detection credit |
| outdoor_unit | SEER, SCOP | have | energy model input (LEED EA Optimize Energy Performance, BREEAM Ene 01); no product check |
| ahu | filter class supply and extract (ISO 16890) | have | LEED v5 EQp2 Fundamental Air Quality; LEED v4.1 EQ Enhanced IAQ Strategies 3 and 4 |
| ahu | heat recovery efficiency, SFPint | have | energy model input; already checked against ecodesign |
| ahu | sound power | have (info) | BREEAM Hea 05 acoustic performance, info only |
| pump, ahu | motor efficiency class, controller or VFD | have | energy model input; no product check |
| pump, ahu, outdoor_unit | BMS communication included | have | LEED EA Advanced Energy Metering; BREEAM Ene 02 monitoring |
| all | EPD: present, type (product-specific or industry-wide), programme operator, valid until | **new** (doc_type `epd`) | LEED v4.1 MR Building Product Disclosure (EPD); LEED v5 MRc4 Building Product Selection and Procurement; BREEAM Mat 01 / Mat 02; VERDE materials criteria |
| elastomeric_insulation | VOC emissions test or label | **new**, to verify | LEED low-emitting materials (insulation category to confirm per version) |

## 3. Check G: what is built

Check G runs these rows from `data/maf/sustainability.csv`. Every result is **info**, with a state of met, not met, missing or unclear, so it never changes the draft status A, B or C and never writes a draft comment.

| Id | Scheme | Family | What it shows |
|---|---|---|---|
| SUS-1 | LEED v5 EQp2; LEED v4.1 EQc1 strategies 3–4 | ahu | supply filter at least ePM1 50% (ISO 16890) or MERV 13; an EN 779 class like F7 is unclear, to compare by hand |
| SUS-2 | BREEAM Pol 01 | outdoor_unit, ahu with a DX coil | ODP of the refrigerant is zero |
| SUS-3 | BREEAM Pol 01 | outdoor_unit, ahu with a DX coil | GWP at most 10, so BREEAM's calculator isn't needed |
| SUS-4 | LEED v4.1, LEED v5, BREEAM | outdoor_unit, ahu with a DX coil | refrigerant, GWP, ODP and charge all stated |
| SUS-5 | LEED v4.1, LEED v5, BREEAM, VERDE | all | an EPD (`doc_type` `epd`) covers the product, in the package or the library |

On P02 today: the AHU meets SUS-1 (ePM1 60 %); the AHU's DX coil and the outdoor unit miss GWP and ODP for SUS-4, the gap `docs/data_map.md` already noted.

Everything else in §2 is shown to the reviewer as read, with page and quote, and goes into the dossier later. Online, check G needs the table in the project's `tables.json`, which `web/scripts/import_project.py` now sends; a project imported before simply shows no G results until it is imported again.

## 4. What the credits ask (sources)

- LEED v4 / v4.1 Enhanced Refrigerant Management: weighted average of (LCGWP + LCODP × 10⁵) per unit of cooling capacity ≤ 13 in SI units (≤ 100 in IP), over all base building HVAC&R equipment. Needs refrigerant, GWP, ODP, charge and capacity per unit. (LEEDuser, NC-v4.1 EAc6.)
- LEED v5 EAp5 Fundamental Refrigerant Management: an inventory with refrigerant type, GWP, amounts and total GWP; no HCFCs in new equipment. EAc7 Enhanced Refrigerant Management, path 2: weighted average GWP ≤ 80% (1 point) or 50% (2 points) of the benchmarks. (LEEDuser, NC-v5 EAp5, EAc7.)
- LEED v5 EQp2 Fundamental Air Quality: each central HVAC system supplying outdoor or recirculated air to occupied spaces has MERV 13 or ePM1 50% (ISO 16890). (LEEDuser, NC-v5 EQp2.)
- LEED v5 MRc4 Building Product Selection and Procurement replaces the v4.1 EPD, sourcing and ingredient credits. (LEEDuser, NC-v5 MRc4.)
- BREEAM Pol 01 Impact of refrigerants: ODP zero (1 credit), DELC CO₂e per kW of cooling or heating capacity (2 credits), leak detection (1 credit); systems with GWP ≤ 10 don't need the calculator. (BREEAM International NC 2016 manual; BREEAM KB KBCN1472.)
- VERDE Edificios 2030 (GBCe): 26 criteria in eight blocks, aligned with Level(s) and the EU Taxonomy, including life-cycle analysis (CM 03). Which criteria use product values is still to read on the GBCe manual.

## 5. Questions for Luca, with proposals

Luca answered all four on 15 Dec 2026; each answer follows its question.

1. **Which scheme and version does the project target?** The form has a "LEED consultant" signature box, so LEED; the version depends on the registration date. Proposal: LEED v4.1 rows first, v5 and BREEAM kept as data for other projects.
   **Answer:** the scheme is chosen per project (LEED, BREEAM or another), not once for RightFit. Until a project names its scheme, check G shows every row, each labelled with its scheme.
2. **Info only, outside the checklist?** Built that way: check G never changes the draft status and stays out of `checklist.csv`, which is yours. If you want any row as a checklist item with Flag, it moves there.
   **Answer:** info only. Check G stays outside the checklist and never changes the draft status.
3. **GWP when the documents don't print it (#35).** Built: `data/maf/refrigerant_gwp.csv` holds the values of Regulation (EU) 2024/573 (Annexes I, II, VI) and the composition of 16 common blends; `checks/maf/refrigerants.py` works out a blend by Annex VI (weighted average), and each blend matches the Umweltbundesamt's published value. Every row is to_confirm: until you verify it, check G shows the value ("the regulation table gives 2088 once Luca confirms the table") but doesn't count it. Once verified, the value is labelled "from the regulation table, not from the package".
   **Answer:** Luca verified the whole table (all 32 rows). Every row matches the "GWP F-gas R." column of the Umweltbundesamt table (December 2026), which takes its values from the regulation; the regulation uses the IPCC AR4 values for HFCs (R-410A 2088, not the AR6 2256).
4. **EPDs as a document type.** Added `epd` to the spec's doc types, the labels, and the reader's schema and validator.
   **Answer:** kept as its own document type.
