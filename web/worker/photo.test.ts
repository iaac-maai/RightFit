// The photo a person adds. Run with `npm test`.
import assert from "node:assert/strict";
import { test } from "node:test";
import { photoType } from "./photo.ts";

test("only PNG and JPEG photos are kept, by their first bytes", () => {
  assert.equal(photoType(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0])), "image/png");
  assert.equal(photoType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), "image/jpeg");
  assert.equal(photoType(new TextEncoder().encode("<svg onload=alert(1)>")), null);
});
