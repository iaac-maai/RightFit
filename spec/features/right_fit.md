# Feature spec: the right fit, and what it does to the room (MAF-39)

Status: proposed by Jeff on 30 Nov 2026, from the review with the instructors that day (Nacho: when the submitted set does not fit, the tool should suggest one that does; Rasha: show what the choice does to the architecture, the room drawn, not written). Built on the fit check (`spec/features/revit_fit_check.md`) and the Revit link (`spec/features/revit_link.md`). Luca approves the engineering questions in §7 before a suggestion counts as more than a draft.

## 1. What it does
When the pump set in the model does not fit its room, RightFit picks, from the project's candidate sets, the one that fits and still serves the building, and shows what that choice does to the room:

1. **The right fit.** Among the candidates, the ones that serve the building (one pump alone carries the duty: S5, rule `RO-I9-6-56`, verified) and fit the room (S1 to S4 would pass: inside the room, no clash, service space free, through a door). Of those, the smallest in plan, then the lightest. RightFit says why each other candidate was left out.
2. **What it does to the room.** For the set in the model and the right fit: the floor the set and its service space take, and how much floor the right fit gives back. Then the smallest room that still works with the right fit: each wall of a rectangular room is moved in, 50 mm at a time, for as long as every check still gives the same result and every fixed thing (tank, pit, vessel) and the door's swing still fit. The room as drawn and the smallest room are compared.
3. **Drawn, not written.** RightFit online draws it on the project's Fit check page: the two plans side by side (the set in the model, the right fit), the clashes and the service space on them, the floor given back, the smallest room over the room as drawn, and the two sets in 3D at the same scale with their sizes, weight and power. Words only label the drawings.

The architect decides. RightFit never moves a wall or swaps a set by itself: Swap in Revit does it when the architect presses it.

Not in this feature: moving the set to another place in the room, rooms that are not rectangles (the smallest room says so and is not drawn), changing the pipes, the circuit or the structure (K1 to K3 still flag them after a swap), candidates that are not in the project's list.

## 2. How it fits the constitution
- Deterministic: plain geometry and the fit check's own checks (`checks/space/space_checks.py`), no AI.
- No new engineering rule: "serves the building" is S5 and "fits" is S1 to S4, with their rules in `data/space/rules.csv`. Choosing the smallest is an order, not a rule. The smallest room is a "what if", drawn as one, never as a requirement.
- Every value keeps its status: a suggestion built on `extracted` values says what it would be, like every check.
- The sizes of the sets are the data sheets' and the makers' models' (the 11 IS015 sets: verified by Luca on 26 Nov). The 3D view draws each set as a frame with its pumps standing on it, at its real L × W × H and number of pumps; it is labelled as a schematic, not the maker's model.

## 3. Inputs
The same as Check Pump: the room from the model (outline, height, doors with their swing, everything standing in it), the candidates and the service space from the project folder (or RightFit online, MAF-37).

## 4. Outputs
`space_checks.right_fit(sets, room, service, base_z, current)` returns, as plain data:

