// Where Google sign-in may bring a person back to: only a page of this site
import assert from "node:assert/strict";
import test from "node:test";
import { returnPath } from "./return_path.ts";

test("a page of this site is kept", () => {
  assert.equal(returnPath("/p/x/handover/P01/P01-1"), "/p/x/handover/P01/P01-1");
});

test("anything that could lead to another site, or nothing, becomes the home page", () => {
  for (const path of ["//evil.com", "/\\evil.com", ""]) assert.equal(returnPath(path), "/", JSON.stringify(path));
});
