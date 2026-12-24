import type { ParserId } from "./types";

type Bag = Record<string, unknown>;

const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

/** Drops missing values so they do not overwrite defaults. */
const defined = (bag: Bag): Bag =>
  Object.fromEntries(Object.entries(bag).filter(([, value]) => value !== undefined));

function parserFrom(pipeline: unknown): ParserId | undefined {
  const name = text(pipeline);
  if (!name) return undefined;
  if (name.startsWith("OpenRouter")) return "openrouter";
  if (name.startsWith("Ollama")) return "ollama";
  if (name.startsWith("vLLM")) return "vllm";
  if (name.startsWith("Docling")) return "docling";
  return "builtin";
}

/**
 * Carries over choices saved by version 1. Chunk sizes are not carried over
 * because they were in characters and are now in tokens.
 */
export function migrateV1(saved: unknown): Bag {
  const old = (saved ?? {}) as Bag;
  const pipelines = (old.lastPipelineByExt ?? {}) as Bag;
  const configs = (old.lastConfigByExt ?? {}) as Record<string, Bag>;

  const kinds = { pdf: "pdf", image: "png", audio: "mp3", video: "mp4" };
  const parserByKind: Bag = {};
  const parsingModels: Bag = {};
  for (const [kind, ext] of Object.entries(kinds)) {
    parserByKind[kind] = parserFrom(pipelines[ext]);
    parsingModels[`openrouter:${kind}`] = text(configs[ext]?.openrouterModel);
    parsingModels[`ollama:${kind}`] = text(configs[ext]?.ollamaModel);
    parsingModels[`vllm:${kind}`] = text(configs[ext]?.vllmModel);
  }

  const provider = text(old.embeddingProvider);
  // Voyage and Cohere ignored this setting, so for them it was never in effect.
  const usedDimensions = provider !== "voyage" && provider !== "cohere";
  const dimensions = Number(old.embeddingDimensions);
  const mapping = (old.mongodbFieldMapping ?? {}) as Bag;
  const fields = (old.pineconeFieldMapping ?? {}) as Bag;

  return defined({
    parserByKind: defined(parserByKind),
    parsingModels: defined(parsingModels),
    servers: defined({
      ollama: text(old.ollamaEndpoint),
      vllm: text(old.vllmEndpoint),
      vllmEmbeddings: text(old.vllmEmbeddingEndpoint),
      chroma: text(old.chromaLocalUrl),
      faiss: text(old.faissApiBase),
    }),
    embedding: defined({
      provider,
      models: defined({
        openrouter: text(old.openrouterEmbeddingModel),
        voyage: text(old.voyageModel),
        cohere: text(old.cohereModel),
        ollama: text(old.ollamaEmbeddingModel),
        vllm: text(old.vllmEmbeddingModel),
      }),
      dimensions: usedDimensions && dimensions > 0 ? dimensions : undefined,
    }),
    database: text(old.selectedVectorDb),
    pinecone: defined({
      region: text(old.pineconeEnvKey)?.replace("-", "/"),
      index: text(old.pineconeIndexName),
      namespace: text(old.pineconeNamespace),
      idPrefix: text(fields.idPrefix),
      textField: text(fields.textField),
      filenameField: text(fields.filenameField),
    }),
    chroma: defined({
      mode: text(old.chromaMode),
      database: text(old.chromaDatabase),
      collection: text(old.chromaCollectionName),
    }),
    mongodb: defined({
      database: text(mapping.database),
      collection: text(mapping.collection),
      indexName: text(mapping.indexName),
      vectorField: text(mapping.vectorField),
      textField: text(mapping.textField),
      metadataField: text(mapping.metadataField),
      similarity: text(mapping.similarity),
    }),
    faiss: defined({
      directory: text(old.faissIndexesDir),
      path: text(old.faissDbPath),
      metric: text(old.faissMetric),
    }),
  });
}

/** Version 2 had fixed separators. They are now a list, which starts from the defaults. */
export function migrateV2(saved: unknown): Bag {
  const old = (saved ?? {}) as Bag;
  const { size, overlap } = (old.chunking ?? {}) as Bag;
  return { ...old, chunking: defined({ size, overlap }) };
}

/** Names that versions before 4 filled in, whether or not they existed. */
const DEFAULT_NAMES: Record<string, Record<string, string>> = {
  mongodb: { database: "chunkcanvas", collection: "chunks", indexName: "vector_index" },
  chroma: { database: "default_database" },
};

/** Clears those names, so they are chosen from the user's own list instead. */
export function withoutDefaultNames(saved: unknown): Bag {
  const old = (saved ?? {}) as Bag;
  const cleared = Object.entries(DEFAULT_NAMES).map(([group, names]) => [
    group,
    Object.fromEntries(
      Object.entries((old[group] ?? {}) as Bag).filter(
        ([name, value]) => value !== names[name],
      ),
    ),
  ]);
  return { ...old, ...Object.fromEntries(cleared) };
}
