import { getEncoding } from "js-tiktoken";

let encoder: ReturnType<typeof getEncoding> | null = null;
const MAX_CACHE_ENTRIES = 2000;
const tokenCountCache = new Map<string, number>();

function getEncoder() {
  if (!encoder) {
    encoder = getEncoding("o200k_base");
  }
  return encoder;
}

export function countTokens(text: string | null | undefined): number {
  if (!text) return 0;

  const cached = tokenCountCache.get(text);
  if (cached !== undefined) {
    return cached;
  }

  try {
    const count = getEncoder().encode(text).length;
    if (tokenCountCache.size >= MAX_CACHE_ENTRIES) {
      tokenCountCache.clear();
    }
    tokenCountCache.set(text, count);
    return count;
  } catch (e) {
    console.error("Tokenization error:", e);
    return Math.ceil(text.length / 4);
  }
}
