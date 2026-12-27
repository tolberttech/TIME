// How a lecturer formats a lesson, using a few marks that are easy to type on a phone:
//
//   # Heading            a heading           (## for a smaller one)
//   - item               a bullet list
//   1. item              a numbered list
//   **important**        bold
//
// Everything else is a paragraph; a blank line starts a new one. The result is a list of
// blocks that the page turns into elements, so nothing a lecturer types is ever treated as HTML.
export type Inline = { text: string; bold: boolean };
export type Block =
  | { type: "heading"; level: 2 | 3; content: Inline[] }
  | { type: "paragraph"; content: Inline[] }
  | { type: "list"; ordered: boolean; items: Inline[][] };

export function parseInline(text: string): Inline[] {
  const parts: Inline[] = [];
  let rest = text;
  for (;;) {
    const m = /\*\*(\S(?:.*?\S)?)\*\*/.exec(rest);
    if (!m) break;
    if (m.index > 0) parts.push({ text: rest.slice(0, m.index), bold: false });
    parts.push({ text: m[1], bold: true });
    rest = rest.slice(m.index + m[0].length);
  }
  if (rest) parts.push({ text: rest, bold: false });
  return parts;
}

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBERED = /^\s*\d{1,3}[.)]\s+(.*)$/;
const HEADING = /^\s*(#{1,3})\s+(.*)$/;

export function parseLesson(text: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  const endParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", content: parseInline(paragraph.join("\n")) });
    paragraph = [];
  };
  for (const raw of text.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) { endParagraph(); continue; }
    const heading = HEADING.exec(line);
    if (heading) {
      endParagraph();
      // "#" is the lesson's main heading (h2 on the page, under the title); "##" and "###" are smaller.
      blocks.push({ type: "heading", level: heading[1].length === 1 ? 2 : 3, content: parseInline(heading[2].trim()) });
      continue;
    }
    const bullet = BULLET.exec(line), numbered = NUMBERED.exec(line);
    if (bullet || numbered) {
      endParagraph();
      const ordered = !bullet;
      const item = parseInline((bullet ?? numbered)![1].trim());
      const last = blocks[blocks.length - 1];
      if (last?.type === "list" && last.ordered === ordered) last.items.push(item);
      else blocks.push({ type: "list", ordered, items: [item] });
      continue;
    }
    paragraph.push(line.trim());
  }
  endParagraph();
  return blocks;
}

// The buttons above the lesson box: each puts the marks in for the lecturer, on the lines or words chosen.
export type Mark = "heading" | "subheading" | "bold" | "bullets" | "steps";
export type Change = { from: number; to: number; insert: string; selectFrom: number; selectTo: number };

const LINE_MARK = /^\s*(?:#{1,3}\s+|[-*•]\s+|\d{1,3}[.)]\s+)/;

export function applyMark(text: string, start: number, end: number, mark: Mark): Change {
  if (mark === "bold") {
    const chosen = text.slice(start, end);
    if (!chosen.trim()) return { from: start, to: end, insert: "**important words**", selectFrom: start + 2, selectTo: start + 17 };
    // Bold cannot run over the end of a line, so each line gets its own marks, after its bullet or number.
    const lines = chosen.split("\n").map((l) => {
      const lead = (LINE_MARK.exec(l)?.[0] ?? /^\s*/.exec(l)![0]), words = l.slice(lead.length).trimEnd(), tail = l.slice(lead.length + words.length);
      if (!words) return l;
      return /^\*\*.+\*\*$/.test(words) ? `${lead}${words.slice(2, -2)}${tail}` : `${lead}**${words.replace(/\*\*/g, "")}**${tail}`;
    });
    const insert = lines.join("\n");
    return { from: start, to: end, insert, selectFrom: start, selectTo: start + insert.length };
  }
  // The other marks belong to whole lines.
  const from = text.lastIndexOf("\n", start - 1) + 1;
  const next = text.indexOf("\n", end > start && text[end - 1] === "\n" ? end - 1 : end);
  const to = next < 0 ? text.length : next;
  const lines = text.slice(from, to).split("\n");
  const has = { heading: /^#\s+/, subheading: /^##\s+/, bullets: /^[-*•]\s+/, steps: /^\d{1,3}[.)]\s+/ }[mark];
  const written = lines.filter((l) => l.trim());
  // Pressed again, it takes the marks away.
  const off = written.length > 0 && written.every((l) => has.test(l.trimStart()));
  let n = 0;
  const insert = lines.map((l) => {
    if (!l.trim() && lines.length > 1) return l;
    const words = l.replace(LINE_MARK, "");
    if (off) return words;
    return `${mark === "heading" ? "# " : mark === "subheading" ? "## " : mark === "bullets" ? "- " : `${++n}. `}${words}`;
  }).join("\n");
  return { from, to, insert, selectFrom: written.length > 1 ? from : from + insert.length, selectTo: from + insert.length };
}
