import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  DEFAULT_CHROMA_DATABASE,
  DEFAULT_CHROMA_TENANT,
  DEFAULT_CHUNKING,
  DEFAULT_CUSTOM_SERVICES,
  DEFAULT_EMBEDDING_MODELS,
  DEFAULT_KEYS,
  DEFAULT_PAGES_PER_REQUEST,
  DEFAULT_PARSING_MODELS,
  DEFAULT_PROMPTS,
  DEFAULT_SERVERS,
} from "./constants";
import { isSpeechModel, PROVIDER_LABELS, takesPrompt } from "./files";
import { migrateV1, migrateV2, withoutDefaultNames } from "./store-migration";
import type {
  ChromaSettings,
  Chunk,
  ChunkingParams,
  CustomService,
  DocFile,
  EmbeddingProvider,
  FaissSettings,
  KeyName,
  MediaKind,
  ModelParserId,
  MongodbSettings,
  ParserId,
  PdfEngine,
  PineconeSettings,
  ProviderGroupId,
  ServerName,
  VectorDb,
} from "./types";

export interface EmbeddingSettings {
  provider: EmbeddingProvider;
  models: Record<EmbeddingProvider, string>;
  /** Null uses the model's own size. */
  dimensions: number | null;
}

/** Choices that are remembered between visits. */
export interface Preferences {
  keys: Record<KeyName, string>;
  rememberKeys: boolean;
  servers: Record<ServerName, string>;
  customServices: CustomService[];

  /** Parser given to new files of each kind. */
  parserByKind: Partial<Record<MediaKind, ParserId>>;
  /** Model per parser and kind, keyed as "openrouter:pdf". */
  parsingModels: Record<string, string>;
  /** Prompts the user has changed. */
  prompts: Partial<Record<MediaKind, string>>;
  pdfEngine: PdfEngine;
  pagesPerRequest: number;

  chunking: ChunkingParams;
  embedding: EmbeddingSettings;

  database: VectorDb;
  pinecone: PineconeSettings;
  chroma: ChromaSettings;
  mongodb: MongodbSettings;
  faiss: FaissSettings;

  sidebar: {
    collapsed: boolean;
    width: number;
    openGroups: ProviderGroupId[];
  };
}

/** The current work. It is lost on reload. */
export interface Session {
  files: DocFile[];
  chunks: Chunk[];
  /**
   * Vectors by embedding setup, then by chunk text. A chunk whose text changed
   * has no vector here, so an old vector can never be paired with new text.
   */
  vectors: Record<string, Map<string, number[]>>;
  embedJob: { running: boolean; done: number; total: number; error: string | null };
  /** The chunks of the last upload. It no longer matches `chunks` after a change. */
  uploaded: Chunk[] | null;
  settingsOpen: boolean;
  /** The provider to show when Settings opens, such as "key:openai". */
  settingsField: string | null;
}

export type AppState = Preferences & Session;

const defaultPreferences: Preferences = {
  keys: DEFAULT_KEYS,
  rememberKeys: false,
  servers: DEFAULT_SERVERS,
  customServices: DEFAULT_CUSTOM_SERVICES,
  parserByKind: {},
  parsingModels: {},
  prompts: {},
  pdfEngine: "auto",
  pagesPerRequest: DEFAULT_PAGES_PER_REQUEST,
  chunking: DEFAULT_CHUNKING,
  embedding: {
    provider: "openrouter",
    models: DEFAULT_EMBEDDING_MODELS,
    dimensions: null,
  },
  database: "pinecone",
  pinecone: {
    region: "aws/us-east-1",
    metric: "cosine",
    index: "",
    namespace: "",
    idPrefix: "",
    textField: "text",
    filenameField: "filename",
  },
  chroma: {
    mode: "local",
    tenant: DEFAULT_CHROMA_TENANT,
    database: DEFAULT_CHROMA_DATABASE,
    collection: "",
  },
  mongodb: {
    database: "",
    collection: "",
    indexName: "",
    vectorField: "embedding",
    textField: "text",
    metadataField: "metadata",
    similarity: "cosine",
  },
  faiss: { directory: "/app/data", path: "", metric: "cosine" },
  sidebar: { collapsed: false, width: 272, openGroups: [] },
};

const emptySession: Session = {
  files: [],
  chunks: [],
  vectors: {},
  embedJob: { running: false, done: 0, total: 0, error: null },
  uploaded: null,
  settingsOpen: false,
  settingsField: null,
};

/** Keeps only the values that differ from the defaults, so new defaults still apply. */
function changed<T extends string>(
  values: Record<T, string>,
  defaults: Record<T, string>,
): Partial<Record<T, string>> {
  return Object.fromEntries(
    Object.entries(values).filter(([name, value]) => value !== defaults[name as T]),
  ) as Partial<Record<T, string>>;
}

type Saved = Partial<{ [K in keyof Preferences]: Partial<Preferences[K]> }>;

