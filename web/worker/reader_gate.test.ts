// The AI reader gate (eval/reader_gate/gate.py, idea from Rooftops): the reader deployed online is the one the gate
// scored on P01 and P02. Fails when the prompt, the schema or the online model changed without a kept gate run.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (f: string) => readFileSync(new URL(f, root));

test("the reader online is the one the gate scored", () => {
  const base = JSON.parse(read("eval/reader_gate/baseline.json").toString());
  for (const [file, sha] of Object.entries(base.files)) {
    assert.equal(createHash("sha256").update(read(file)).digest("hex"), sha, `${file} changed: run the reader gate`);
  }
  const model = /READER_MODEL\s*=\s*"([^"]+)"/.exec(read("web/worker/read.ts").toString())?.[1];
  assert.equal(model, base.online_model, "the online reader model changed: run the reader gate");
});
