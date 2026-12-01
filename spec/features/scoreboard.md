# Feature spec: the project's scoreboard (MAF-40)

Status: asked for by Luca on 1 Dec 2026, built the same day. Deterministic counts on what RightFit already keeps; no AI.

## 1. What it shows
A Scoreboard page in each project, for the people who see the whole project (the reviewers and the contractor, as the Fit check page). Problems caught come first and largest, because they count more than volume.

| Board | Counted from |
|---|---|
| Problems caught | findings a person kept in a package's answer ("kept", not "not a problem"): a real non-compliance against the BOQ or a rule. The review keeps the reviewer's name with each decision, so it counts by name |
| Reviews | packages a person answered (A, B or C), each package once (`package.answered` in the activity log) |
| Uploads | packages a person added on the site (`package.uploaded_by`) |
| Floor freed | points, 1 for each 0.1 m², for the most floor one swap gave back (not the sum, so swapping back and forth gains nothing): a Swap in Revit to a set that fits and serves the building, against the floor (set and service space) of the check before it in the project |
| Accuracy | how often a second reviewer agreed: a decision on a finding someone else already decided agrees (the same decision) or overturns them; agreed / (agreed + overturned). Shown once there is one second look |
| Activity | each day a person did something in the project, as on GitHub (the last 17 weeks), the days in a row up to today or yesterday, and the longest run |
| Badges | first MAF checked (a package answered or decided on), 10 reviews, first clash found in Revit (a check a person ran that says the set does not fit) |

## 2. Limits
- Accuracy and floor freed count from 1 Dec 2026: the log did not keep second looks or the floor of each check before. Decisions taken on the laptop count for problems caught (they keep the name) but not for accuracy.
- A person's name links decisions to them: two members with the same name share one count, and a renamed account loses its earlier decisions.
- The activity log is kept 12 months, so the boards count the last 12 months.
- A score is a nudge, not a measure of a person's work: it is never used to judge anyone.

## 3. Where
`web/worker/score_rules.ts` (the rules, with `score_rules.test.ts`), `web/worker/scores.ts` (`GET /api/projects/<id>/scores`), `web/src/pages/Scores.tsx`. The log gains `review.second_look` (`web/worker/review_edit.ts`) and the floor of each fit check (`floor_m2`, `freed_m2` on `fitcheck.run`, `web/worker/revit.ts`).

## 4. Management
An admin edits a member of a project in one place: their company and role (Edit on the project's team in Management, `admin.member_edited` in the log). A project keeps at least one consultant. The person's name is their account's and is not edited there.

## 5. The team page (Luca, 1 Dec 2026)
On the project's team, Edit opens the person: a consultant changes anyone's company and role (a project keeps at least one consultant); everyone changes their own company and adds or takes off their own photo. The browser cuts the photo to a 256 px square JPEG before it is sent; the Worker keeps PNG or JPEG only, checked by their first bytes, up to 512 KB, in the private bucket (`photos/<user>`), and deletes it with the account. Logged as `member.edited` and `account.photo`. The privacy policy (`web/legal/`) should name the photo among the data kept: that change waits for Luca's word.
