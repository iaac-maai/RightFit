// What the passport booklet says, page by page (spec/features/pump_passport.md §8). It only rearranges the answer of
// the record's API: nothing is read, checked or added here. No imports at run time, so booklet.test.ts runs it.
import type { HandoverOne } from "../worker/handover_rules";

export type State = "none" | "entered" | "confirmed" | "form"; // form: from the approval form, confirmed by nobody here
export interface BookField { label: string; value: string | null; state: State; note: string | null; wide: boolean }
export interface Stamp { event: "approved" | "delivered" | "installed" | "confirmed"; date: string; letter?: string }
export interface BookPage {
  title: string; fields: BookField[]; stamps: Stamp[];
  awaiting: boolean;   // something entered here is not confirmed, so the page gets no stamp
  note: string | null; // said once for the page
  long: boolean;       // so much text that the values are set smaller, to stay on the page
}
export interface Book {
  name: string; maker: string; form: string; pages: BookPage[]; warnings: string[];
  prompt: string | null; // what waits for this person; null for someone with nothing to do
}

// web/public/favicon.svg, shape by shape, for the cover's one-colour gold version (booklet.test.ts compares them)
export const LOGO = {
  corner: 7,
  letter: "M9 23V9h6.2c3 0 4.8 1.6 4.8 4.1 0 1.9-1 3.2-2.7 3.7L20.6 23h-3.3l-3-5.9H12V23z",
  counter: { x: 12, y: 11.6, width: 3.4, height: 3.1, rx: ".6" },
  dot: { cx: 23.5, cy: 21.5, r: 3.2 },
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const who = (name: string | null) => name ?? "a former member";
const long = (fields: BookField[]) => fields.reduce((n, f) => n + (f.value?.length ?? 0), 0) > 220;
const plain = (label: string, value: string | null, wide = false): BookField => ({ label, value: value || null, state: value ? "form" : "none", note: null, wide });

type Section = NonNullable<HandoverOne["passport"]>["sections"][number];

function sectionPage(s: Section): BookPage {
  const fields = s.fields.map((f): BookField => {
    const e = f.entry;
    const wide = s.id !== "warranty"; // only the warranty's two dates share a row
    if (!e) return { label: f.label, value: null, state: "none", note: null, wide };
    const entered = `Entered by ${who(e.recordedBy)}, ${day(e.recordedAt)}`;
    return {
      label: f.label, wide, value: f.type === "date" ? day(e.value) : e.value,
      state: e.confirmedAt ? "confirmed" : "entered",
      note: `${entered} · ${e.confirmedAt ? `confirmed by ${who(e.confirmedBy)}, ${day(e.confirmedAt)}` : "not confirmed"}`,
    };
  });
  // A stamp means confirmed: none while anything entered on the page waits
  const awaiting = fields.some((f) => f.state === "entered");
  const stamps: Stamp[] = [];
  if (!awaiting) {
    const event = s.id === "delivery" ? "delivered" : s.id === "installation" ? "installed" : null;
    const when = s.fields.find((f) => f.id === `${event}_on`)?.entry;
    if (event && when) stamps.push({ event, date: day(when.value) });
    // CONFIRMED only when nothing on the page is missing either
    const confirmed = s.fields.map((f) => f.entry?.confirmedAt).filter((at): at is string => Boolean(at));
    if (confirmed.length === s.fields.length) stamps.push({ event: "confirmed", date: day(confirmed.sort().at(-1)!) });
  }
  // one note for the page when every value on it says the same
  const notes = new Set(fields.flatMap((f) => (f.note ? [f.note] : [])));
  const note = notes.size === 1 && fields.filter((f) => f.note).length > 1 ? [...notes][0]! : null;
  return { title: s.title, stamps, awaiting, note, long: long(fields), fields: note ? fields.map((f) => ({ ...f, note: null })) : fields };
}

// What the Worker says this person may do (toConfirm, mayEdit): values to confirm first, else the first section they
// may enter that holds nothing
function waiting(sections: Section[]) {
  const n = sections.reduce((sum, s) => sum + s.toConfirm.length, 0);
  if (n) return `${n} ${n === 1 ? "value awaits" : "values await"} your confirmation`;
  const empty = sections.find((s) => s.mayEdit && s.fields.every((f) => !f.entry));
  return empty ? `Nothing entered yet for ${empty.title}` : null;
}

// The booklet of one pump, or null: only an approved pump whose passport is available has one
export function booklet(r: HandoverOne): Book | null {
  if (!r.approved || !r.passport) return null;
  const { name, brand, model } = r.product;
  const identity: BookField[] = [
    plain("Pump", name, true), plain("Maker", brand), plain("Model", model),
    plain("Form", r.formNo), plain("Revision", String(r.revision)),
    // read from a nameplate photo in step 2, which is not built
    plain("Serial number", null), plain("Manufacturing date", null), plain("Made in", null),
    plain("Approved on", day(r.answeredAt)),
  ];
  const note = [r.answeredBy ? `Answer recorded by ${r.answeredBy}.` : "", r.answer === "B" ? "Approved with comments: see the signed form." : ""]
    .filter(Boolean).join(" ") || null;
  const warnings = [
    r.later ? `This passport is for revision ${r.revision}. The project holds revision ${r.later.revision} of this form.` : "",
    r.passport.productChanged ? "Something here was entered when this entry of the form named another product. Check it before relying on it." : "",
  ].filter(Boolean);
  return {
    name, maker: [brand, model].filter(Boolean).join(" · "), form: `${r.formNo} rev ${r.revision}`, warnings, prompt: waiting(r.passport.sections),
    pages: [
      { title: "Identity and approval", fields: identity, awaiting: false, note, long: long(identity), stamps: [{ event: "approved", date: day(r.answeredAt), letter: r.answer }] },
      ...r.passport.sections.map(sectionPage),
      { title: "Maintenance: later", fields: [], stamps: [], awaiting: false, long: false, note: "Not built. RightFit holds no maintenance record of this pump." },
    ],
  };
}
