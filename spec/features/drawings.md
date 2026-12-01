# Feature spec: drawings for architects across the site (MAF-41)

Status: asked for by Luca on 1 Dec 2026, built the same day. Every drawing is made from values RightFit already has, with their own checks; nothing is estimated. Code: `web/src/visuals.ts` (geometry, tested in `visuals.test.ts`) and `web/src/pages/Sheets.tsx`.

| Drawing | Where | What it shows | From |
|---|---|---|---|
| Timeline | Packages | each package as a patch on a time band, green A, amber B, red C, grey not read; hatched when it is RightFit's draft and no reviewer recorded an answer yet. Its day is the answer's day, else the review's, the upload's or the import's. A patch opens the package | `package`, `form_answer` |
| Identity card | a package's Problems step | each product's front elevation at one scale with the others of the package (length and height), its size and weight, and one mark: ✕ a check flags it, ? one is unclear, ✓ every check passes. A dashed outline when the documents give no size | the readings `dimensions` and `weight` with their unit's order (L x W x H, H x W x D); the shape from the values read (air handling unit, outdoor unit, pump, a box) |
| Asked against offered | a package's Problems step, when the draft is not A | for each product with a duty point (check V1), what the form asks next to what the product gives, at one scale per value, the shortfall in red, a dashed box when the product's value is not stated | V1's evidence: `duty_x` against `x` (Luca, 1 Dec 2026: the BOQ gives requirements, not sizes, so no silhouettes for it) |
| Water Sankey | Booster sizing | the flowrate from the supply through the pump on duty (the other on standby) to the flats; and where the pressure goes: what the mains and the pump give is spent lifting to the top floor, in the pipe losses and left at the top tap, widths to scale | the booster sizing's own need (DIN 1988-300 flow, CTE HS4 head) |

Not in it: the flowrate per floor (the sizing works out the building's peak flow, not each floor's), and silhouettes of the BOQ's product.
