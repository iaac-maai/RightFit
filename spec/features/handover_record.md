# Feature spec: the handover record (MAF-42)

3 Dec 2026. **Status: proposed, pending Luca.** Agreed in principle with Luca; asked for by Sahil.

## 1. What it does

Every approved pump in a project gets a page and a QR code. Scanning it opens the pump's passport booklet (`pump_passport.md` §8, MAF-43). Its detailed view shows what was approved: the answer and its date, the confirmed values and the documents; what arrived is recorded there too. Maintenance is not built, and the page says so. The delivery check first thought of was dropped on 3 Dec 2026.

It records. It does not certify, and it checks nothing delivered or installed.

## 2. Scope: pumps only

- A product is listed only when its `family` is exactly `pump`. The field is `pkg.items[].family` in the package's `state/<code>.json`.
- Air handling units, outdoor units, DX kits and every other family are left out. Nothing is built for HVAC.
- The family decides, not the form's discipline: a pump on a form filed under HVAC is listed.
- **`family` is read, not confirmed.** It is set when the package is read and no person ticks it. A wrong family can add or hide a product.
- A product with no family, and a package with no review yet, are left out.

## 3. Pages

| Address | Shows |
|---|---|
| `/p/<id>/handover` | the approved pumps, a QR code each, printable as labels |
| `/p/<id>/handover/<package>/<item>` | the record of one pump |

The list is also in the project's Library menu, for the roles that see it. A person who signs in with Google from a record's address comes back to it.

## 4. What the record shows

- The answer the form got (`form_answer`), its date and who recorded it, with the form's number and revision. The answer is per form, so every pump on an approved form is approved with it.
- For B: "See the signed form for the comments. RightFit does not hold them."
- **Only confirmed (`verified`) values**, each with its file, page and who confirmed it, and a count of the values not shown.
- Never RightFit's draft letter, draft comments or findings.
- If the answer is no longer one that counts as approved, "Not approved" with no values and no documents; what the passport already holds stays, with a warning (`pump_passport.md` §4).
- If the project holds a later revision of the same form, a link to it when that pump list holds it, and the notice either way.
- Values confirmed on a day after the answer was recorded are counted in a notice. A change made the same day is not detected.
- The pump passport (`pump_passport.md`).
- At the end, one greyed box marked as not built: "Maintenance: later".

It shows the project as it is today, not a frozen copy: no data is copied or stored anew.

## 5. Documents

- First the documents matched to this pump, each with how it covers it (exact model, range table and so on).
- **Chosen for unconfirmed matches:** a match a person confirmed is shown plainly; a match only the AI made is shown, labelled "matched by AI, not confirmed" in carbon violet with a dashed underline (`DESIGN.md`).
- A form whose products are all pumps also lists its other files.
- A mixed form lists **only** the documents matched to this pump, so no file of another family comes through for lack of a match.
- A document's kind is named only when a person confirmed the document.

Files open through the existing file route, with its own checks.

## 6. Who sees it

Never public. The same check as opening a package for review today:

1. signed in, and the terms accepted (`route` in `web/worker/index.ts`);
2. a member of the project, with the team password for a locked one (`access` in `web/worker/project_data.ts`);
3. a role that sees the forms (`seesForms`, same file): the reviewers and the contractor, not a subcontractor.

The QR code holds only the page's address.

## 7. Approved

One setting, `APPROVED_ANSWERS` in `web/worker/handover_rules.ts`: A and B. Decided by Luca on 15 Dec 2026; the BOQ page (`web/worker/register.ts`) counts the same answers.

## 8. API

| Route | Answers |
|---|---|
| `GET /api/projects/:id/handover` | the approved pumps, by form |
| `GET /api/projects/:id/handover/:code/:item` | one record; 404 for a product that is not a pump |

Nothing in `checks/`, the review code, the import or the database changes.

## 9. Tests

`web/worker/handover_rules.test.ts` (what is listed and shown) and `web/worker/handover.test.ts` (the real Worker with a throwaway database: signed out, not on the project, on the project, subcontractor, locked project).

## 10. Pending Luca

1. ~~A only, or A and B?~~ Decided 15 Dec 2026: A and B.
2. Who sees the record: as above, or also subcontractors once forms have a branch (MAF-32)?
3. Is every pump on an approved form approved?
4. Is today's state enough, or must the record be frozen at approval? Freezing means storing a copy.
5. Handover goes beyond the MAF stage (`mission.md` §4): does it enter the scope?
