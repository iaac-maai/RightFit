# AI reader gate: every run

Each run of `python3 -m eval.reader_gate.gate` on P01 and P02 against the 95 values Luca confirmed, kept or refused
(idea from Rooftops, who keep a retrained model only if its error goes down and write down the ones that failed).
Prompt is the first 8 characters of the sha256 of `ingest/prompts/reader.md`. Errors name the value, never its content.

| date | model laptop / online | prompt | right | wrong | missed | invented | result | errors |
|---|---|---|---|---|---|---|---|---|
| 2026-12-14 | sonnet / claude-sonnet-5-5 | 8539b7db | 62 | 23 | 10 | 1 | kept | P01-1.used_for wrong, P01-1.voltage wrong, P01-1.bms_protocol wrong, P01-2.used_for wrong, P01-2.voltage wrong, P01-2.max_pressure wrong, P01-3.used_for wrong, P01-3.voltage wrong, P01-4.used_for wrong, P01-4.voltage wrong, P02-1.used_for wrong, P02-1.external_pressure_supply wrong, P02-1.external_pressure_extract wrong, P02-1.filter_supply wrong, P02-1.filter_extract wrong, P02-1.filter_warning wrong, P02-1.energy_class wrong, P02-1.sound_power invented, P02-1.voltage wrong, P02-1.starting_method wrong, P02-2.used_for wrong, P02-2.refrigerant_charge wrong, P02-2.voltage wrong, P02-3.used_for wrong |
| 2026-12-14 | sonnet / claude-sonnet-5-5 | 8539b7db | 71 | 14 | 10 | 1 | kept | P01-1.used_for wrong, P01-2.used_for wrong, P01-2.max_pressure wrong, P01-3.used_for wrong, P01-4.used_for wrong, P02-1.used_for wrong, P02-1.external_pressure_supply wrong, P02-1.external_pressure_extract wrong, P02-1.filter_supply wrong, P02-1.filter_warning wrong, P02-1.energy_class wrong, P02-1.sound_power invented, P02-2.used_for wrong, P02-2.refrigerant_charge wrong, P02-3.used_for wrong |
