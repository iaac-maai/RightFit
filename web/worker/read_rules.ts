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
