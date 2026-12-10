# Feature spec: the pump passport (MAF-43)

3 Dec 2026. **Status: proposed, pending Luca.** It builds on the handover record (`handover_record.md`, MAF-42).

## 1. What it does

The record of an approved pump also keeps what arrived: who made it, how it was delivered and installed, and its warranty. Pumps only. It records what people enter; it checks nothing and certifies nothing.

## 2. Sections

| Section | Fields |
|---|---|
| Manufacturer | company name, address |
| Identity | serial number, manufacturing date, made in. **Not built:** shown as "not entered yet" until step 2 reads them from a nameplate photo |
| Delivery | delivered on, supplied by (company), delivery note number |
| Installation | installed on, location (free text), installed by (company) |
| Warranty | start date, end date |

Company names only, no personal details. The only names of people are who recorded and who confirmed each value.

The country of manufacture is never derived from the manufacturer's address.

Maintenance is a greyed "Maintenance: later" box, not built. The delivery check of MAF-42 is dropped (3 Dec 2026): recording a delivery compares nothing.

## 3. Who may do what (all pending Luca)

Reading is the same as the handover record: signed in, a member, the team password for a locked project, and a role that sees the forms.

| Section | Enters | Confirms |
|---|---|---|
| Manufacturer, warranty | consultant, contractor | the reviewers |
| Delivery, installation | consultant, site supervisor, contractor | the reviewers |

- Reviewers are the consultant, designer, site supervisor and client.
- Nobody confirms a value they entered themselves.
- Subcontractors see and enter nothing, until forms have a branch (MAF-32).

## 4. When it can be filled

Only while the form's answer counts as approved. If the answer later changes, what was recorded stays visible with a warning that the pump is not approved, and nothing new can be entered or confirmed.

## 5. How values show

| State | Look |
|---|---|
| Nothing recorded | grey "not entered yet" |
| Entered | plain text, "entered by X, date · not confirmed" |
| Confirmed | black solid underline, "confirmed by Y, date" |

Violet with a dashed underline stays for what the AI read (`DESIGN.md`); nothing in step 1 comes from AI.

## 6. Data

A D1 table, `passport_entry` (`web/migrations/0010_pump_passport.sql`), like `form_answer`: what a person records is kept apart from `package`, so an import from the laptop, which deletes and re-inserts packages, never loses it.

- One row per change of one field; the newest row is the current value, so earlier ones keep who and when. Saving an unchanged value adds nothing. Emptying a field adds an empty row.
- A new value is not confirmed, even if the one before was.
- `product` keeps the product's name and model as they were when entered. If a re-read package gives the same item to another product, the page warns.
- A deleted account leaves its values, shown as by "a former member".
- The activity log keeps who changed which section, never the values.

**Apply the migration to the live database before this is deployed.** Without the table the record still opens as before, with "Passport not available yet" in place of the sections, and saving or confirming answers 503 and says nothing was saved.

## 7. API

| Route | Does |
|---|---|
| `GET /api/projects/:id/handover/:code/:item` | the record, now with the passport and what this person may do |
| `POST …/:item/passport` `{section, values}` | saves one section |
| `POST …/:item/passport/confirm` `{section, ids}` | confirms the values seen; refused if one changed meanwhile |

## 8. The booklet (proposed, pending Luca and Jeff)

A pump's record address, `/p/:id/handover/:code/:item` (the one on its QR labels and on the back cover), opens the booklet (the default view since 10 Dec 2026): cover, six pages (identity and approval, manufacturer, delivery, installation, warranty, maintenance: later) and back cover with the record's QR code.

- It shows the answer of `GET …/handover/:code/:item`, nothing else. Viewing only: entering and confirming stay in the detailed view.
- The **detailed view**, `/p/:id/handover/:code/:item/details`, is the full record: answer, confirmed values, documents and the sections of section 2. A "Detailed view" link under the booklet opens it, or, when there is a prompt (below), the prompt's button instead; "Back to passport" at its top returns. After saving or confirming, it stays open. The booklet is read again on the way back.
- Under the booklet, only for someone who may act: "N values await your confirmation" (their count over all sections), or, with nothing to confirm, "Nothing entered yet for <section>" (the first section they may enter that holds nothing), with the button "Open detailed view". Others see no prompt.
- The Handover list opens the booklet. The former address `…/passport` still opens it.
- Only for an approved pump whose passport is available. Otherwise the page says why there is no booklet and links to the detailed view.
- Values look as in section 5. The product's name, maker and model come from the approval form and carry no underline.
- **A stamp means confirmed.** Page 1 carries APPROVED, from the recorded answer. On the other pages: while anything entered is not confirmed, only a faint dashed "awaiting confirmation"; once all of it is, DELIVERED or INSTALLED if that date is recorded, and CONFIRMED only if every value of the page is entered too. Nothing entered: no stamp.
- Pages curl on drag, click, Next, Back and the arrow keys. With reduced motion they fade.
- Printing gives the eight pages flat, in order, one to a sheet.
- The logo is `web/public/favicon.svg`; the cover has the same shapes in gold, and RightFit at its foot.

Code: `web/src/booklet.ts` (what it says, tested by `booklet.test.ts` and `worker/passport.test.ts`), `web/src/pages/Booklet.tsx` and `web/src/booklet.css`.

## 9. Later

- **Several physical pumps per product** (P01-2 is a set of two, P1/P2). The table has a `unit` column, 1 for now; there is no unit button or screen yet.
- **Step 2, AI fill:** serial number, manufacturing date and "Made in" from a nameplate photo; manufacturer name and address from the declaration of conformity. Shown violet until a person confirms. It needs an AI key, a place online to run the reading, the reader schema, and a check of the data processing agreement and privacy policy.
- Maintenance.

## 10. Tests

`web/worker/passport_rules.test.ts` (fields, validation, who may do what) and `web/worker/passport.test.ts` (the real Worker on a throwaway database).

## 11. Pending Luca

1. Who enters each section, and who confirms (section 3)?
2. Subcontractors: nothing until MAF-32?
3. Several physical pumps per product: when?
4. Answer later changed: keep showing what was recorded, with a warning?
5. Manufacturer typed by a person before the AI reads it?
6. Do "recorded by" names and the free-text location need a privacy text change?
7. Does the passport enter the project's scope (`mission.md` §4, not changed)?
