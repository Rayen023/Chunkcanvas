import { LOCAL_CHROMA } from "../constants";
import { firstSource } from "../files";
import type { ChromaSettings, VectorRecord } from "../types";

const BATCH = 100;

export type ChromaConnection =
  | { mode: "local"; server: string }
  | { mode: "cloud"; apiKey: string };

interface Named {
  id: string;
  name: string;
}

/** Sends a request through this app's server, because Chroma blocks browser requests. */
export async function chromaRequest<T>(
  connection: ChromaConnection,
  path: string,
  body?: unknown,
): Promise<T> {
  const res = await fetch("/api/chroma/proxy", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...connection, path, body }),
    signal: AbortSignal.timeout(60_000),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    throw new Error(json?.message ?? `Chroma error ${res.status}`);
  }
  return json.data as T;
}

function databasePath(
  connection: ChromaConnection,
  settings: ChromaSettings,
): string {
  const { tenant, database } = connection.mode === "cloud" ? settings : LOCAL_CHROMA;
  return `/api/v2/tenants/${encodeURIComponent(tenant)}/databases/${encodeURIComponent(database)}`;
}

export async function listDatabases(
  connection: ChromaConnection,
  settings: ChromaSettings,
): Promise<string[]> {
  const path = databasePath(connection, settings).split("/").slice(0, -1).join("/");
  const databases = await chromaRequest<Named[]>(connection, path);
  return databases.map(({ name }) => name);
}

export async function listCollections(
  connection: ChromaConnection,
  settings: ChromaSettings,
): Promise<string[]> {
  const path = `${databasePath(connection, settings)}/collections`;
  const collections = await chromaRequest<Named[]>(connection, path);
  return collections.map(({ name }) => name);
}

/** Uploads into a collection, which is created if it does not exist. */
export async function uploadToChroma(
  connection: ChromaConnection,
  settings: ChromaSettings,
  records: VectorRecord[],
  onProgress: (done: number) => void,
): Promise<void> {
  const path = `${databasePath(connection, settings)}/collections`;
  const collection = await chromaRequest<Named>(connection, path, {
    name: settings.collection,
    get_or_create: true,
  });

  for (let i = 0; i < records.length; i += BATCH) {
    const batch = records.slice(i, i + BATCH);
    await chromaRequest(connection, `${path}/${collection.id}/upsert`, {
      ids: batch.map(({ filename, chunkIndex }) => `${firstSource(filename)}_chunk_${chunkIndex}`),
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
