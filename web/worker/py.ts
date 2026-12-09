// What the port of the MAF checks (maf_checks.ts, maf_review.ts) needs to behave as Python does: the same text for a
// value ("True", "None", "5e-05"), the same errors for a value of the wrong kind, dates as Python's datetime.date.
// The checks run on JSON, so only JSON's kinds of value matter here: null, true/false, numbers, strings, lists, objects.

export type O = Record<string, any>;

// A Python exception by name: ValueError's message is shown to the person as it is, the others as a request that did
// not fit (maf_review.ts, run), as web/engine/entry.py does.
export class PyError extends Error {
  constructor(name: string, message: string) {
    super(message);
    this.name = name;
  }
}
export const valueError = (message: string) => new PyError("ValueError", message);
export const keyError = (key: unknown) => new PyError("KeyError", repr(key));
export const typeError = (message: string) => new PyError("TypeError", message);
export const stopIteration = () => new PyError("StopIteration", "");

export function typeName(x: unknown): string {
  if (x === null || x === undefined) return "NoneType";
  if (typeof x === "boolean") return "bool";
  if (typeof x === "number") return Number.isInteger(x) && Math.abs(x) < 1e21 ? "int" : "float";
  if (typeof x === "string") return "str";
  return Array.isArray(x) ? "list" : "dict";
}

