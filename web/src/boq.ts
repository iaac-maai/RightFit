// Finding lines on the BOQ page: the search and the filters, kept out of the page so the tests run them as they are.
import type { BoqLine } from "./types";
import type { Entry, Status } from "../worker/register";

// Lower case, no diacritics, Ø and Φ as one sign, "DN 50" as "dn50", "2,5" as "2.5": what a person types matches
// however the BOQ wrote it
export function plain(text: string): string {
  return text.normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[øφф]\s*/g, "ø").replace(/\b(dn|pn)\s+(?=\d)/g, "$1").replace(/(\d),(\d)/g, "$1.$2")
    .replace(/\s+/g, " ").trim();
}

export interface Search { all: string[]; none: string[] }

// The search box: every word must be on the line, "in quotes" keeps words together, -word leaves lines out
export function parseSearch(text: string): Search {
  const out: Search = { all: [], none: [] };
  for (const m of text.matchAll(/(-?)"([^"]+)"|(-?)(\S+)/g)) {
    const not = Boolean(m[1] || m[3]);
    const word = plain(m[2] ?? m[4] ?? "");
    if (word && word !== "-") (not ? out.none : out.all).push(word);
  }
  return out;
}

export interface Filters { q: string; file: string; sheet: string; section: string; status: Status | ""; zero: boolean }
export const NO_FILTERS: Filters = { q: "", file: "", sheet: "", section: "", status: "", zero: false };

// Everything the search looks in: the line's number, words, section, unit, producer, standards and the forms that reach it
export const haystack = (l: BoqLine, e: Entry) =>
  plain([l.nr, l.text, l.section, l.sheet, l.unit, l.producer, l.standards, ...e.forms.map((f) => f.form)].filter(Boolean).join(" "));

// A quantity of 0 is a line the execution design dropped: hidden unless asked for
export const isZero = (l: BoqLine) => l.qty !== null && l.qty !== "" && Number(l.qty) === 0;

export function shows(l: BoqLine, e: Entry, f: Filters, words: Search, hay = haystack(l, e)): boolean {
  return (!f.file || l.file === f.file) && (!f.sheet || l.sheet === f.sheet) && (!f.section || (l.section ?? "") === f.section)
    && (!f.status || e.status === f.status) && (f.zero || !isZero(l))
    && words.all.every((w) => hay.includes(w)) && !words.none.some((w) => hay.includes(w));
}

// The filters in the address, so a filtered BOQ can be sent as a link and survives a reload
export function fromQuery(search: string): Filters {
  const q = new URLSearchParams(search);
  return { q: q.get("q") ?? "", file: q.get("file") ?? "", sheet: q.get("sheet") ?? "", section: q.get("section") ?? "",
    status: (q.get("status") ?? "") as Status | "", zero: q.get("zero") === "1" };
}

export function toQuery(f: Filters): string {
  const q = new URLSearchParams();
  for (const k of ["q", "file", "sheet", "section", "status"] as const) if (f[k]) q.set(k, f[k]);
  if (f.zero) q.set("zero", "1");
  const s = q.toString();
  return s ? `?${s}` : "";
}

// Pieces of a text with the searched words marked, for <mark>; matching is on the plain form, letter for letter
export function marked(text: string, words: string[]): { part: string; hit: boolean }[] {
  if (!words.length) return [{ part: text, hit: false }];
  // plain() keeps one letter per letter only without its spacing and sign changes, so mark on lower case, no diacritics
  const low = text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (low.length !== text.length) return [{ part: text, hit: false }];
  const hit = new Array<boolean>(text.length).fill(false);
  for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) hit.fill(true, i, i + w.length);
  const out: { part: string; hit: boolean }[] = [];
  for (let i = 0; i < text.length; i++) {
    if (out.length && out[out.length - 1].hit === hit[i]) out[out.length - 1].part += text[i];
    else out.push({ part: text[i], hit: hit[i] });
  }
  return out;
}
