// The plain rules of reading a package online (read.ts), kept apart so they are tested without Cloudflare

// What a package's files give the reader: the PDFs page by page, the .xls files (one of them is the form)
export function sortFiles(names: string[]) {
  return {
    pdfs: names.filter((n) => /\.pdf$/i.test(n)).sort(),
    forms: names.filter((n) => /\.xls$/i.test(n)).sort(),
  };
}

// The AI's answer is the JSON object alone; a model that wraps it in a code fence still gives the same object
export function answerOf(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(t);
}

// The parts of a reading a person confirms: each item's values, and the documents (with their matches to items)
type Entry = { status?: string; value?: unknown; unit?: unknown; [k: string]: unknown };
export type Reading = { items: { id: string; model?: string; family?: string; values: Record<string, Entry> }[]; documents: (Entry & { file: string })[] };
const CONFIRMED = ["status", "checked_by", "verified_on", "confirmed_in"];
const same = (a: Entry, b: Entry) => JSON.stringify([a.value, a.unit ?? null]) === JSON.stringify([b.value, b.unit ?? null]);
const copy = (from: Entry, to: Entry) => CONFIRMED.forEach((k) => { if (from[k] !== undefined) to[k] = from[k]; });

export function keepConfirmed(old: Reading, now: Reading) {
  for (const item of now.items) {
    const was = old.items.find((i) => i.family === item.family && i.model && i.model === item.model) ?? old.items.find((i) => i.id === item.id);
    for (const [key, entry] of Object.entries(was ? item.values : {})) {
      const prev = was!.values[key];
      if (prev?.status === "verified" && same(prev, entry)) copy(prev, entry);
    }
  }
  for (const doc of now.documents) {
    const prev = old.documents.find((d) => d.file === doc.file);
    if (prev?.status === "verified" && prev.doc_type === doc.doc_type) copy(prev, doc);
  }
}
