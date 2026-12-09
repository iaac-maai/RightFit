# A reviewer who has never seen RightFit (issues #21 and #22)

One sheet for two sessions: someone new to RightFit goes through one package online without help (#21), and a practising MEP reviewer uses it on a real package the way they would at work (#22). Luca arranges both. No name of the person, their company or the project goes into the repository.

## Before the session

- The package is already read and imported online, and is not one of the 20 accuracy packages of the test set (rule 7).
- The person has an invitation as a reviewer on that project only.
- Luca has the package's PDFs open beside him, to check what the person says against the documents.
- A clock: the time of each step is written down, to the minute.

## What the person is told

"This is a tool that drafts the review of a material approval form. Review this package as you would at work and give your answer. Say out loud what you are looking for. I will not help; if you are stuck, say so and we move on."

Nothing more: no tour of the site, no explanation of the steps.

## What the person does

1. Sign in from the invitation and open the package.
2. Read the draft answer and say whether they agree with it.
3. Go through the problems: keep, change or drop each one.
4. Confirm or correct at least three readings against the page they cite.
5. Give the answer (A, B, C) with their own comments.

The steps keep the reviewer's order: draft answer, problems, readings, answer (`spec/features/rightfit_online.md` §8).

## What is written down

| Step | Started | Ended | Where they stopped or asked | What they said |
|---|---|---|---|---|
| Sign in and open | | | | |
| Draft answer | | | | |
| Problems | | | | |
| Readings | | | | |
| Answer | | | | |

Then, in a few lines each:

- the answer they gave and RightFit's draft answer;
- findings they added that RightFit missed, and findings of RightFit they dropped, with the reason;
- what they would need before using it at work;
- for #22 only: how long the same review takes them by hand, in their own estimate.

## After the session

- Each place they stopped is fixed in `web/` or written as a new issue (#21 is done when none is left unfiled).
- The results go into `results_<date>.md` in this folder: times, counts and quotes, no names.
- Findings the person added go to Luca, who decides which become checks; no check changes without his approval.
