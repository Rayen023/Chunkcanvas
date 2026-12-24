import { useMemo } from "react";
import { splitMerged, splitRows, splitText } from "./chunking";
import { embedTexts } from "./embeddings";
import { isMediaKind, kindOf, PARSERS_BY_KIND, SOURCE_SEPARATOR } from "./files";
import { isAbort, messageOf, runPool } from "./http";
import { missingSetup, parseFile } from "./parsers";
import { insertParts } from "./pdf";
import {
  apiKeyOf,
  clearSession,
  embeddingServer,
  endpointOf,
  providerLabel,
  useAppStore,
  vectorSetOf,
  type AppState,
} from "./store";
import type {
  Chunk,
  ChunkingParams,
  CustomId,
  CustomService,
  DocFile,
  FileStatus,
  ParserId,
  VectorRecord,
} from "./types";

const jobs = new Map<string, { controller: AbortController; before: FileStatus }>();
let embedController: AbortController | null = null;
let nextId = 0;

const newId = (prefix: string) => `${prefix}${++nextId}`;
const get = useAppStore.getState;
const set = useAppStore.setState;

const fileById = (id: string) => get().files.find((file) => file.id === id);

function patchFile(id: string, change: Partial<DocFile>): void {
  set((s) => ({
    files: s.files.map((file) => (file.id === id ? { ...file, ...change } : file)),
  }));
}

// Files

/** A file, and where it is in the folder it came from. */
export interface Upload {
  file: File;
  path: string;
}

/** Adds files, which stay unread until `parseFiles`. Returns what was skipped. */
export function addFiles(incoming: Upload[]): {
  duplicates: string[];
  unsupported: string[];
} {
  const names = new Set(get().files.map(({ file }) => file.name));
  const paths = new Set(get().files.map(({ path }) => path));
  const duplicates: string[] = [];
  const unsupported: string[] = [];
  const added: DocFile[] = [];

  for (const { file, path } of incoming) {
    if (file.name.startsWith(".")) continue;
    const kind = kindOf(file.name);
    if (!kind) {
      unsupported.push(file.name);
      continue;
    }
    const isTaken = names.has(file.name);
    if (paths.has(path) || (isTaken && path === file.name)) {
      duplicates.push(path);
      continue;
    }
    // Folders often repeat names such as index.html, so the path tells them apart.
    const name = isTaken ? path : file.name;
    names.add(name);
    paths.add(path);
    const chosen = isMediaKind(kind) ? get().parserByKind[kind] : undefined;
    added.push({
      id: newId("f"),
      file: isTaken ? new File([file], name, { type: file.type }) : file,
      path,
      kind,
      parser: chosen ?? PARSERS_BY_KIND[kind][0],
      status: "waiting",
      progress: 0,
      error: null,
      content: "",
      parts: [],
      emptyPages: [],
      pageCount: 0,
      sheets: [],
      sheet: "",
      headers: [],
      columns: null,
      isChunked: false,
      chunksChanged: false,
    });
  }

  set((s) => ({ files: [...s.files, ...added] }));
  return { duplicates, unsupported };
}

export function removeFile(id: string): void {
  cancelParsing(id);
  const wasChunked = fileById(id)?.isChunked;
  set((s) => ({ files: s.files.filter((file) => file.id !== id) }));
  if (wasChunked) dropChunks([id]);
}

export function startOver(): void {
  for (const id of [...jobs.keys()]) cancelParsing(id);
  embedController?.abort();
  clearSession();
}

/** Changes how files are read. Parsed text from the old parser is dropped. */
export function setParser(ids: string[], parser: ParserId): void {
  const changed = ids.filter((id) => fileById(id)?.parser !== parser);
  const chunked = changed.filter((id) => fileById(id)?.isChunked);
  for (const id of changed) {
    cancelParsing(id);
    patchFile(id, {
      parser,
      status: "waiting",
      error: null,
      content: "",
      parts: [],
      emptyPages: [],
      isChunked: false,
      chunksChanged: false,
    });
  }
  if (chunked.length > 0) dropChunks(chunked);
}

