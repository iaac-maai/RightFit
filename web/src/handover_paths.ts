// The addresses of the handover pages (spec/features/pump_passport.md §8). A pump's record address, the one on its
// printed QR labels and passport, opens the booklet; the detailed view, where values are entered and confirmed, has
// its own. No imports, so handover_paths.test.ts runs it.
export const listPath = (projectId: string) => `/p/${projectId}/handover`;
export const recordPath = (projectId: string, code: string, item: string) => `${listPath(projectId)}/${code}/${item}`;
export const detailsPath = (projectId: string, code: string, item: string) => `${recordPath(projectId, code, item)}/details`;

// null: not an address of these pages. /passport was the booklet's own address before it became the default
export function parseHandover(path: string) {
  const m = path.match(/^\/p\/([\w-]+)\/handover(?:\/(P\d+)\/([\w-]+)(?:\/(passport|details))?)?$/);
  return m && { id: m[1]!, code: m[2], item: m[3], details: m[4] === "details" };
}
