// A package sent as one .zip: its files are taken out in the browser and sent one by one, as if chosen by hand.
import { unzipSync } from "fflate";

export const ACCEPT = ".pdf,.xls,.xlsx,.doc,.docx,.jpg,.jpeg,.png";
const KEEP = new Set(ACCEPT.split(","));

// The files of a zip worth sending: the accepted kinds only, without the folders, the Mac's __MACOSX copies and
// hidden files. Each keeps its own name; a name met twice in two folders gets its folder in front.
export function unpack(bytes: Uint8Array): { name: string; data: Uint8Array }[] {
  const all = Object.entries(unzipSync(bytes)).filter(([path, data]) => {
    const name = path.split("/").pop() ?? "";
    const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
    return data.length > 0 && !path.startsWith("__MACOSX/") && !name.startsWith(".") && KEEP.has(ext);
  });
  const base = (path: string) => path.split("/").pop() as string;
  const seen = new Map<string, number>();
  for (const [path] of all) seen.set(base(path), (seen.get(base(path)) ?? 0) + 1);
  return all.map(([path, data]) => ({
    name: seen.get(base(path))! > 1 ? path.split("/").slice(-2).join(" - ") : base(path), data,
  }));
}

// The chosen files with every .zip replaced by what it holds.
export async function expand(chosen: File[]): Promise<File[]> {
  const out: File[] = [];
  for (const f of chosen) {
    if (!f.name.toLowerCase().endsWith(".zip")) { out.push(f); continue; }
    for (const { name, data } of unpack(new Uint8Array(await f.arrayBuffer()))) out.push(new File([data.slice()], name));
  }
  return out;
}