// Services the user added

export function addCustomService(): CustomId {
  const id: CustomId = `custom:${Date.now().toString(36)}`;
  set((s) => ({
    customServices: [...s.customServices, { id, name: "", url: "", key: "" }],
  }));
  return id;
}

export function updateCustomService(
  id: CustomId,
  change: Partial<Omit<CustomService, "id">>,
): void {
  set((s) => ({
    customServices: s.customServices.map((service) =>
      service.id === id ? { ...service, ...change } : service,
    ),
  }));
}

/** Files it reads go back to the usual reader, without their parsed text. */
export function removeCustomService(id: CustomId): void {
  for (const file of get().files.filter(({ parser }) => parser === id)) {
    setParser([file.id], PARSERS_BY_KIND[file.kind][0]);
  }
  set((s) => ({
    customServices: s.customServices.filter((service) => service.id !== id),
    parserByKind: Object.fromEntries(
      Object.entries(s.parserByKind).filter(([, parser]) => parser !== id),
    ),
    embedding:
      s.embedding.provider === id
        ? { ...s.embedding, provider: "openrouter", dimensions: null }
        : s.embedding,
  }));
}

export function closeSettings(): void {
  set((s) => ({
    settingsOpen: false,
    settingsField: null,
    // Leaves out the ones that were added and never filled in.
    customServices: s.customServices.every(({ name, url, key }) => name || url || key)
      ? s.customServices
      : s.customServices.filter(({ name, url, key }) => name || url || key),
  }));
}

export function setTable(
  id: string,
  change: Pick<Partial<DocFile>, "sheet" | "columns">,
) {
  patchFile(id, change);
  void parseFiles([id]);
}

export function setContent(id: string, content: string): void {
  patchFile(id, { content });
  scheduleChunking([id]);
}

// Parsing

export function parseFiles(ids: string[]): Promise<void> {
  // A file whose parser changes while it waits must not go to the new service unasked.
  const parsers = new Map(ids.map((id) => [id, fileById(id)?.parser]));
  return runPool(ids, 2, async (id) => {
    if (fileById(id)?.parser === parsers.get(id)) await parseOne(id, false);
  });
}

export function retryFailedPages(id: string): Promise<void> {
  return parseOne(id, true);
}

async function parseOne(id: string, onlyFailed: boolean): Promise<void> {
  cancelParsing(id);
  const file = fileById(id);
  if (!file || missingSetup(file, get())) return;

  const job = new AbortController();
  jobs.set(id, { controller: job, before: file.status });
  const previous = onlyFailed ? file.parts : [];
  patchFile(id, { status: "parsing", progress: 0, error: null });

  try {
    const parsed = await parseFile(file, get(), {
      previous,
      signal: job.signal,
      onUpdate: (parts) => {
        if (job.signal.aborted) return;
        const settled = parts.filter((part) => part.error || part.text).length;
        patchFile(id, { progress: settled / parts.length });
      },
    });
    if (job.signal.aborted) return;
    jobs.delete(id);

    let hasNewText = true;
    if (onlyFailed) {
      // The text may have been edited since, so add the new pages to it.
      const failed = new Set(
        previous.filter((part) => part.error).map(({ from }) => from),
      );
      const parts = parsed.parts ?? [];
      const recovered = parts.filter((part) => failed.has(part.from) && !part.error);
      parsed.content = insertParts(fileById(id)?.content ?? "", parts, recovered);
      hasNewText = recovered.length > 0;
    }
    patchFile(id, { emptyPages: [], parts: [], ...parsed, status: "done", progress: 1 });
    if (fileById(id)?.isChunked && hasNewText) chunkFiles([id]);
  } catch (err) {
    if (job.signal.aborted || isAbort(err)) return;
    stopJob(id, messageOf(err));
  }
}

