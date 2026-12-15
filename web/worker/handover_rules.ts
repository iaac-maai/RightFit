import type { PassportView } from "./passport_rules";

// What the handover pages list and show (spec/features/handover_record.md). Plain functions with no Cloudflare
// in them, so handover_rules.test.ts runs them with Node's own test runner.

// The answers that count as approved: A, and B (approved with comments). Luca, 15 Dec 2026 (docs/decisions.md)
export const APPROVED_ANSWERS: readonly string[] = ["A", "B"];
export const approved = (answer: string | null | undefined) => APPROVED_ANSWERS.includes(answer ?? "");

// Who the Library menu offers the handover pages to: the roles that see the forms, as the Worker checks (seesForms).
// The contractor is one of them, and enters delivery and installation in the passport
export const opensHandover = (role: string) => ["consultant", "designer", "site_supervisor", "client", "contractor"].includes(role);

// Pumps only. The family is read with the package and nobody confirms it (spec, section 2)
export const pumpIds = (items: { id: string; family?: string }[]) => items.filter((i) => i.family === "pump").map((i) => i.id);

interface Value {
  key: string; what: string; value: unknown; unit: string | null; source: string; page: number | string | null;
  status: string; checked_by?: string | null; verified_on?: string | null;
}
// The parts of a package's review (app/review_core.py) that a record reads
export interface Review {
  items: { id: string; name: string; brand?: string; model?: string | null; values: Value[] }[];
  documents: {
    file: string; type: string; pages: number; status: string;
    matches: { item: string | null; kind: string; status: string }[];
  }[];
}

export interface HandoverDocument {
  file: string; type: string | null; pages: number; how: string;
  confirmed: boolean; // a person confirmed the match; if not, only the AI made it
}
export interface PumpRecord {
  product: { id: string; name: string; brand: string; model: string };
  values: { what: string; value: unknown; unit: string | null; source: string; page: number | string | null; checkedBy: string | null }[];
  notShown: number;       // values that nobody confirmed, or that the documents do not state
  confirmedAfter: number; // values confirmed on a later day than the answer
  documents: HandoverDocument[];
  otherFiles: string[];   // only on a form whose products are all pumps
}

// What the two routes answer (handover.ts), as the pages read it
export interface HandoverForm {
  code: string; formNo: string; revision: number; answer: string; answeredAt: string;
  pumps: { id: string; name: string; brand: string; model: string; confirmed: number; notShown: number; documents: number }[];
}
export interface HandoverList { project: string; forms: HandoverForm[] }
export type HandoverOne = {
  project: string; code: string; formNo: string; revision: number;
  later: { code: string; formNo: string; revision: number; listed: string | null } | null; // listed: a pump of it to open
  passport: PassportView | null; // null: not available yet (its table is not there)
} & ({ approved: false; product: PumpRecord["product"] } | ({ approved: true; answer: string; answeredAt: string; answeredBy: string | null } & PumpRecord));

// One pump's record, or null when the product is not a pump of this package
export function record(review: Review, items: { id: string; family?: string }[], itemId: string, files: string[], answeredAt: string): PumpRecord | null {
  const pumps = pumpIds(items);
  const item = review.items.find((i) => i.id === itemId);
  if (!item || !pumps.includes(itemId)) return null;
  const shown = item.values.filter((v) => v.status === "verified");
  const documents = review.documents.flatMap((d) => {
    const mine = d.matches.filter((m) => m.item === itemId);
    if (!mine.length || !files.includes(d.file)) return [];
    const sure = mine.find((m) => m.status === "verified");
    return [{ file: d.file, type: d.status === "verified" ? d.type : null, pages: d.pages, how: (sure ?? mine[0]).kind, confirmed: Boolean(sure) }];
  });
  const allPumps = pumps.length === items.length;
  return {
    product: { id: item.id, name: item.name, brand: item.brand ?? "", model: item.model ?? "" },
    values: shown.map((v) => ({ what: v.what, value: v.value, unit: v.unit, source: v.source, page: v.page, checkedBy: v.checked_by ?? null })),
    notShown: item.values.length - shown.length,
    confirmedAfter: shown.filter((v) => (v.verified_on ?? "") > answeredAt.slice(0, 10)).length,
    documents,
    otherFiles: allPumps ? files.filter((f) => !documents.some((d) => d.file === f)) : [],
  };
}

// The newest later revision of the same form in the project, if there is one
export function laterRevision<T extends { code: string; formNo: string; revision: number }>(all: T[], of: T): T | null {
  const later = all.filter((p) => p.formNo === of.formNo && p.revision > of.revision);
  return later.sort((a, b) => b.revision - a.revision)[0] ?? null;
}
