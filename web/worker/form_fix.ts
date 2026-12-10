// The discipline a form number gives, as ingest/read_package.py DISCIPLINES
const DISCIPLINES: Record<string, string> = { IS: "Plumbing", IT: "Heating", IV: "HVAC", IE: "Electrical", ICS: "Low current" };

// A reviewer's correction of what the reader took from the form: its number and revision (Luca, 10 Dec)
export function formFix(change: Record<string, unknown>): { form_no: string; revision: number; discipline: string } | string {
  const formNo = String(change.form_no ?? "").replace(/\s+/g, " ").trim().toUpperCase();
  const revision = Number(change.revision);
  if (!/^[A-Z]{2,4} \d{1,3}(\.\d+)?$/.test(formNo)) return "A form number is written like IT 008.";
  if (!Number.isInteger(revision) || revision < 0 || revision > 99) return "A revision is a whole number, 0 to 99.";
  return { form_no: formNo, revision, discipline: DISCIPLINES[formNo.split(" ")[0]] ?? "" };
}
