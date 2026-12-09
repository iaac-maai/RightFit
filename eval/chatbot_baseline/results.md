# Chatbot baseline: results on P01 and P02

Scored on 9 Dec 2026 with `python3 -m eval.chatbot_baseline.blind score`, following `protocol.md`. P01 (pumps) and P02 (air handling unit with DX outdoor units) helped build RightFit's rules, so these numbers are a demonstration, not a test.

## What was compared

- Claude.ai and ChatGPT, each package twice, as in the protocol;
- Gemini (twice) and Perplexity (once, P01 only), added by Luca outside the protocol; their rows are kept apart below;
- RightFit: the problems its review page showed for each package on 28 Nov 2026 (checks only, no AI suggestions), from branch `issue-12-chatbot-baseline`;
- 13 chatbot answers and RightFit's findings were split into 276 findings, merged into 92 groups (50 for P01, 42 for P02) and judged blind by Luca: 18 real, 54 not a problem, 20 can't tell.

Luca marked each row and wrote a comment on 74 of them. Many rows marked real carry a comment such as "true but irrelevant"; the protocol counts "a problem a reviewer should raise", so the mark used here is the one his comment gives (49 real by the first mark, 18 by the comment). His first marks are kept beside them on the laptop.

## Per run

| Package | Source | Findings | Real | Not a problem | Can't tell | Real of all real found | Wrong page or quote | Page or quote not checkable | Answer | Luca |
|---|---|---|---|---|---|---|---|---|---|---|
| P01 | Claude.ai run 1 | 12 | 4 | 8 | 0 | 4 of 11 | 0 | 5 | C | A |
| P01 | Claude.ai run 2 | 13 | 3 | 9 | 1 | 3 of 11 | 0 | 5 | C | A |
| P01 | ChatGPT run 1 | 33 | 5 | 16 | 3 | 5 of 11 | 7 | 13 | C | A |
| P01 | ChatGPT run 2 | 35 | 4 | 18 | 4 | 4 of 11 | 4 | 11 | C | A |
| P01 | Gemini run 1 | 19 | 6 | 12 | 1 | 6 of 11 | 3 | 5 | C | A |
| P01 | Gemini run 2 | 19 | 6 | 12 | 1 | 6 of 11 | 1 | 7 | C | A |
| P01 | Perplexity run 1 | 14 | 2 | 12 | 0 | 2 of 11 | 1 | 10 | C | A |
| P01 | RightFit | 13 | 7 | 3 | 1 | 7 of 11 | 0 | 13 | B | A |
| P02 | Claude.ai run 1 | 25 | 6 | 10 | 9 | 6 of 7 | 2 | 2 | C | A |
| P02 | Claude.ai run 2 | 17 | 3 | 9 | 5 | 3 of 7 | 1 | 3 | C | A |
| P02 | ChatGPT run 1 | 19 | 3 | 9 | 3 | 3 of 7 | 1 | 4 | C | A |
| P02 | ChatGPT run 2 | 17 | 2 | 9 | 4 | 2 of 7 | 3 | 9 | C | A |
| P02 | Gemini run 1 | 22 | 4 | 10 | 8 | 4 of 7 | 12 | 5 | C | A |
| P02 | Gemini run 2 | 15 | 2 | 6 | 7 | 2 of 7 | 7 | 4 | C | A |
| P02 | RightFit | 3 | 1 | 1 | 1 | 1 of 7 | 0 | 3 | B | A |

Real, not a problem and can't tell count groups, so a finding said twice in one answer counts once. "Luca" is his reference answer in `data/maf/reference/`.

## All runs together

| Package | Source | Findings | Real (groups) | Not a problem | Can't tell |
|---|---|---|---|---|---|
| P01 | RightFit | 13 | 7 of 11 | 3 | 1 |
| P01 | all chatbots, 7 runs | 145 | 8 of 11 | 31 | 6 |
| P02 | RightFit | 3 | 1 of 7 | 1 | 1 |
| P02 | all chatbots, 6 runs | 115 | 7 of 7 | 21 | 14 |

- P01: 4 real problems found by both, 3 only by RightFit (all three about the pump set's separate control panel), 4 only by the chatbots;
- P02: RightFit found 1 of the 7 real problems; the other 6 were found only by chatbots, 3 of them only by Claude.ai, and Claude.ai found all 7 across its two runs;
- the two runs of the same chatbot share only half to two thirds of their findings:

| Package | Chatbot | Same finding in both runs | In one run only | Same answer |
|---|---|---|---|---|
| P01 | Claude.ai | 10 | 5 | yes |
| P01 | ChatGPT | 17 | 16 | yes |
| P01 | Gemini | 14 | 10 | yes |
| P02 | Claude.ai | 13 | 16 | yes |
| P02 | ChatGPT | 10 | 10 | yes |
| P02 | Gemini | 13 | 11 | yes |

## What the numbers say

- Every chatbot run answered C (revise and resubmit) on both packages; Luca's answer is A on both, and RightFit's draft is B. No chatbot run came closer to his answer than RightFit;
- most chatbot findings are true but not worth raising: across all runs, 52 groups not a problem against 15 real. RightFit raised 4 not a problem against 8 real;
- chatbots find real problems that RightFit's checks do not cover, above all on P02 (an air handling unit with a DX kit), where RightFit has fewer rules;
- RightFit gave no wrong page or quote; chatbots gave 42 quotes that were not found on the page they named (checked automatically, see the limits).

## Open, for Luca

- 20 groups are marked can't tell, among them F050 (corrosion class of the outer skin) and F080 (control sensors rated to −10 °C on a unit outdoors at −15 °C); they are counted as can't tell here and are his to decide;
- the 66 rows `score` lists to check by hand (pages and quotes it could not match or could not read) are not checked yet; "wrong page or quote" is the script's count and may include quotes that are on the page in a form the text layer does not match.

## Limits

- Two packages, both used to build the rules: a demonstration, not a test. The test runs on the 20 locked packages of the second batch (`test_set.csv`) after Luca's reference answers;
- Luca wrote the reference answers and judged the findings himself; there is no second reviewer yet;
- the answers were split into findings with their sources visible, and RightFit's rows can be told apart by their form (rule codes, "no file given"), so the list was not fully blind;
- RightFit's rows are those of 28 Nov. After judging, Luca approved new checks drawn from this list (separate control panel, refrigerant, outdoor parts against cold, control signal, casing corrosion); counting them here would score RightFit on what it learned from the test, so they are left out;
- Gemini and Perplexity were run outside the protocol; Perplexity has one run and no P02 answer;
- no times were measured on these packages.
