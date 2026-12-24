import type { MongodbIndex, MongodbSettings, VectorRecord } from "../types";

const BATCH = 200;

async function post<T>(route: string, body: unknown): Promise<T> {
  const res = await fetch(`/api/mongodb/${route}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) throw new Error(json?.message ?? `MongoDB error ${res.status}`);
  return json as T;
}

export interface MongodbContents {
  databases: string[];
  collections: string[];
  indexes: MongodbIndex[];
}

export function readMongodb(
  uri: string,
  { database, collection }: MongodbSettings,
): Promise<MongodbContents> {
  return post("check", { uri, database, collection });
}

export async function createSearchIndex(
  uri: string,
  settings: MongodbSettings,
  dimensions: number,
): Promise<void> {
  await post("create-index", { uri, dimensions, ...settings });
}

export async function uploadToMongodb(
  uri: string,
  settings: MongodbSettings,
  records: VectorRecord[],
  onProgress: (done: number) => void,
): Promise<void> {
  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    await post("upsert", {
      uri,
      ...settings,
      documents: batch.map(({ text }) => text),
      embeddings: batch.map(({ vector }) => vector),
      metadatas: batch.map(({ filename, chunkIndex }) => ({
        filename,
        chunk_index: chunkIndex,
      })),
    });
    onProgress(i + batch.length);
  }
}
