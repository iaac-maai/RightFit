// The link to a pump set in AR (pages/ArView.tsx): the set's name, size, pumps and service space in mm, nothing else,
// so the public AR page reads no project data. Kept apart so a project page can write the link without loading 3D.
export interface ArSet { n: string; L: number; W: number; H: number; p: number; f: number; s: number; b: number; t: number }

export const arLink = (a: ArSet) => `/ar#${new URLSearchParams(Object.entries(a).map(([k, v]) => [k, typeof v === "number" ? String(Math.round(v)) : v])).toString()}`;
