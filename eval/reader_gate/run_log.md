# AI reader gate: every run

Each run of `python3 -m eval.reader_gate.gate` on P01 and P02 against the 95 values Luca confirmed, kept or refused
(idea from Rooftops, who keep a retrained model only if its error goes down and write down the ones that failed).
Prompt is the first 8 characters of the sha256 of `ingest/prompts/reader.md`. Errors name the value, never its content.

| date | model laptop / online | prompt | right | wrong | missed | invented | result | errors |
|---|---|---|---|---|---|---|---|---|
