import { getEncoding } from "js-tiktoken";

let encoder: ReturnType<typeof getEncoding> | null = null;

const MAX_CACHE_ENTRIES = 5000;
const cache = new Map<string, number>();

// Encoding time grows quickly on long unbroken text, so long input is counted in slices.
const SLICE_LENGTH = 4000;

export function countTokens(text: string): number {
  if (!text) return 0;
  const cached = cache.get(text);
  if (cached !== undefined) return cached;

  encoder ??= getEncoding("o200k_base");
  let count = 0;
  for (let i = 0; i < text.length; i += SLICE_LENGTH) {
    // The empty lists treat text such as "<|endoftext|>" as ordinary text.
    count += encoder.encode(text.slice(i, i + SLICE_LENGTH), [], []).length;
  }

  if (cache.size >= MAX_CACHE_ENTRIES) cache.clear();
  cache.set(text, count);
  return count;
}
