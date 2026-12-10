# Feature spec: time per package

Status: asked for on 10 Dec 2026 for the comparison with the review done by hand (#13) and the proof of concept (#18). Deterministic counts on the activity log; no AI, nothing typed in.

## 1. What is timed
| Step | From | To |
|---|---|---|
| Upload | "Add the package" (`package.added`) | the last file of that batch stored (`package.uploaded`, sent with the last file) |
| AI reading | the reading starts on the server | the reading and the checks are saved (`package.read`, `ms` in its detail) |
| Review | the end of the reading | the answer the form got (`package.answered`), through every tick and decision (`review.*`) |

The review is given twice: **active**, the gaps between one action and the next with every gap over 15 minutes left out as a break (the least the review took), and **breaks included**, the whole span.

## 2. Where it shows
- The package page: one line under the draft answer (upload, AI reading, review, answer).
- The Packages page: a table of the timed packages, the median of each step and **Export CSV** (`rightfit_time_per_package.csv`, seconds).
- `GET /api/projects/<id>/timing`, for the people who see the project's forms.

## 3. Limits
- Packages imported from the laptop, and readings made before 10 Dec 2026, have no upload or reading time: the log did not keep them. They show "—", never a guess.
- Files added later to a package ("Add more files") are not counted in the upload.
- The active review time cannot see work between clicks longer than 15 minutes (reading a data sheet for 20 minutes before a tick); it is a lower bound, and the page says so.
- A cleared answer stops the review clock until an answer is recorded again.

Code: `web/worker/timing_rules.ts` (rules, tested in `timing_rules.test.ts`), `web/worker/timing.ts` (route), `web/src/pages/Timing.tsx` (views).