/** Ends a job early. Text from an earlier read is kept. */
function stopJob(id: string, error: string | null): void {
  const job = jobs.get(id);
  if (!job) return;
  job.controller.abort();
  jobs.delete(id);
  const status = error && job.before !== "done" ? "error" : job.before;
  patchFile(id, { status, error });
}

export function cancelParsing(id: string): void {
  stopJob(id, null);
}

// Chunking

let chunkTimer: ReturnType<typeof setTimeout> | undefined;
const waitingToChunk = new Set<string>();

function scheduleChunking(ids: string[]): void {
  for (const id of ids) {
    if (fileById(id)?.isChunked) waitingToChunk.add(id);
  }
  clearTimeout(chunkTimer);
  chunkTimer = setTimeout(() => {
    chunkFiles([...waitingToChunk]);
  }, 400);
}

/** Files with text that has not been split yet. */
export function filesToChunk(files: DocFile[]): DocFile[] {
  return files.filter(
    (file) => file.status === "done" && !file.isChunked && file.content.trim() !== "",
  );
}

export function createChunks(): void {
  const ids = filesToChunk(get().files).map(({ id }) => id);
  for (const id of ids) patchFile(id, { isChunked: true });
  chunkFiles(ids);
}

/** Splits these files again, or all of them when they are merged. */
function chunkFiles(ids: string[]): void {
  const { files, chunks, chunking } = get();
  const targets = new Set(chunking.merge ? files.map(({ id }) => id) : ids);
  for (const id of targets) waitingToChunk.delete(id);

  const splitOne = (file: DocFile) => {
    const split = file.kind === "spreadsheet" ? splitRows : splitText;
    return split(file.content, chunking).map((text) => ({ text, fileIds: [file.id] }));
  };
  const create = (parts: Pick<Chunk, "text" | "fileIds">[]): Chunk[] =>
    parts.map((part) => ({ id: newId("c"), ...part, edited: false }));

  const chunked = files.filter((file) => file.isChunked);
  set({
    files: files.map((file) =>
      targets.has(file.id) ? { ...file, chunksChanged: false } : file,
    ),
    chunks: chunking.merge
      ? create(splitMerged(chunked, chunking))
      : chunked.flatMap((file) =>
          targets.has(file.id)
            ? create(splitOne(file))
            : chunks.filter((chunk) => chunk.fileIds[0] === file.id),
        ),
  });
}

/** Removes the chunks of files that are gone or have no text anymore. */
function dropChunks(ids: string[]): void {
  if (get().chunking.merge) chunkFiles([]);
  else
    set((s) => ({ chunks: s.chunks.filter(({ fileIds }) => !ids.includes(fileIds[0])) }));
}

/** Whether splitting these files again would drop changes the user made by hand. */
export function hasManualChanges(files: DocFile[]): boolean {
  const { files: all, chunking } = get();
  const splitsAll = chunking.merge && files.some((file) => file.isChunked);
  return (splitsAll ? all : files).some((file) => file.chunksChanged);
}

export function setChunking(change: Partial<ChunkingParams>): void {
  const { chunking, files } = get();
  const next = { ...chunking, ...change };
  set({ chunking: next });
  const ids = files.map((file) => file.id);
  // Merged and separate chunks must never mix, so this change does not wait.
  if (next.merge !== chunking.merge) chunkFiles(ids);
  else scheduleChunking(ids);
}

/** Remembers that a file has manual changes, which splitting it again would drop. */
function markChanged(files: DocFile[], chunk: Chunk | undefined): DocFile[] {
  return files.map((file) =>
    chunk?.fileIds.includes(file.id) ? { ...file, chunksChanged: true } : file,
  );
}

export function editChunk(id: string, text: string): void {
  set((s) => ({
    files: markChanged(
      s.files,
      s.chunks.find((chunk) => chunk.id === id),
    ),
    chunks: s.chunks.map((chunk) =>
      chunk.id === id ? { ...chunk, text, edited: true } : chunk,
    ),
  }));
}

