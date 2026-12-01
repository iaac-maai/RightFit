# The project's floor plan

Status: built 1 Dec 2026, preview approved by Jeff before merging. Owner: Jeff.

## 1. What it does
The fit check's room is shown in its building: the whole floor it is on, drawn from the project's own drawing, with the
room lit up and the set from the latest check (Check Pump or Swap) in its place.
- On the **project page**, at the top, a map of the project: the floor, the room and a tag with the room's area, the set
  and its verdict. A click on the room opens the Fit check page.
- On the **Fit check page**, only the box where the plan is added or replaced: the plan is drawn once, on the project page.

## 2. How it fits the constitution
- **The drawing is the client's** (core rule 9). The DXF and the plan made from it stay on the laptop (`data/raw/`,
  git-ignored) and go online only into the project's private bucket (`projects/<id>/plan.json`). Only walls, columns,
  glazing and doors are kept; layer names, which carry the client's project name, are dropped on the laptop, and the
  Worker keeps only the known fields (`checkPlan` in `web/worker/plan_rules.ts`).
- **Never invent data.** The room is found from the size Revit gives for it, within 25 mm; if no room between the
  drawing's walls has that size, no plan is written. If Revit's room and the plan's room differ by more than 50 mm,
  the page says so and does not draw the set. No north arrow: the drawing does not say where north is.
- **No AI.** The plan is read by fixed rules on layer names.

## 3. Inputs
- The project's drawing saved as DXF (AutoCAD: Save As, AutoCAD 2018 DXF). Layers are read by their AIA names, also
  inside an xref bound into the drawing: A-WALL, I-WALL, S-COLS and A-GLAZ (cut and outline) are walls; A-DOOR are doors.
- The room's name and its inside size in Revit (width along x, depth along y, in mm).

On the laptop: `python -m ingest.floor_plan plan.dxf plan.json --room D-04 --size 4950x5630 --level Basement --use "Pumps and drinking-water reserve"`.
It needs `ezdxf` (requirements.txt).

## 4. Online
- `GET /api/projects/<id>/plan`: the plan, or none, and whether this person may add it.
- `PUT /api/projects/<id>/plan`: the plan as the laptop wrote it, at most 3 MB.
- Those who see the fit check see the plan (the reviewers and the contractor; subcontractors wait for their branch).
  The consultant and the designer add or replace it, as they send the project's pump sets.
- The room in Revit lands on the plan's room by their lower-left corners; both are drawn north-up in their own frame
  (the Revit test room and the basement plan are). A turned room would need its angle: not built.

## 5. Tests
- `tests/test_floor_plan.py`: walls and doors kept, cables left out, a bound xref's layers read, the room found by its
  size, no plan when no room has the size, no layer names in the output (a small plan drawn in the test).
- `web/worker/plan_rules.test.ts`: what a plan may hold, who sees and adds it, how the rooms line up.

## 6. Later
- Other rooms lit up as their packages and checks come in: the plan as a map of the project.
- More floors, each with its rooms.
