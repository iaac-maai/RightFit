// Reading a package online (read_rules.ts): which files the reader takes, and the AI's answer as the JSON object alone
import assert from "node:assert/strict";
import { test } from "node:test";
import { answerOf, sortFiles } from "./read_rules.ts";

test("the reader takes the PDFs page by page and the .xls files as the form", () => {
  assert.deepEqual(sortFiles(["b.pdf", "Form.XLS", "a.PDF", "photo.jpg", "list.xlsx"]),
    { pdfs: ["a.PDF", "b.pdf"], forms: ["Form.XLS"] });
});

test("an answer in a code fence gives the same object, anything else is refused", () => {
  assert.deepEqual(answerOf('```json\n{"items": []}\n```'), { items: [] });
  assert.deepEqual(answerOf(' {"items": []} '), { items: [] });
  assert.throws(() => answerOf("Here is the reading: {}"));
});
