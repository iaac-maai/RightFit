// What a right click on a package offers (the Packages page), kept apart from the page so the tests run it as it is.
// The server says per package what this person may do (worker/project_data.ts, packages); the menu only offers that.
import type { PackageRow } from "./types";

export type PackageAction = "open" | "newTab" | "copyForm" | "copyLink" | "boq" | "answerForm"
  | "answerA" | "answerB" | "answerC" | "answerClear" | "correct" | "read" | "delete";

// "-" is a line between groups
export function packageActions(p: PackageRow, mayAnswer: boolean): (PackageAction | "-")[] {
  const out: (PackageAction | "-")[] = ["open", "newTab", "copyForm", "copyLink", "-", "boq"];
  if (p.letter) out.push("answerForm");
  const change: PackageAction[] = [];
  if (mayAnswer && p.letter) {
    change.push("answerA", "answerB", "answerC");
    if (p.answer) change.push("answerClear");
    change.push("correct");
  }
  if (p.mayRead) change.push("read");
  if (p.mayDelete) change.push("delete");
  return change.length ? [...out, "-", ...change] : out;
}

// The BOQ filtered on the lines a form covers: the BOQ search also looks in the forms that reach a line
export const boqOfForm = (projectId: string, formNo: string) =>
  `/p/${projectId}/boq?${new URLSearchParams({ q: `"${formNo}"` })}`;
