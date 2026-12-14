# Reader gate: the AI reader changes only if it reads no worse

Idea from Rooftops (studio team 1), who keep a retrained model only if its error goes down and write down the ones
that failed.

## What it does

- The AI reader is its prompt (`ingest/prompts/reader.md`), its answer schema (`ingest/reader_schema.json`) and its
  model on the laptop (`ingest/read_package.py`) and online (`web/worker/read.ts`).
- `eval/reader_gate/gate.py` reads P01 and P02 with the current reader and scores the reading against the 95 values
  Luca confirmed in `data/maf/extracted/`: right, wrong, missed, and invented (a value where Luca found none stated).
- The new reader is kept only if it has at least as many right and no more wrong + invented than the last kept one.
  Then `eval/reader_gate/baseline.json` takes its fingerprint and score. Otherwise nothing changes and the old reader
  files are put back by hand.
- Every run, kept or refused, is a line in `eval/reader_gate/run_log.md`, naming the values it got wrong, not their
  content.
- `tests/test_reader_gate.py` and `web/worker/reader_gate.test.ts` fail while the reader differs from the fingerprint
  in `baseline.json`. The web test runs in CI before every deploy, so an unscored reader does not go online.

## Limits

- P01 and P02 are two packages, pumps and one AHU. A reader that is better on other families can still be refused.
- The AI does not answer the same twice: the same reader can score one or two values apart between runs.
- Values are compared as the checks read them: amounts by measure on the measures both give ("3 x 400 V" is
  "3 x 400 V, 50 Hz"), text by its words in any order. Free text (what an item is used for) rarely matches word for word; it counts the same for the old and the new reader.
- This is not tuning (AGENTS.md rule 7): P01 and P02 are the demonstration packages, not the test set, and the gate
  only keeps or refuses.
