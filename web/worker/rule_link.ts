// The official text opened at the rule's own sentence, highlighted by the browser (a URL text fragment,
// #:~:text=start,end; Chrome, Edge, Safari and Firefox). Idea from NOMAD (iaac-maai/nomad), whose law book opens
// each rule's source at its place; our sources are the official web pages, so the sentence finds the place.
// When the page's wording differs, the page simply opens at the top.
const part = (words: string[]) => encodeURIComponent(words.join(" ")).replaceAll("-", "%2D");

export function atQuote(url: string, quote?: string | null): string {
  const words = (quote ?? "").trim().split(/\s+/).filter(Boolean);
  if (!url || !words.length) return url ?? "";
  // a long quote by its first and last words, so a small difference in the middle (a dash, a subscript) still finds it
  const text = words.length > 8 ? `${part(words.slice(0, 4))},${part(words.slice(-4))}` : part(words);
  return `${url}${url.includes("#") ? "" : "#"}:~:text=${text}`;
}
