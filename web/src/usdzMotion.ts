// iPhone's AR (Quick Look) opens a USDZ file and plays movement written into it as time samples. three.js writes a still
// USDZ; this adds the movement: the motor group named "motor-0" rises by `lift` metres and comes back, over 4 seconds,
// in a loop. Only the transform of that one group changes; everything else in the file is left as written.
import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from "three/examples/jsm/libs/fflate.module.js";

const FPS = 24, END = 4 * FPS;

export function liftMotor(usdz: Uint8Array, lift: number): Uint8Array {
  const files = unzipSync(usdz);
  const name = Object.keys(files).find((f) => f.endsWith(".usda"));
  if (!name) return usdz;
  let text = strFromU8(files[name]);
  // the layer's clock: 24 frames a second, 4 seconds
  text = text.replace("\tdefaultPrim = \"Root\"", `\tdefaultPrim = "Root"\n\tstartTimeCode = 0\n\tendTimeCode = ${END}\n\ttimeCodesPerSecond = ${FPS}`);
  // the motor group's transform, still, becomes the same transform at four moments, lifted in the middle two
  const at = text.indexOf('def Xform "motor0"');
  if (at < 0) return usdz;
  const re = /matrix4d xformOp:transform = \( (\([^)]*\)), (\([^)]*\)), (\([^)]*\)), \(([^)]*)\) \)/y;
  const from = text.indexOf("matrix4d xformOp:transform", at);
  re.lastIndex = from;
  const m = re.exec(text);
  if (!m) return usdz;
  const [x, y, z, w] = m[4].split(",").map((v) => Number(v.trim()));
  const pose = (dy: number) => `( ${m[1]}, ${m[2]}, ${m[3]}, (${x}, ${(y + dy).toFixed(5)}, ${z}, ${w}) )`;
  const samples = `matrix4d xformOp:transform.timeSamples = {\n\t\t\t\t0: ${pose(0)},\n\t\t\t\t${FPS}: ${pose(0)},\n\t\t\t\t${2 * FPS}: ${pose(lift)},\n\t\t\t\t${3 * FPS}: ${pose(lift)},\n\t\t\t\t${END}: ${pose(0)},\n\t\t\t}`;
  text = text.slice(0, from) + samples + text.slice(from + m[0].length);
  files[name] = strToU8(text);
  // a USDZ is a zip with no compression and every file starting on a 64-byte boundary
  const out: Zippable = {};
  let offset = 0;
  for (const [f, data] of Object.entries(files)) {
    offset += 30 + f.length;
    const pad = (64 - (offset % 64)) % 64;
    const extra = pad >= 4 ? pad : pad + 64; // an extra field needs at least 4 bytes of its own
    out[f] = [data, { extra: { 12345: new Uint8Array(extra - 4) } }];
    offset += extra + data.length;
  }
  return zipSync(out, { level: 0 });
}
