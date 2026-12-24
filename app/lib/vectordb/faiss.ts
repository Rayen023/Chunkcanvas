import { errorFrom } from "../http";
import type { FaissSettings, VectorRecord } from "../types";

const BATCH = 500;

export interface FaissIndex {
  name: string;
  db_path: string;
}

export interface FaissInfo {
  db_path: string;
  total: number;
  dimension: number;
}

export interface FaissContent extends FaissInfo {
  items: { id: number; text: string; metadata: { filename?: string } }[];
}

async function request<T>(url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: body ? "POST" : "GET",
      headers: body ? { "Content-Type": "application/json" } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("Could not reach the FAISS server. Check its address in Settings.");
  }
  if (!res.ok) throw await errorFrom(res, "FAISS");
  return (await res.json()) as T;
}

export async function listFaissIndexes(
  server: string,
  directory: string,
): Promise<FaissIndex[]> {
  const query = new URLSearchParams({ base_dir: directory });
  const res = await fetch(`${server}/faiss/indexes/list?${query}`).catch(() => null);
  if (!res) throw new Error("Could not reach the FAISS server");
  // The folder does not exist until the first index is created in it.
  if (res.status === 404) return [];
  if (!res.ok) throw await errorFrom(res, "FAISS");
  return ((await res.json()) as { indexes: FaissIndex[] }).indexes;
}

export function readFaissInfo(server: string, path: string): Promise<FaissInfo> {
  return request(`${server}/faiss/indexes/info?${new URLSearchParams({ db_path: path })}`);
}

export function readFaissContent(
  server: string,
  path: string,
  offset: number,
  limit: number,
): Promise<FaissContent> {
  const query = new URLSearchParams({
    db_path: path,
    offset: String(offset),
    limit: String(limit),
  });
  return request(`${server}/faiss/indexes/content?${query}`);
}

export function createFaissIndex(
  server: string,
  name: string,
  dimension: number,
  { directory, metric }: FaissSettings,
): Promise<FaissInfo> {
  return request(`${server}/faiss/indexes/create`, {
    base_dir: directory,
    db_name: name,
    dimension,
    metric,
  });
}

/** FAISS needs numeric IDs, so each chunk gets one from its file, position, and text. */
function numericId(input: string): number {
  let hash = 2166136261;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % 2147483647;
}

export async function uploadToFaiss(
  server: string,
  path: string,
  records: VectorRecord[],
  onProgress: (done: number) => void,
): Promise<void> {
  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    await request(`${server}/faiss/indexes/upsert`, {
      db_path: path,
      items: batch.map(({ text, vector, filename, chunkIndex }) => ({
        id: numericId(`${filename}::${chunkIndex}::${text}`),
        text,
        vector,
        metadata: { filename, chunk_index: chunkIndex },
      })),
    });
    onProgress(i + batch.length);
  }
}
