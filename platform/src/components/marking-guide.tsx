import type { GuidePart } from "@/lib/marking-guide";

// The marking guide as a student reads it: before handing in, and with their marks afterwards.
export function GuideTable({ guide, parts }: { guide: GuidePart[]; parts?: number[] }) {
  return (
    <ul className="guide-list">
      {guide.map((g, i) => <li key={i}><span>{g.label}</span><strong className="nowrap">{parts ? `${parts[i]} of ${g.points}` : `${g.points} ${g.points === 1 ? "mark" : "marks"}`}</strong></li>)}
    </ul>
  );
}
