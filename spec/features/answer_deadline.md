# Feature spec: time to answer a form

Status: asked for on 14 Dec 2026. Idea from Second Look (iaac-maai/operable_futures_research_studio_2026_Team_Jerome_Luis, their counters of days waited and days left); no code taken from it. Deterministic date counts, no AI.

## 1. The answer time
- Each project has its contractual time to answer a form: a number of days (1 to 120, 14 by default) and whether they are calendar days or working days (Monday to Friday). Luca chose a setting per project (decision card, 14 Dec 2026).
- The consultant sets it on the Packages page (Change); `POST /api/projects/<id>/deadline {days, working}`. Each change is logged (`project.deadline`).

## 2. What is counted
- The days count from the day the package reached RightFit: added on the site (`uploaded_at`), or imported from the laptop (`imported_at`), to the day its answer was recorded (`form_answer.answered_at`), or to today while it has none.
- Working days skip Saturdays and Sundays; public holidays are not left out.
- A form is overdue when it has waited more days than the answer time (`web/worker/deadline_rules.ts`, tests in `deadline_rules.test.ts`).

## 3. Where it shows
- The Packages page: a Waiting column (days waited and days left, or days overdue in red; for an answered form, how long it took and whether it was late), an Overdue tab and a counter of the forms past the answer time.

## 4. Limits
- A package imported from the laptop counts from its import, not from the day the contractor sent it: the form's own date is not read yet.
