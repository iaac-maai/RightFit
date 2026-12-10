import { test } from "node:test";
import assert from "node:assert/strict";
import { formFix } from "./form_fix.ts";

test("a form number and revision a reviewer corrects", () => {
  assert.deepEqual(formFix({ form_no: " it  008 ", revision: "1" }), { form_no: "IT 008", revision: 1, discipline: "Heating" });
  assert.equal(formFix({ form_no: "ICS 019.1", revision: 0 }).toString().length > 0, true);
  assert.equal(typeof formFix({ form_no: "Not read yet", revision: 0 }), "string");
  assert.equal(typeof formFix({ form_no: "IS 015", revision: -1 }), "string");
});
