// A marking guide says what earns marks, one part on each line: "Neat stitching = 5".
export type GuidePart = { label: string; points: number };
export const GUIDE_PARTS = 12;

export function readGuide(text: string): { guide: GuidePart[] } | { error: string } {
  const guide: GuidePart[] = [];
  for (const line of text.split("\n").map((l) => l.trim()).filter(Boolean)) {
    const m = /^(.+?)\s*(?:[=:\u2013\u2014-]|\s)\s*(\d{1,3})\s*(?:marks?|points?|pts?)?\.?$/i.exec(line);
    const label = m?.[1].replace(/[\s=:\u2013\u2014-]+$/, "").trim();
    if (!m || !label) return { error: `Write the marks at the end of each line, like "Neat stitching = 5". Check: "${line.slice(0, 60)}"` };
    const points = Number(m[2]);
    if (points < 1) return { error: `Each part is worth at least 1 mark. Check: "${label.slice(0, 60)}"` };
    if (label.length > 160) return { error: "Keep each part of the guide under 160 characters." };
    guide.push({ label, points });
  }
  if (guide.length > GUIDE_PARTS) return { error: `A marking guide can have up to ${GUIDE_PARTS} parts.` };
  if (total(guide) > 1000) return { error: "That is too many marks." };
  return { guide };
}
export const total = (guide: GuidePart[]) => guide.reduce((n, g) => n + g.points, 0);
export const guideText = (guide: GuidePart[]) => guide.map((g) => `${g.label} = ${g.points}`).join("\n");

// What the database holds, or null when there is no guide.
export function asGuide(json: unknown): GuidePart[] | null {
  if (!Array.isArray(json) || !json.length) return null;
  return json.every((g) => typeof g?.label === "string" && typeof g?.points === "number") ? (json as GuidePart[]) : null;
}

// The marks given for each part, checked against the guide.
export function readParts(guide: GuidePart[], values: (string | undefined)[]): { parts: number[]; score: number } | { error: string } {
  const parts: number[] = [];
  for (const [i, g] of guide.entries()) {
    const n = Number((values[i] ?? "").replace(",", "."));
    if (!values[i]?.trim() || !Number.isFinite(n)) return { error: `Enter the marks for "${g.label}".` };
    if (n < 0 || n > g.points) return { error: `Marks for "${g.label}" go from 0 to ${g.points}.` };
    parts.push(n);
  }
  return { parts, score: Math.round(parts.reduce((a, b) => a + b, 0) * 100) / 100 };
}
