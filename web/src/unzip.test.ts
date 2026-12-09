import { test } from "node:test";
import assert from "node:assert/strict";
import { zipSync, strToU8 } from "fflate";
import { unpack } from "./unzip.ts";

test("a zip gives its documents, without folders, Mac copies or other kinds", () => {
  const zip = zipSync({
    "8. MAF IT 08/": new Uint8Array(),
    "8. MAF IT 08/MAF_IT_008.xls": strToU8("form"),
    "8. MAF IT 08/Q=3.5mch MAGNA3.pdf": strToU8("sheet"),
    "8. MAF IT 08/.DS_Store": strToU8("x"),
    "__MACOSX/8. MAF IT 08/._MAF_IT_008.xls": strToU8("x"),
    "8. MAF IT 08/notes.txt": strToU8("x"),
  });
  assert.deepEqual(unpack(zip).map((f) => f.name).sort(), ["MAF_IT_008.xls", "Q=3.5mch MAGNA3.pdf"]);
});

test("the same name in two folders keeps its folder", () => {
  const zip = zipSync({ "a/sheet.pdf": strToU8("1"), "b/sheet.pdf": strToU8("2") });
  assert.deepEqual(unpack(zip).map((f) => f.name).sort(), ["a - sheet.pdf", "b - sheet.pdf"]);
});