export const useAppStore = create<AppState>()(
  persist(() => ({ ...defaultPreferences, ...emptySession }), {
    name: "chunkcanvas-preferences",
    version: 4,
    partialize: (state): Saved => {
      const names = Object.keys(defaultPreferences) as (keyof Preferences)[];
      return {
        ...Object.fromEntries(names.map((name) => [name, state[name]])),
        keys: state.rememberKeys ? changed(state.keys, DEFAULT_KEYS) : {},
        servers: changed(state.servers, DEFAULT_SERVERS),
        customServices:
          state.customServices === DEFAULT_CUSTOM_SERVICES
            ? undefined
            : state.customServices.map((service) =>
                state.rememberKeys ? service : { ...service, key: "" },
              ),
      };
    },
    migrate: (saved, version) =>
      withoutDefaultNames(
        version < 2 ? migrateV1(saved) : version < 3 ? migrateV2(saved) : saved,
      ) as Saved,
    merge: (saved, current) => {
      const merged: Record<string, unknown> = { ...current };
      for (const [name, value] of Object.entries((saved ?? {}) as Saved)) {
        const base = merged[name];
        const isGroup = typeof base === "object" && base !== null && !Array.isArray(base);
        merged[name] = isGroup ? { ...base, ...(value as object) } : value;
      }
      const state = merged as unknown as AppState;
      state.embedding = {
        ...state.embedding,
        models: { ...DEFAULT_EMBEDDING_MODELS, ...state.embedding.models },
      };
      // A service that was removed may still be the saved choice.
      const exists = (provider: string) =>
        provider in PROVIDER_LABELS ||
        state.customServices.some(({ id }) => id === provider);
      if (!exists(state.embedding.provider)) state.embedding.provider = "openrouter";
      state.parserByKind = Object.fromEntries(
        Object.entries(state.parserByKind).filter(([, parser]) => exists(parser)),
      );
      return state;
    },
  }),
);

/** Merges a change into one group of settings, such as `keys` or `pinecone`. */
export function updateGroup<
  K extends "keys" | "servers" | "chunking" | "embedding" | "sidebar" | VectorDb,
>(group: K, change: Partial<Preferences[K]>): void {
  useAppStore.setState((state) => ({
    [group]: { ...(state[group] as object), ...change },
  }));
}

export function clearSession(): void {
  useAppStore.setState(emptySession);
}

export function promptFor(state: Preferences, kind: MediaKind): string {
  return state.prompts[kind] ?? DEFAULT_PROMPTS[kind];
}

export function defaultParsingModel(parser: ModelParserId, kind: MediaKind): string {
  return (
    DEFAULT_PARSING_MODELS[`${parser}:${kind}`] ?? DEFAULT_PARSING_MODELS[parser] ?? ""
  );
}

/** The instructions to send. Speech models take the prompt as example text, so they only get a custom one. */
export function promptToSend(
  state: Preferences,
  parser: ParserId,
  kind: MediaKind,
): string {
  if (!takesPrompt(parser, kind)) return "";
  return isSpeechModel(parser, kind)
    ? (state.prompts[kind] ?? "")
    : promptFor(state, kind);
}

export function parsingModelFor(
  state: Pick<Preferences, "parsingModels">,
  parser: ModelParserId,
  kind: MediaKind,
): string {
  return state.parsingModels[`${parser}:${kind}`] || defaultParsingModel(parser, kind);
}

export function parserServer(parser: ParserId, kind: MediaKind): ServerName | null {
  if (parser === "vllm") return kind === "audio" ? "vllmAudio" : "vllm";
  return parser === "ollama" || parser === "docling" ? parser : null;
}

export function embeddingServer(provider: EmbeddingProvider): ServerName | null {
  if (provider === "ollama") return "ollama";
  return provider === "vllm" ? "vllmEmbeddings" : null;
}

type Services = Pick<Preferences, "servers" | "keys" | "customServices">;

function customOf(state: Pick<Preferences, "customServices">, provider: string) {
  return state.customServices.find(({ id }) => id === provider);
}

export function serviceName({ name, url }: CustomService): string {
  if (name) return name;
  return URL.canParse(url) ? new URL(url).host : "Custom service";
}

export function providerLabel(
  state: Pick<Preferences, "customServices">,
  provider: ParserId | EmbeddingProvider,
): string {
  if (provider in PROVIDER_LABELS) {
    return PROVIDER_LABELS[provider as keyof typeof PROVIDER_LABELS];
  }
  const service = customOf(state, provider);
  return service ? serviceName(service) : "Removed service";
}

/** The key to send. Empty for a local server, or when it is missing. */
export function apiKeyOf(state: Services, provider: string): string {
  return customOf(state, provider)?.key ?? state.keys[provider as KeyName] ?? "";
}

/** The address to call. Empty for a service whose address is known, or when it is missing. */
export function endpointOf(
  state: Services,
  provider: ParserId | EmbeddingProvider,
  server: ServerName | null,
): string {
  if (server) return state.servers[server];
  return customOf(state, provider)?.url.replace(/\/+$/, "") ?? "";
}

/** Names the setup a vector came from. Vectors from different setups never mix. */
export function vectorSetOf(embedding: EmbeddingSettings): string {
  const { provider, models, dimensions } = embedding;
  return `${provider}|${models[provider]}|${dimensions ?? "default"}`;
}