| Part | What it holds |
|---|---|
| `current` | the set in the model: its size, weight, pumps and power, its box and service space in the pump's frame, its verdict, its problems with the boxes to draw |
| `suggested` | the right fit, the same way, or none when no candidate both serves the building and fits |
| `others` | every other candidate: its verdict and the reason it was not chosen, its data (size, weight, pumps, one pump's reading with its page, status) and every S check as it ran (`checks`: check, result, would_be, reason, rules) |
| `service` | the consultant's service space the checks used (mm) |
| `room` | the outline, the doors with their swing, the fixed things, in the pump's frame, to draw the plans |
| `effect` | the floor the set and its service space take (m²) for both, the floor given back, and the smallest room: its outline, area, and how far each wall moved |

Check Pump sends it with the check to RightFit online (`rightfit` in the run), and prints it in Revit's report. Swap does the same with the new set as the one in the model, so the page shows the room as it is after the swap. The page draws the latest Check Pump or Swap. After Next Option, Check Pump checks the option on screen in the pump's place (the model is not changed) and the page labels it "Previewed in Revit".

## 5. On the Fit check page
At the top, from the latest check that holds a right fit:
- two answers for the set in the model and for the suggestion, each with a tick, a cross or a question mark: does it fit the room with its service space (S1 to S4), and does it cater for the building (S5: one pump alone gives the building's flow at its head, read on the data sheet's curve with one pump running). A set that fits but does not cater for the building gets a cross and says so, in the heading too; no new rule, S5 as it is. When the set in the model already fits and caters for the building, the page says so, and still shows a smaller set that does both, with the floor it saves; a set as large or larger is never suggested then;
- a band with the two verdicts as symbols (the set in the model, crossed; the right fit, ticked);
- two plans, the same scale, north the same way: walls in black, the door with its swing, the fixed things hatched, the set in the verdict colour, its service space dashed, clashes in red; on the right fit's plan, the floor given back hatched in green;
- a third plan: the room as drawn, thin, and the smallest room, bold, with an arrow and the distance on each wall that moves, and the area saved;
- the two sets in 3D, side by side at the same scale, with dimension lines for L, W, H and labels for weight, pumps and power;
- the other candidates as small chips, each with its reason in a hover.
- a clash model (RF-06): the room in 3D with the walls cut away (the back walls at 1.1 m, the front ones at 0.25 m), the fixed things, the set, its service space as dashed boxes and each clash as a red box with the check that found it;
- before and after (RF-07): the plan of the set in the model under the plan of the right fit, and a handle the person drags across to compare them;
- how the floor is used (RF-08): for each of the two sets, the floor split into fixed equipment, the set, its service space, the door swing and free floor, in m² and per cent, counted on a 50 mm grid so each part of the floor counts once (`floorZones` in `web/src/rightfit.ts`);
- the options board (RF-09): a small plan of every candidate in the room with its reason (fits, no standby, standby not known, doesn't fit). For this, each candidate in `others` also carries its body, envelope, service space and clashes, as the check already works them out.
- why a candidate fails (RF-09, Luca, 1 Dec 2026): pointing at a card on the options board shows, under it, its two answers drawn for an architect: the room with what is in the way hatched in red and how far it goes in (cm), how far the set runs past a wall or the ceiling, the set's narrow side against the widest door, and a bar of what the building needs against what one pump gives (pressure at the building's flowrate, or the most flowrate one pump reaches), the gap in red. A click keeps it open. The numbers are the check's own words read back (`dutyOf`, `doorOf`, `tallerBy` in `web/src/rightfit.ts`), so runs already online explain themselves; nothing is worked out that the check did not say. A candidate left out gives one reason: when it does not serve the building, what stops it fitting shows only as the red marks. Each card also gives the set's size and its reason in the check's own words (S5 when it does not serve the building, else the first check that fails). Under the drawings, a table gives every check S1 to S6 for that candidate: its mark, what it found in its own words, what it read it from (the room, its height, what stands in it and its doors as Revit sent them; the set's size from the data sheet, confirmed or as read; the consultant's service space; the building's duty from the BOQ and one pump's reading on the data sheet's curve with its page) and the rule it rests on. An answer built on inputs not yet confirmed says "would be" (Luca, 2 Dec 2026: the board must say where each thing comes from). Runs sent before 2 Dec 2026 do not hold every check per candidate; the board says to run Check Pump again.
Two buttons send the right fit to the person's own linked Revit: **Place in Revit** swaps it into the model, as the Swap button does, after the person confirms in a Revit dialog (one Undo puts the old set back), and the page redraws the room after the swap; **Preview only** draws it without changing the model (MAF-37b). The message kinds are in `spec/features/revit_link.md` §9.

## 6. Tests
`tests/test_space_checks.py`: the right fit on the made-up room (a set that does not fit and two that do; none serves the building; the order by size), the floor given back, the smallest room (walls stop at the fixed things and the door swing; a room that is not a rectangle). `web/src/rightfit.test.ts`: the drawing's scale and the numbers it shows.

## 7. Questions for Luca [O]
1. Is "one pump alone carries the duty" (S5) enough to say a smaller set still serves the building, or should the set's flow and head at the duty point also be compared (the booster sizing's need)?
2. Should a candidate whose drinking-water approval is not known (S6 unclear) be suggested, or only after the approval is found?
3. The smallest room keeps the consultant's service space and every fixed thing where it is. Is anything else needed before an architect may shrink a plant room (ventilation, a drain, access for a second person)?
