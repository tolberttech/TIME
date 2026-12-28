// Cuts a text into pieces short enough to be spoken: some phones stop in the middle of a long one.
const MOST = 220;

export function sayable(text: string): string[] {
  const pieces: string[] = [];
  for (const sentence of text.replace(/\s+/g, " ").trim().split(/(?<=[.!?:;])\s+/)) {
    let line = "";
    for (const word of sentence.split(" ")) {
      if (line && line.length + word.length + 1 > MOST) { pieces.push(line); line = ""; }
      line = line ? `${line} ${word}` : word;
    }
    if (line) pieces.push(line);
  }
  return pieces;
}
