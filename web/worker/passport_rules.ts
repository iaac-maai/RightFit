// The pump passport's fields, what a value may be and who may do what (spec/features/pump_passport.md). Plain
// functions with no Cloudflare in them, so passport_rules.test.ts runs them. Every "who" here is pending Luca.
import type { Role } from "./roles";

export type SectionId = "manufacturer" | "delivery" | "installation" | "warranty";
export interface Field { id: string; label: string; type: "text" | "date"; max?: number }
export interface Section { id: SectionId; title: string; fields: Field[]; enters: readonly Role[] }

const OFFICE: readonly Role[] = ["consultant", "contractor"];
const SITE: readonly Role[] = ["consultant", "site_supervisor", "contractor"];
const CONFIRMS: readonly Role[] = ["consultant", "designer", "site_supervisor", "client"]; // the reviewers
const date = (id: string, label: string): Field => ({ id, label, type: "date" });
const text = (id: string, label: string, max = 200): Field => ({ id, label, type: "text", max });

// Identity (serial number, date and country of manufacture) is not here: step 2 reads it from a nameplate photo
export const SECTIONS: readonly Section[] = [
  { id: "manufacturer", title: "Manufacturer", enters: OFFICE, fields: [text("manufacturer_name", "Company name"), text("manufacturer_address", "Address", 300)] },
  { id: "delivery", title: "Delivery", enters: SITE, fields: [date("delivered_on", "Delivered on"), text("supplied_by", "Supplied by (company)"), text("delivery_note", "Delivery note number")] },
  { id: "installation", title: "Installation", enters: SITE, fields: [date("installed_on", "Installed on"), text("location", "Location"), text("installed_by", "Installed by (company)")] },
  { id: "warranty", title: "Warranty", enters: OFFICE, fields: [date("warranty_start", "Start"), date("warranty_end", "End")] },
];

export const mayEnter = (role: Role, section: SectionId) => SECTIONS.some((s) => s.id === section && s.enters.includes(role));
export const mayConfirm = (role: Role) => CONFIRMS.includes(role);

// A date that exists, written 2026-12-01 (30 February would roll over into March, so it is compared back)
function realDate(v: string) {
  const at = Date.parse(`${v}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(at) && new Date(at).toISOString().startsWith(v);
}

// What a person sent for one section, trimmed and checked; current holds the values already recorded
export function check(sectionId: unknown, values: unknown, current: Record<string, string>): { values: Record<string, string> } | { error: string } {
  const section = SECTIONS.find((s) => s.id === sectionId);
  if (!section) return { error: "No such section." };
  const entries = values && typeof values === "object" ? Object.entries(values) : [];
  if (!entries.length) return { error: "Nothing to save." };
  const out: Record<string, string> = {};
  for (const [id, raw] of entries) {
    const field = section.fields.find((f) => f.id === id);
    if (!field || typeof raw !== "string") return { error: "No such field." };
    const value = raw.replace(/[\s\u0000-\u001f\u007f]+/g, " ").trim();
    if (value && field.type === "date" && !realDate(value)) return { error: `${field.label}: write a date like 2026-12-01.` };
    if (field.max && value.length > field.max) return { error: `${field.label}: at most ${field.max} characters.` };
    out[id] = value;
  }
  const all = { ...current, ...out };
  if (section.id === "warranty" && all.warranty_start && all.warranty_end && all.warranty_end < all.warranty_start) {
    return { error: "The warranty cannot end before it starts." };
  }
  return { values: out };
}

// One row of passport_entry
export interface Entry {
  id: number; unit: number; field: string; value: string; product: string; recordedById: string | null; recordedBy: string | null;
  recordedAt: string; confirmedAt: string | null; confirmedBy: string | null;
}
export type Shown = Pick<Entry, "id" | "value" | "recordedBy" | "recordedAt" | "confirmedAt" | "confirmedBy">;
export interface PassportView {
  sections: { id: SectionId; title: string; mayEdit: boolean; toConfirm: number[]; fields: (Field & { entry: Shown | null })[] }[];
  productChanged: boolean; // something was entered when this item was another product
}

// The newest row of each field of unit 1 (rows come oldest first). Several units are later (spec, section 8)
export function current(rows: Entry[]) {
  return new Map(rows.filter((r) => r.unit === 1).map((r) => [r.field, r]));
}

// The passport as one person sees it
export function view(rows: Entry[], role: Role, userId: string, approved: boolean, product: string): PassportView {
  const now = current(rows);
  const filled = (id: string) => (now.get(id)?.value ? now.get(id)! : null);
  return {
    sections: SECTIONS.map((s) => ({
      id: s.id, title: s.title,
      mayEdit: approved && mayEnter(role, s.id),
      toConfirm: !approved || !mayConfirm(role) ? [] : s.fields.flatMap((f) => {
        const e = filled(f.id);
        return e && !e.confirmedAt && e.recordedById !== userId ? [e.id] : [];
      }),
      fields: s.fields.map((f) => {
        const e = filled(f.id);
        return {
          ...f,
          entry: e && { id: e.id, value: e.value, recordedBy: e.recordedBy, recordedAt: e.recordedAt, confirmedAt: e.confirmedAt, confirmedBy: e.confirmedBy },
        };
      }),
    })),
    productChanged: [...now.values()].some((e) => e.value && e.product !== product),
  };
}