export function deleteChunk(id: string): void {
  set((s) => ({
    files: markChanged(
      s.files,
      s.chunks.find((chunk) => chunk.id === id),
    ),
    chunks: s.chunks.filter((chunk) => chunk.id !== id),
  }));
}

// Embedding

const isNotBlank = ({ text }: { text: string }) => text.trim() !== "";

export function chunksWithoutVectors(state: AppState): Chunk[] {
  const vectors = state.vectors[vectorSetOf(state.embedding)];
  return state.chunks.filter((chunk) => isNotBlank(chunk) && !vectors?.has(chunk.text));
}

export async function embedChunks(): Promise<void> {
  const state = get();
  const { embedding } = state;
  const { provider } = embedding;
  const texts = [...new Set(chunksWithoutVectors(state).map(({ text }) => text))];
  if (texts.length === 0) return;

  embedController?.abort();
  const controller = new AbortController();
  embedController = controller;
  const vectorSet = vectorSetOf(embedding);
  const server = embeddingServer(provider);
  let done = 0;
  set({ embedJob: { running: true, done, total: texts.length, error: null } });

  let error: string | null = null;
  try {
    await embedTexts(
      texts,
      {
        provider,
        model: embedding.models[provider],
        dimensions: embedding.dimensions,
        label: providerLabel(state, provider),
        apiKey: apiKeyOf(state, provider),
        endpoint: endpointOf(state, provider, server),
        signal: controller.signal,
      },
      (batch, vectors) => {
        done += batch.length;
        set((s) => {
          const updated = new Map(s.vectors[vectorSet]);
          batch.forEach((text, i) => updated.set(text, vectors[i]));
          return {
            vectors: { ...s.vectors, [vectorSet]: updated },
            embedJob: { ...s.embedJob, done },
          };
        });
      },
    );
  } catch (err) {
    if (controller.signal.aborted) return;
    error = messageOf(err);
  }
  set((s) => ({ embedJob: { ...s.embedJob, running: false, error } }));
}

export function cancelEmbedding(): void {
  embedController?.abort();
  set((s) => ({ embedJob: { ...s.embedJob, running: false, error: null } }));
}

/** Chunks with their file name and their position in that file, or in the merged text. */
export function numberedChunks(state: Pick<AppState, "files" | "chunks" | "chunking">) {
  const names = new Map(state.files.map(({ id, file }) => [id, file.name]));
  const counts = new Map<string, number>();
  return state.chunks.filter(isNotBlank).map(({ text, fileIds }) => {
    const group = state.chunking.merge ? "" : fileIds[0];
    const chunkIndex = counts.get(group) ?? 0;
    counts.set(group, chunkIndex + 1);
    const filename = fileIds.map((id) => names.get(id)).join(SOURCE_SEPARATOR);
    return { text, filename, chunkIndex };
  });
}

/** Every chunk with its vector, or null while some chunks still need one. */
export function vectorRecords(
  state: Pick<AppState, "files" | "chunks" | "chunking" | "vectors" | "embedding">,
): VectorRecord[] | null {
  const vectors = state.vectors[vectorSetOf(state.embedding)];
  const records: VectorRecord[] = [];
  for (const chunk of numberedChunks(state)) {
    const vector = vectors?.get(chunk.text);
    if (!vector) return null;
    records.push({ ...chunk, vector });
  }
  return records.length > 0 ? records : null;
}

/** The chunks with their vectors, or null until every chunk has one. */
export function useVectorRecords(): VectorRecord[] | null {
  const files = useAppStore((s) => s.files);
  const chunks = useAppStore((s) => s.chunks);
  const chunking = useAppStore((s) => s.chunking);
  const vectors = useAppStore((s) => s.vectors);
  const embedding = useAppStore((s) => s.embedding);
  return useMemo(
    () => vectorRecords({ files, chunks, chunking, vectors, embedding }),
    [files, chunks, chunking, vectors, embedding],
  );
}
