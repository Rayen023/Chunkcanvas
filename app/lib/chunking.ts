import { countTokens } from "./tokenizer";
import type { ChunkingParams, SeparatorId } from "./types";

interface Piece {
  text: string;
  tokens: number;
}

/**
 * Break points from largest to smallest. Text is cut at the end of each match.
 * script-generator.ts writes the same patterns to Python, so keep them valid in both.
 */
const SEPARATOR_PATTERNS: Record<SeparatorId, string> = {
  heading1: "\\n(?=# )",
  heading2: "\\n(?=## )",
  heading3: "\\n(?=#{3,6} )",
  paragraph: "\\n{2,}",
  rule: "\\n(?=---)",
  line: "\\n",
  // This and WORDS end before the space, because a token normally includes the space in front.
  sentence: "[.!?][\"')\\]]?(?=\\s)|[。！？]",
};

/** Always tried last, so a long sentence is not cut inside a word. */
const WORDS = "\\S(?=\\s)";

export const HEADING_PATTERN = "^\\s*(#{1,6} .*|--- Pages? [\\d-]+ ---)\\s*$";

const HEADING = new RegExp(HEADING_PATTERN);

export function breakPatterns(params: ChunkingParams): string[] {
  const patterns = params.separators.map((separator) => {
    if (!separator.startsWith("text:"))
      return SEPARATOR_PATTERNS[separator as SeparatorId];
    const text = separator.slice(5).replaceAll("\\n", "\n").replaceAll("\\t", "\t");
    return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  });
  return [...patterns, WORDS];
}

function cut(text: string, pattern: string): string[] {
  const parts: string[] = [];
  let start = 0;
  for (const match of text.matchAll(new RegExp(pattern, "g"))) {
    const end = match.index + match[0].length;
    if (end > start && end < text.length) {
      parts.push(text.slice(start, end));
      start = end;
    }
  }
  parts.push(text.slice(start));
  return parts;
}

/** Splits text into pieces of at most `limit` tokens, using the largest break point that works. */
function atomize(text: string, patterns: string[], limit: number): Piece[] {
  const tokens = countTokens(text);
  if (tokens <= limit || text.length <= 1) return [{ text, tokens }];

  for (let i = 0; i < patterns.length; i++) {
    const parts = cut(text, patterns[i]);
    if (parts.length > 1) {
      const rest = patterns.slice(i + 1);
      return parts.flatMap((part) => atomize(part, rest, limit));
    }
  }

  let middle = Math.floor(text.length / 2);
  const code = text.charCodeAt(middle);
  const splitsSurrogatePair = code >= 0xdc00 && code <= 0xdfff;
  if (splitsSurrogatePair && middle > 1) middle--;
  return [
    ...atomize(text.slice(0, middle), [], limit),
    ...atomize(text.slice(middle), [], limit),
  ];
}

const isHeading = (text: string) =>
  text.trim() !== "" &&
  text
    .split("\n")
    .filter((line) => line.trim())
    .every((line) => HEADING.test(line));

const total = (pieces: Piece[]) => pieces.reduce((sum, piece) => sum + piece.tokens, 0);

const join = (pieces: Piece[]) => pieces.map((piece) => piece.text).join("");

/** The last few pieces of a chunk, up to `overlap` tokens. */
function tailOf(text: string, patterns: string[], overlap: number): Piece[] {
  if (overlap <= 0) return [];
  const tail: Piece[] = [];
  let tokens = 0;
  for (const piece of atomize(text, patterns, overlap).reverse()) {
    if (tokens + piece.tokens > overlap) break;
    tail.unshift(piece);
    tokens += piece.tokens;
  }
  return tail;
}

/**
 * Splits text into chunks of at most `size` tokens. A heading always stays with
 * the text below it, and overlap is skipped where a chunk starts at a heading.
 */
export function splitText(text: string, params: ChunkingParams): string[] {
  return splitSpans(text, params).map((span) => span.text);
}

interface Span {
  text: string;
  start: number;
}

/** Splits text, and keeps where each chunk starts in it. */
function splitSpans(text: string, params: ChunkingParams): Span[] {
  // Trimming the space before a word can turn one token into two or three.
  const size = params.size - 2;
  const overlap = Math.min(params.overlap, Math.floor(params.size / 2));
  const patterns = breakPatterns(params);

  const queue = atomize(text, patterns, size).reverse();
  const chunks: Span[] = [];
  let taken = 0; // characters that have left the queue
  const add = (chunk: string, end: number) => {
    const start = end - chunk.trimStart().length;
    if (chunk.trim()) chunks.push({ text: chunk.trim(), start });
  };
  let current: Piece[] = [];
  let added = 0; // pieces in `current` that are not overlap

  while (queue.length > 0) {
    const piece = queue.pop()!;
    if (total(current) + piece.tokens <= size) {
      current.push(piece);
      taken += piece.text.length;
      added++;
      continue;
    }

    const headings: Piece[] = [];
    while (added > 0 && isHeading(current[current.length - 1].text)) {
      headings.unshift(current.pop()!);
      added--;
    }

    if (added > 0) {
      const chunk = join(current);
      add(chunk, taken - join(headings).length);
      const startsSection =
        headings.length > 0 || isHeading(piece.text.trimStart().split("\n")[0]);
      current = startsSection ? headings : tailOf(chunk, patterns, overlap);
      added = headings.length;
      queue.push(piece);
      continue;
    }

    // Only headings or overlap are left, and the piece still does not fit.
    const room = size - total(headings);
    if (headings.length > 0 && room >= size / 4) {
      current = headings;
      added = headings.length;
      queue.push(...atomize(piece.text, patterns, room).reverse());
    } else {
      if (headings.length > 0) add(join(headings), taken);
      current = [];
      queue.push(piece);
    }
  }
  if (added > 0) add(join(current), taken);

  return chunks;
}

/** Splits all files as one text, and names the files that each chunk comes from. */
export function splitMerged(
  files: { id: string; content: string }[],
  params: ChunkingParams,
): { text: string; fileIds: string[] }[] {
  let text = "";
  const places: { id: string; start: number; end: number }[] = [];
  for (const { id, content } of files) {
    const part = content.trim();
    if (!part) continue;
    if (text) text += "\n\n";
    places.push({ id, start: text.length, end: text.length + part.length });
    text += part;
  }
  return splitSpans(text, params).map((span) => ({
    text: span.text,
    fileIds: places
      .filter(
        ({ start, end }) => start < span.start + span.text.length && end > span.start,
      )
      .map(({ id }) => id),
  }));
}

/** Spreadsheet text has one row per paragraph, and each row becomes its own chunk. */
export function splitRows(text: string, params: ChunkingParams): string[] {
  return text.split(/\n{2,}/).flatMap((row) => splitText(row, params));
}
