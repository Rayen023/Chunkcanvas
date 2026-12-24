import { firstSource } from "../files";
import { errorFrom, postJson } from "../http";
import type { PineconeSettings, VectorRecord } from "../types";

const CONTROL_URL = "https://api.pinecone.io";
const MAX_VECTORS = 100;
// Pinecone takes up to 2 MB per upsert. The margin covers multi-byte characters.
const MAX_CHARACTERS = 1_500_000;
const READY_TIMEOUT_MS = 90_000;

export interface PineconeIndex {
  name: string;
  dimension?: number;
  metric: string;
  host: string;
  status?: { ready?: boolean };
}

const headersFor = (apiKey: string) => ({
  "Api-Key": apiKey,
  "Content-Type": "application/json",
});

/** Record IDs can only hold ASCII, up to 512 characters. */
function recordId(prefix: string, chunkIndex: number): string {
  const ascii = prefix.replace(/[^\x20-\x7e]/gu, encodeURIComponent);
  return `${ascii.slice(-480)}_chunk_${chunkIndex}`;
}

async function findIndex(apiKey: string, name: string): Promise<PineconeIndex | null> {
  const res = await fetch(`${CONTROL_URL}/indexes/${name}`, { headers: headersFor(apiKey) });
  if (res.status === 404) return null;
  if (!res.ok) throw await errorFrom(res, "Pinecone");
  return (await res.json()) as PineconeIndex;
}

async function get<T>(url: string, apiKey: string): Promise<T> {
  const res = await fetch(url, { headers: headersFor(apiKey) });
  if (!res.ok) throw await errorFrom(res, "Pinecone");
  return (await res.json()) as T;
}

export async function listIndexes(apiKey: string): Promise<PineconeIndex[]> {
  const json = await get<{ indexes?: PineconeIndex[] }>(`${CONTROL_URL}/indexes`, apiKey);
  return json.indexes ?? [];
}

export async function listNamespaces(
  apiKey: string,
  index: PineconeIndex,
): Promise<string[]> {
  const json = await postJson<{ namespaces?: Record<string, unknown> }>(
    `https://${index.host}/describe_index_stats`,
    {},
    { label: "Pinecone", headers: headersFor(apiKey) },
  );
  return Object.keys(json.namespaces ?? {});
}

/** Creates a serverless index if needed, and waits until it accepts vectors. */
export async function createIndex(
  apiKey: string,
  name: string,
  dimension: number,
  settings: PineconeSettings,
): Promise<PineconeIndex> {
  const [cloud, region] = settings.region.split("/");
  if (!(await findIndex(apiKey, name))) {
    await postJson(
      `${CONTROL_URL}/indexes`,
      { name, dimension, metric: settings.metric, spec: { serverless: { cloud, region } } },
      { label: "Pinecone", headers: headersFor(apiKey) },
    );
  }

  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const index = await findIndex(apiKey, name);
    if (index?.status?.ready) return index;
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  throw new Error("Pinecone is still preparing the index. Try again in a minute.");
}

export async function uploadToPinecone(
  apiKey: string,
  index: PineconeIndex,
  settings: PineconeSettings,
  records: VectorRecord[],
  onProgress: (done: number) => void,
): Promise<void> {
  let batch: object[] = [];
  let size = 0;
  let done = 0;

  const send = async () => {
    await postJson(
      `https://${index.host}/vectors/upsert`,
      { vectors: batch, namespace: settings.namespace },
      { label: "Pinecone", headers: headersFor(apiKey) },
    );
    done += batch.length;
    onProgress(done);
    batch = [];
    size = 0;
  };

  for (const { text, vector, filename, chunkIndex } of records) {
    // The filename stays in the ID so files under one prefix do not overwrite each other.
    const prefix = [settings.idPrefix, firstSource(filename)].filter(Boolean).join("_");
    const item = {
      id: recordId(prefix, chunkIndex),
      values: vector,
      metadata: {
        [settings.filenameField || "filename"]: filename,
        [settings.textField || "text"]: text,
      },
    };
    const length = JSON.stringify(item).length;
    if (batch.length > 0 && (batch.length >= MAX_VECTORS || size + length > MAX_CHARACTERS)) {
      await send();
    }
    batch.push(item);
    size += length;
  }
  if (batch.length > 0) await send();
}
