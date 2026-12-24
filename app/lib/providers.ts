import { useMemo } from "react";
import { addCustomService } from "./actions";
import { isCustom, PROVIDER_LABELS } from "./files";
import { useIsLocalMode } from "./local-mode";
import { useServerStatus } from "./local-servers";
import { embeddingServer, parserServer, serviceName, useAppStore } from "./store";
import type {
  CustomId,
  EmbeddingProvider,
  KeyName,
  MediaKind,
  ParserId,
  ProviderGroupId,
  ServerName,
  VectorDb,
} from "./types";

/** The page where each key is made. */
export const KEY_URLS: Record<KeyName, string> = {
  openrouter: "https://openrouter.ai/keys",
  gemini: "https://aistudio.google.com/apikey",
  openai: "https://platform.openai.com/api-keys",
  anthropic: "https://platform.claude.com/settings/keys",
  mistral: "https://console.mistral.ai/api-keys",
  huggingface: "https://huggingface.co/settings/tokens",
  fireworks: "https://app.fireworks.ai/settings/users/api-keys",
  voyage: "https://dashboard.voyageai.com/",
  cohere: "https://dashboard.cohere.com/api-keys",
  pinecone: "https://app.pinecone.io/",
  chroma: "https://www.trychroma.com/",
  mongodb: "https://cloud.mongodb.com/",
};

const MODEL_KEYS = [
  "openrouter",
  "gemini",
  "openai",
  "anthropic",
  "mistral",
  "huggingface",
  "fireworks",
] as const;

const DATABASE_LABELS = {
  pinecone: "Pinecone",
  chroma: "Chroma Cloud",
  mongodb: "MongoDB Atlas",
} as const;

const SERVER_LABELS: Record<ServerName, string> = {
  ollama: "Ollama",
  docling: "Docling",
  vllm: "vLLM",
  vllmAudio: "vLLM audio",
  vllmEmbeddings: "vLLM embeddings",
  chroma: "Chroma",
  faiss: "FAISS",
};

export const EMBEDDING_PROVIDERS: EmbeddingProvider[] = [
  "openrouter",
  "gemini",
  "openai",
  "mistral",
  "huggingface",
  "fireworks",
  "voyage",
  "cohere",
  "ollama",
  "vllm",
];

/** The choice in a provider list that adds a service instead of picking one. */
export const ADD_SERVICE = "add-service";
export const ADD_SERVICE_OPTION = {
  value: ADD_SERVICE,
  label: "Add a custom service",
  group: "Your services",
};

/** What a provider needs: a key, a server, the address of a custom service, or nothing. */
export type Needs =
  { key: KeyName } | { server: ServerName } | { custom: CustomId } | null;

/** Names a provider in Settings, such as "key:openai". */
export function fieldOf(needs: NonNullable<Needs>): string {
  if ("key" in needs) return `key:${needs.key}`;
  return "server" in needs ? `server:${needs.server}` : needs.custom;
}

/** Opens Settings, at the provider that needs something. */
export function openSettings(needs: Needs = null): void {
  useAppStore.setState({ settingsOpen: true, settingsField: needs && fieldOf(needs) });
}

export function openNewService(): void {
  openSettings({ custom: addCustomService() });
}

export interface ProviderItem {
  label: string;
  needs: NonNullable<Needs>;
}

export interface ProviderGroup {
  id: ProviderGroupId;
  title: string;
  items: ProviderItem[];
}

/** Every provider, by what it is for. */
export function useProviderGroups(): ProviderGroup[] {
  const services = useAppStore((s) => s.customServices);
  return useMemo(() => {
    const ofKeys = (names: readonly (keyof typeof PROVIDER_LABELS & KeyName)[]) =>
      names.map((key) => ({ label: PROVIDER_LABELS[key], needs: { key } }));
    return [
      {
        id: "models",
        title: "AI models",
        items: [
          ...ofKeys(MODEL_KEYS),
          ...services.map((service) => ({
            label: serviceName(service),
            needs: { custom: service.id },
          })),
        ],
      },
      { id: "embeddings", title: "Embeddings only", items: ofKeys(["voyage", "cohere"]) },
      {
        id: "databases",
        title: "Vector databases",
        items: Object.entries(DATABASE_LABELS).map(([key, label]) => ({
          label,
          needs: { key: key as KeyName },
        })),
      },
      {
        id: "servers",
        title: "Local servers",
        items: Object.entries(SERVER_LABELS).map(([server, label]) => ({
          label,
          needs: { server: server as ServerName },
        })),
      },
    ];
  }, [services]);
}

export interface ProviderState {
  ready: boolean;
  /** Short enough to sit next to the name. Empty when nothing is needed. */
  note: string;
}

export function parserNeeds(parser: ParserId, kind: MediaKind): Needs {
  if (parser === "builtin") return null;
  if (isCustom(parser)) return { custom: parser };
  const server = parserServer(parser, kind);
  return server ? { server } : { key: parser as KeyName };
}

export function embeddingNeeds(provider: EmbeddingProvider): Needs {
  if (isCustom(provider)) return { custom: provider };
  const server = embeddingServer(provider);
  return server ? { server } : { key: provider as KeyName };
}

export function databaseNeeds(database: VectorDb, chromaMode: "local" | "cloud"): Needs {
  if (database === "faiss") return { server: "faiss" };
  if (database === "chroma" && chromaMode === "local") return { server: "chroma" };
  return { key: database };
}

/** One choice in a list of providers, under "API" or "Local". */
export function providerOption<T extends string>(
  value: T,
  label: string,
  needs: Needs,
  stateOf: (needs: Needs) => ProviderState,
) {
  if (!needs) return { value, label };
  const { ready, note } = stateOf(needs);
  return {
    value,
    label: ready ? label : `${label} (${note.toLowerCase()})`,
    group: "server" in needs ? "Local" : "key" in needs ? "API" : "Your services",
  };
}

/** Tells whether each provider can be used now. Every provider is always listed. */
export function useProviderState(): (needs: Needs) => ProviderState {
  const keys = useAppStore((s) => s.keys);
  const services = useAppStore((s) => s.customServices);
  const status = useServerStatus();
  const isLocal = useIsLocalMode();

  return (needs) => {
    if (!needs) return { ready: true, note: "" };
    if ("key" in needs) {
      const ready = keys[needs.key] !== "";
      return { ready, note: ready ? "Key added" : "No key" };
    }
    if ("custom" in needs) {
      const ready = services.some(({ id, url }) => id === needs.custom && url !== "");
      return { ready, note: ready ? "Address added" : "No address" };
    }
    if (!isLocal) return { ready: false, note: "Local app only" };
    const server = status[needs.server];
    const notes = { up: "Running", down: "Not running", unknown: "Checking" };
    return { ready: server === "up", note: notes[server] };
  };
}
