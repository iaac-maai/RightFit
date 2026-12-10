// An .xlsx file's sheets as rows of cell values, for a BOQ added on the site: the engine has xlrd for .xls but no
// openpyxl, so the Worker opens the .xlsx itself (a zip of XML files) and hands ingest/boq.py the rows.
import { unzipSync, strFromU8 } from "fflate";

type Cell = string | number | boolean | null;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) => s.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (m, e: string) =>
  e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e] ?? m);
// every <t> run of a shared or inline string, joined (rich text splits one string into several runs)
const texts = (xml: string) => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => decode(m[1])).join("");
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

// "C12" -> column 2 (from 0)
function column(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "")) n = n * 26 + ch.charCodeAt(0) - 64;
  return n - 1;
}

export function xlsxSheets(bytes: Uint8Array): [string, Cell[][]][] {
  const files = unzipSync(bytes, { filter: (f) => f.name.startsWith("xl/") && f.name.endsWith(".xml") || f.name.endsWith(".rels") });
  const read = (name: string) => (files[name] ? strFromU8(files[name]) : "");
  const shared = [...read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const targets = new Map([...read("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\b[^>]*>/g)]
    .map((m) => [attr(m[0], "Id") ?? "", (attr(m[0], "Target") ?? "").replace(/^\/?(xl\/)?/, "xl/")]));
  return [...read("xl/workbook.xml").matchAll(/<sheet\b[^>]*>/g)].map((m): [string, Cell[][]] => {
    const xml = read(targets.get(attr(m[0], "r:id") ?? "") ?? "");
    const rows: Cell[][] = [];
    for (const r of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const at = Number(attr(r[0], "r")) - 1;
      const row: Cell[] = [];
      for (const c of (r[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const type = attr(c[0], "t"), body = c[2] ?? "", v = body.match(/<v>([\s\S]*?)<\/v>/)?.[1];
        const value: Cell = type === "s" ? shared[Number(v)] ?? null : type === "inlineStr" ? texts(body)
          : type === "str" || type === "e" ? (v === undefined ? null : decode(v)) : type === "b" ? v === "1"
          : v === undefined ? null : Number(v);
        const col = attr(c[0], "r") ? column(attr(c[0], "r")!) : row.length;
        while (row.length < col) row.push(null);
        row[col] = value;
      }
      while (rows.length < (Number.isFinite(at) ? at : rows.length)) rows.push([]);
      rows.push(row);
    }
    return [decode(attr(m[0], "name") ?? ""), rows];
  });
}