// Python's repr() of a number that came through JSON: whole numbers are ints, the rest floats (5e-05, 1e+21).
function number(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x > 0 ? "inf" : "-inf";
  if (Number.isInteger(x) && Math.abs(x) < 1e21) return String(x);
  const [m, e] = x.toExponential().split("e");
  const exp = Number(e);
  if (exp >= -4 && exp < 16) return String(x);
  return `${m}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
}

export function repr(x: unknown): string {
  if (typeof x === "string") {
    const quote = x.includes("'") && !x.includes('"') ? '"' : "'";
    let out = "";
    for (const ch of x) {
      const c = ch.codePointAt(0)!;
      if (ch === "\\" || ch === quote) out += "\\" + ch;
      else if (ch === "\n") out += "\\n";
      else if (ch === "\r") out += "\\r";
      else if (ch === "\t") out += "\\t";
      else if (c < 0x20 || (c >= 0x7f && c < 0xa0)) out += "\\x" + c.toString(16).padStart(2, "0");
      else out += ch;
    }
    return quote + out + quote;
  }
  if (Array.isArray(x)) return `[${x.map(repr).join(", ")}]`;
  if (x !== null && typeof x === "object") return `{${Object.entries(x).map(([k, v]) => `${repr(k)}: ${repr(v)}`).join(", ")}}`;
  return str(x);
}

// Python's str(): what an f-string writes for a value
export function str(x: unknown): string {
  if (x === null || x === undefined) return "None";
  if (typeof x === "boolean") return x ? "True" : "False";
  if (typeof x === "number") return number(x);
  if (typeof x === "string") return x;
  return repr(x);
}

export function truthy(x: unknown): boolean {
  if (x === null || x === undefined || x === false || x === "" || x === 0) return false;
  if (Array.isArray(x)) return x.length > 0;
  if (typeof x === "object") return Object.keys(x as object).length > 0;
  return true; // NaN is true in Python
}

// d.get(k, default) and d[k] on a dict
export const has = (o: O, k: string) => Object.hasOwn(o, k);
export const get = (o: O, k: string, otherwise: unknown = null) => (Object.hasOwn(o, k) ? o[k] : otherwise);
export function at(o: O, k: string) {
  if (o === null || typeof o !== "object" || !Object.hasOwn(o, k)) throw keyError(k);
  return o[k];
}

const NUMERIC = (x: unknown): x is number | boolean => typeof x === "number" || typeof x === "boolean";

// a >= b and the like, with Python's rule: numbers with numbers, text with text, anything else is a TypeError
export function compare(a: unknown, op: ">=" | "<=" | "<" | ">", b: unknown): boolean {
  let x: number | string, y: number | string;
  if (NUMERIC(a) && NUMERIC(b)) [x, y] = [Number(a), Number(b)];
  else if (typeof a === "string" && typeof b === "string") [x, y] = [a, b];
  else throw typeError(`'${op}' not supported between instances of '${typeName(a)}' and '${typeName(b)}'`);
  return op === ">=" ? x >= y : op === "<=" ? x <= y : op === "<" ? x < y : x > y;
}

export function times(a: unknown, b: unknown): number {
  if (!NUMERIC(a) || !NUMERIC(b)) throw typeError(`unsupported operand type(s) for *: '${typeName(a)}' and '${typeName(b)}'`);
  return Number(a) * Number(b);
}

const FLOAT = /^[+-]?(?:\d(?:_?\d)*(?:\.(?:\d(?:_?\d)*)?)?|\.\d(?:_?\d)*)(?:[eE][+-]?\d(?:_?\d)*)?$/;

// Python's float(): a number, or text such as " 16 ", "1e3", "inf"
export function float(x: unknown): number {
  if (NUMERIC(x)) return Number(x);
  if (typeof x !== "string") throw typeError(`float() argument must be a string or a real number, not '${typeName(x)}'`);
  const s = x.trim();
  if (FLOAT.test(s)) return Number(s.replaceAll("_", ""));
  const special = s.toLowerCase().match(/^([+-]?)(inf|infinity|nan)$/);
  if (special) return special[2] === "nan" ? NaN : special[1] === "-" ? -Infinity : Infinity;
  throw valueError(`could not convert string to float: ${repr(x)}`);
}

// format(x, "g"): six significant digits, no trailing zeros
export function g(value: number | boolean): string {
  const x = Number(value);
  if (!Number.isFinite(x)) return number(x);
  if (x === 0) return "0";
  const [m, e] = x.toExponential(5).split("e");
  const exp = Number(e);
  const trim = (s: string) => (s.includes(".") ? s.replace(/0+$/, "").replace(/\.$/, "") : s);
  if (exp < -4 || exp >= 6) return `${trim(m)}e${exp < 0 ? "-" : "+"}${String(Math.abs(exp)).padStart(2, "0")}`;
  return trim(x.toFixed(5 - exp));
}

export function join(sep: string, parts: unknown[]): string {
  parts.forEach((p, i) => {
    if (typeof p !== "string") throw typeError(`sequence item ${i}: expected str instance, ${typeName(p)} found`);
  });
  return parts.join(sep);
}

export const capitalize = (s: string) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s);
export const words = (s: string) => s.split(/\s+/).filter(Boolean); // str.split()
export const cut = (s: string, n: number) => Array.from(s).slice(0, n).join(""); // s[:n], by characters
export const length = (s: string) => Array.from(s).length;

// str.format(**params) for templates like "The {doc} for {item} is missing"
export function format(template: string, params: O): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => str(at(params, k)));
}

// Python's sum() of floats: compensated, as Python 3.12 and later add them
export function sum(xs: number[]): number {
  let total = 0, c = 0;
  for (const x of xs) {
    const t = total + x;
    c += Math.abs(total) >= Math.abs(x) ? total - t + x : x - t + total;
    total = t;
  }
  return total + c;
}

// ---------------------------------------------------------------- dates, kept as "2026-03-16" like date.isoformat()

const DAYS_IN = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// date.fromisoformat
// shortcut: only 2026-03-16 and 20260316, not ISO week dates (2026-W12-1); add them if a reading ever carries one
export function isoDate(x: unknown): string {
  if (typeof x !== "string") throw typeError("fromisoformat: argument must be str");
  const m = x.match(/^(\d{4})-(\d{2})-(\d{2})$/) ?? x.match(/^(\d{4})(\d{2})(\d{2})$/);
  const [y, mo, d] = m ? [Number(m[1]), Number(m[2]), Number(m[3])] : [0, 0, 0];
  if (!m || y < 1 || mo < 1 || mo > 12 || d < 1 || d > DAYS_IN(y, mo)) throw valueError(`Invalid isoformat string: ${repr(x)}`);
  return `${m[1]}-${m[2]}-${m[3]}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(0);
  t.setUTCFullYear(y, m - 1, d + days); // not Date.UTC, which reads years below 100 as 19xx
  return t.toISOString().slice(0, 10);
}

// date + timedelta(weeks=w): whole days, rounded down as timedelta does
export function addWeeks(iso: string, weeks: unknown): string {
  if (!NUMERIC(weeks)) throw typeError(`unsupported type for timedelta weeks component: ${typeName(weeks)}`);
  return addDays(iso, Math.floor(Number(weeks) * 7));
}

export const today = () => new Date().toISOString().slice(0, 10); // the engine's clock is UTC, as the Python Worker's
export const dotted = (iso: string) => iso.split("-").reverse().join("."); // strftime("%d.%m.%Y")
