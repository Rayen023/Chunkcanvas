import { useCallback, useEffect } from "react";
import { create } from "zustand";
import {
  ANTHROPIC_API_URL,
  anthropicHeaders,
  COMPATIBLE_URLS,
  GEMINI_API_URL,
} from "./cloud";
import { OPENROUTER_API_URL } from "./constants";
import { isCustom } from "./files";
import { errorFrom, messageOf } from "./http";
import { useAppStore } from "./store";
import type { CustomId, EmbeddingProvider, MediaKind, ModelParserId } from "./types";

/** A model, or an index in a vector database. */
export interface CatalogItem {
  id: string;
  name: string;
  contextLength?: number;
  /** Dollars per input token. Negative when the price varies. */
  price?: number;
  dimensions?: number | null;
  description?: string;
}

export interface PineconeRegion {
  cloud: string;
  region: string;
  place: string;
}

interface Entry {
  items: unknown[];
  loading: boolean;
  error: string | null;
  loadedAt: number;
}

export interface Catalog<T> {
  /** Names the list, and everything it depends on. */
  id: string;
  load: () => Promise<T[]>;
  /** What the first models of a long list are, such as "newest". */
  suggests?: string;
}

const FRESH_MS = 10 * 60 * 1000;
const EMPTY: Entry = { items: [], loading: false, error: null, loadedAt: 0 };

// Earlier versions saved the lists in the browser.
if (typeof window !== "undefined") {
  try {
    for (const name of Object.keys(localStorage)) {
      if (name.startsWith("chunkcanvas-list:")) localStorage.removeItem(name);
    }
  } catch {
    // Storage is blocked, so nothing was saved.
  }
}

const useEntries = create<Record<string, Entry>>(() => ({}));

async function refresh<T>(catalog: Catalog<T>, force: boolean): Promise<void> {
  const { id, load } = catalog;
  const entry = useEntries.getState()[id];
  if (entry?.loading) return;
  if (!force && entry && !entry.error && Date.now() - entry.loadedAt < FRESH_MS) return;

  const items = entry?.items ?? [];
  useEntries.setState({ [id]: { ...EMPTY, items, loading: true } });
  try {
    const loaded = await load();
    useEntries.setState({ [id]: { ...EMPTY, items: loaded, loadedAt: Date.now() } });
  } catch (err) {
    useEntries.setState({ [id]: { ...EMPTY, items, error: messageOf(err) } });
  }
}

/** Loads a live list, which is kept in memory until the page closes. */
export function useCatalog<T>(catalog: Catalog<T> | null) {
  const id = catalog?.id ?? "";
  const entry = useEntries((s) => s[id]) ?? EMPTY;
  // Keys and addresses change with every keystroke while Settings is open.
  const settingsOpen = useAppStore((s) => s.settingsOpen);

  useEffect(() => {
    if (catalog && !settingsOpen) void refresh(catalog, false);
    // The id names everything the list depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, settingsOpen]);

  const reload = useCallback(() => {
    if (catalog) void refresh(catalog, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  return { ...entry, items: entry.items as T[], reload };
}

async function getJson<T>(url: string, label: string, headers?: HeadersInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { headers, signal: AbortSignal.timeout(15_000) });
  } catch {
    throw new Error(
      `Could not reach ${label}. It may be down, or may not accept requests from a browser`,
    );
  }
  if (!res.ok) throw await errorFrom(res, label);
  return (await res.json()) as T;
}

interface OpenRouterModel {
  id: string;
  name: string;
  created: number;
  context_length: number;
  architecture: { input_modalities: string[]; output_modalities: string[] };
  pricing: { prompt: string };
}

const fromOpenRouter = (model: OpenRouterModel): CatalogItem => ({
  id: model.id,
  name: model.name,
  contextLength: model.context_length,
  price: Number(model.pricing.prompt),
});

async function openRouterEmbeddingModels(): Promise<OpenRouterModel[]> {
  const json = await getJson<{ data: OpenRouterModel[] }>(
    `${OPENROUTER_API_URL}/embeddings/models`,
    "OpenRouter",
  );
  return json.data.toSorted((a, b) => b.created - a.created);
}

async function openRouterChatModels(): Promise<OpenRouterModel[]> {
  // The endpoints filter leaves out batch-only models, which cannot be used here.
  const json = await getJson<{ data: OpenRouterModel[] }>(
    `${OPENROUTER_API_URL}/models?sort=top-weekly&endpoints=/api/v1/chat/completions`,
    "OpenRouter",
  );
  return json.data;
}

/** Models that can read a kind of file through chat, most used this week first. */
function openRouterParsing(kind: MediaKind): Catalog<CatalogItem> {
  const modality = kind === "pdf" ? "file" : kind;
  return {
    id: `openrouter:${kind}`,
    suggests: "most used this week",
    load: async () => {
      return (await openRouterChatModels())
        .filter((model) => model.architecture.input_modalities.includes(modality))
        .map(fromOpenRouter);
    },
  };
}

const VOYAGE_ON_OPENROUTER = "mongodb/";

const voyage: Catalog<CatalogItem> = {
  id: "voyage",
  load: async () => {
    try {
      const json = await getJson<{ items: Omit<CatalogItem, "name">[] }>(
        "/api/catalog/voyage",
        "Voyage AI docs",
      );
      return json.items.map((item) => ({ ...item, name: item.id }));
    } catch {
      // OpenRouter also carries Voyage's main models, under their direct names.
      const models = await openRouterEmbeddingModels();
      return models
        .filter((model) => model.id.startsWith(`${VOYAGE_ON_OPENROUTER}voyage-`))
        .map((model) => {
          const id = model.id.slice(VOYAGE_ON_OPENROUTER.length);
          return { ...fromOpenRouter(model), id, name: id };
        });
    }
  },
};

function cohere(apiKey: string): Catalog<CatalogItem> {
  return {
    id: "cohere",
    load: async () => {
      const json = await getJson<{
        models: { name: string; is_deprecated?: boolean; context_length?: number }[];
      }>("https://api.cohere.com/v1/models?endpoint=embed&page_size=1000", "Cohere", {
        Authorization: `Bearer ${apiKey}`,
      });
      return json.models
        .filter((model) => !model.is_deprecated)
        .map((model) => ({
          id: model.name,
          name: model.name,
          contextLength: model.context_length,
        }))
        .toSorted((a, b) => b.id.localeCompare(a.id));
    },
  };
}

function ollama(endpoint: string, use: "vision" | "embedding"): Catalog<CatalogItem> {
  return {
    id: `ollama:${use}:${endpoint}`,
    load: async () => {
      const { models } = await getJson<{ models: { name: string }[] }>(
        `${endpoint}/api/tags`,
        "Ollama",
      );
      const details = await Promise.all(
        models.map(async ({ name }) => {
          const res = await fetch(`${endpoint}/api/show`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ model: name }),
            signal: AbortSignal.timeout(10_000),
          });
          const info = (res.ok ? await res.json() : {}) as {
            capabilities?: string[];
            details?: { parameter_size?: string };
            model_info?: Record<string, unknown>;
          };
          const find = (suffix: string) =>
            Object.entries(info.model_info ?? {}).find(([key]) =>
              key.endsWith(suffix),
            )?.[1];
          return {
            id: name,
            name,
            capabilities: info.capabilities ?? [],
            description: info.details?.parameter_size,
            contextLength: find(".context_length") as number | undefined,
            dimensions: find(".embedding_length") as number | undefined,
          };
        }),
      );
      return details.filter(
        (model) =>
          model.capabilities.includes(use) ||
          // Older Ollama versions do not report the embedding capability.
          (use === "embedding" && /embed|bge/i.test(model.id)),
      );
    },
  };
}

function vllm(endpoint: string): Catalog<CatalogItem> {
  return {
    id: `vllm:${endpoint}`,
    load: async () => {
      const json = await getJson<{ data: { id: string; max_model_len?: number }[] }>(
        `${endpoint}/v1/models`,
        "vLLM",
      );
      return json.data.map((model) => ({
        id: model.id,
        name: model.id,
        contextLength: model.max_model_len,
      }));
    },
  };
}

const newestFirst = (a: { created?: number }, b: { created?: number }) =>
  (b.created ?? 0) - (a.created ?? 0);

const bearer = (apiKey: string) => ({ Authorization: `Bearer ${apiKey}` });

/**
 * Google and OpenAI list their models without saying what each one can read. OpenRouter
 * offers the same models and does say it, so its public list fills that in.
 */
async function thatCanRead(
  vendor: "google" | "openai",
  kind: MediaKind,
  models: CatalogItem[],
): Promise<CatalogItem[]> {
  let known: Map<string, OpenRouterModel>;
  try {
    known = new Map((await openRouterChatModels()).map((model) => [model.id, model]));
  } catch {
    return models;
  }
  const modality = kind === "pdf" ? "file" : kind;
  return models
    .flatMap((model) => {
      const match = known.get(`${vendor}/${model.id}`);
      const { input_modalities: input, output_modalities: output } =
        match?.architecture ?? {};
      if (
        !match ||
        !input?.includes(modality) ||
        output?.some((type) => type !== "text")
      ) {
        return [];
      }
      return [{ ...fromOpenRouter(match), id: model.id, created: match.created }];
    })
    .toSorted(newestFirst);
}

interface GeminiModel {
  name: string;
  displayName: string;
  inputTokenLimit?: number;
  supportedGenerationMethods?: string[];
}

async function geminiModels(apiKey: string, method: string): Promise<CatalogItem[]> {
  const json = await getJson<{ models: GeminiModel[] }>(
    `${GEMINI_API_URL}/models?pageSize=1000`,
    "Google AI Studio",
    { "x-goog-api-key": apiKey },
  );
  return json.models
    .filter((model) => model.supportedGenerationMethods?.includes(method))
    .map((model) => ({
      id: model.name.replace("models/", ""),
      name: model.displayName,
      contextLength: model.inputTokenLimit,
    }));
}

const geminiEmbeddings = (apiKey: string): Catalog<CatalogItem> => ({
  id: "gemini:embeddings",
  load: () => geminiModels(apiKey, "embedContent"),
});

function openAi(
  use: string,
  apiKey: string,
  keep: (model: CatalogItem) => boolean,
): Catalog<CatalogItem> {
  return {
    id: `openai:${use}`,
    load: async () => {
      const json = await getJson<{ data: { id: string; created: number }[] }>(
        `${COMPATIBLE_URLS.openai}/models`,
        "OpenAI",
        bearer(apiKey),
      );
      return json.data
        .toSorted(newestFirst)
        .map(({ id }) => ({ id, name: id }))
        .filter(keep);
    },
  };
}

function anthropic(kind: MediaKind, apiKey: string): Catalog<CatalogItem> {
  const ability = kind === "pdf" ? "pdf_input" : "image_input";
  return {
    id: `anthropic:${kind}`,
    suggests: "newest",
    load: async () => {
      const json = await getJson<{
        data: {
          id: string;
          display_name: string;
          max_input_tokens: number | null;
          capabilities: Record<string, { supported?: boolean }> | null;
        }[];
      }>(`${ANTHROPIC_API_URL}/models?limit=1000`, "Anthropic", anthropicHeaders(apiKey));
      return json.data
        .filter(({ capabilities }) => capabilities?.[ability]?.supported !== false)
        .map((model) => ({
          id: model.id,
          name: model.display_name,
          contextLength: model.max_input_tokens ?? undefined,
        }));
    },
  };
}

function mistral(
  ability: "ocr" | "audio_transcription" | "embedding",
  apiKey: string,
): Catalog<CatalogItem> {
  return {
    id: `mistral:${ability}`,
    load: async () => {
      const json = await getJson<{
        data: { id: string; created?: number; capabilities: Record<string, boolean> }[];
      }>(`${COMPATIBLE_URLS.mistral}/models`, "Mistral AI", bearer(apiKey));
      const ids = json.data
        .filter(({ capabilities }) => capabilities[ability])
        .toSorted(newestFirst)
        .map(({ id }) => id);
      return [...new Set(ids)].map((id) => ({ id, name: id }));
    },
  };
}

const huggingFaceVision: Catalog<CatalogItem> = {
  id: "huggingface:vision",
  suggests: "newest",
  load: async () => {
    const json = await getJson<{
      data: {
        id: string;
        created: number;
        architecture: { input_modalities: string[] };
        providers: { context_length?: number }[];
      }[];
    }>(`${COMPATIBLE_URLS.huggingface}/models`, "Hugging Face");
    return json.data
      .filter((model) => model.architecture.input_modalities.includes("image"))
      .toSorted(newestFirst)
      .map(({ id, providers }) => ({
        id,
        name: id,
        contextLength: Math.max(...providers.map((p) => p.context_length ?? 0)),
      }));
  },
};

/** Models on the Hub that a provider runs right now for this task. */
async function huggingFaceHub(tag: string, task: string): Promise<CatalogItem[]> {
  const models = await getJson<
    {
      id: string;
      inferenceProviderMapping?: { status: string; task: string }[];
    }[]
  >(
    `https://huggingface.co/api/models?inference_provider=all&pipeline_tag=${tag}&sort=downloads&limit=100&expand[]=inferenceProviderMapping`,
    "Hugging Face",
  );
  return models
    .filter(({ inferenceProviderMapping: providers }) =>
      providers?.some(({ status, task: runs }) => status === "live" && runs === task),
    )
    .map(({ id }) => ({ id, name: id }));
}

const huggingFaceSpeech: Catalog<CatalogItem> = {
  id: "huggingface:speech",
  load: () =>
    huggingFaceHub("automatic-speech-recognition", "automatic-speech-recognition"),
};

const huggingFaceEmbeddings: Catalog<CatalogItem> = {
  id: "huggingface:embeddings",
  suggests: "most downloaded",
  load: async () => {
    // Embedding models are published under either of these tags.
    const lists = await Promise.all(
      ["feature-extraction", "sentence-similarity"].map((tag) =>
        huggingFaceHub(tag, "feature-extraction"),
      ),
    );
    return lists.flat();
  },
};

interface FireworksModel {
  name: string;
  displayName?: string;
  kind?: string;
  createTime?: string;
  contextLength?: number;
  supportsImageInput?: boolean;
  supportsServerless?: boolean;
}

/** Models that work with a key alone. The others need a server the user rents. */
function fireworks(use: "vision" | "embedding", apiKey: string): Catalog<CatalogItem> {
  return {
    id: `fireworks:${use}`,
    suggests: use === "vision" ? "newest" : undefined,
    load: async () => {
      const models: FireworksModel[] = [];
      let page = "";
      do {
        const json = await getJson<{ models: FireworksModel[]; nextPageToken?: string }>(
          `https://api.fireworks.ai/v1/accounts/fireworks/models?pageSize=200&pageToken=${encodeURIComponent(page)}`,
          "Fireworks AI",
          bearer(apiKey),
        );
        models.push(...json.models);
        page = json.nextPageToken ?? "";
      } while (page);
      return models
        .filter((model) => model.supportsServerless)
        .filter((model) =>
          use === "vision"
            ? model.supportsImageInput
            : model.kind === "EMBEDDING_MODEL" || model.name.includes("embed"),
        )
        .toSorted((a, b) => (b.createTime ?? "").localeCompare(a.createTime ?? ""))
        .map((model) => ({
          id: model.name,
          name: model.displayName || model.name,
          contextLength: model.contextLength,
        }));
    },
  };
}

/** Everything a custom service offers. The format does not say what a model can do. */
function custom(id: CustomId, url: string, apiKey: string): Catalog<CatalogItem> | null {
  if (!url) return null;
  return {
    id: `${id}:${url}`,
    load: async () => {
      interface Model {
        id: string;
        name?: string;
        context_length?: number;
        max_model_len?: number;
      }
      const json = await getJson<Model[] | { data: Model[] }>(
        `${url}/models`,
        "the custom service",
        apiKey ? bearer(apiKey) : undefined,
      );
      return (Array.isArray(json) ? json : json.data).map((model) => ({
        id: model.id,
        name: model.name || model.id,
        contextLength: model.context_length ?? model.max_model_len,
      }));
    },
  };
}

/** Null when the list needs an API key that has not been entered. */
export function parsingCatalog(
  parser: ModelParserId,
  kind: MediaKind,
  endpoint: string,
  apiKey: string,
): Catalog<CatalogItem> | null {
  if (isCustom(parser)) return custom(parser, endpoint, apiKey);
  switch (parser) {
    case "openrouter":
      return openRouterParsing(kind);
    case "ollama":
      return ollama(endpoint, "vision");
    case "vllm":
      return vllm(endpoint);
    case "huggingface":
      return kind === "audio" ? huggingFaceSpeech : huggingFaceVision;
  }
  if (!apiKey) return null;
  switch (parser) {
    case "gemini":
      return {
        id: `gemini:${kind}`,
        suggests: "newest",
        load: async () =>
          thatCanRead("google", kind, await geminiModels(apiKey, "generateContent")),
      };
    case "openai": {
      if (kind === "audio") {
        return openAi("speech", apiKey, ({ id }) =>
          /^(?!.*(live|realtime|diarize)).*(transcribe|whisper)/.test(id),
        );
      }
      const all = openAi(kind, apiKey, () => true);
      return {
        ...all,
        suggests: "newest",
        load: async () => thatCanRead("openai", kind, await all.load()),
      };
    }
    case "anthropic":
      return anthropic(kind, apiKey);
    case "mistral":
      return mistral(kind === "audio" ? "audio_transcription" : "ocr", apiKey);
    case "fireworks":
      return fireworks("vision", apiKey);
  }
}

/** Null when the list needs an API key that has not been entered. */
export function embeddingCatalog(
  provider: EmbeddingProvider,
  apiKey: string,
  endpoint: string,
): Catalog<CatalogItem> | null {
  if (isCustom(provider)) return custom(provider, endpoint, apiKey);
  switch (provider) {
    case "openrouter":
      return {
        id: "openrouter:embeddings",
        suggests: "recently added",
        load: async () => (await openRouterEmbeddingModels()).map(fromOpenRouter),
      };
    case "gemini":
      return apiKey ? geminiEmbeddings(apiKey) : null;
    case "openai":
      return apiKey
        ? openAi("embeddings", apiKey, ({ id }) => id.includes("embedding"))
        : null;
    case "mistral":
      return apiKey ? mistral("embedding", apiKey) : null;
    case "huggingface":
      return huggingFaceEmbeddings;
    case "fireworks":
      return apiKey ? fireworks("embedding", apiKey) : null;
    case "voyage":
      return voyage;
    case "cohere":
      return apiKey ? cohere(apiKey) : null;
    case "ollama":
      return ollama(endpoint, "embedding");
    case "vllm":
      return vllm(endpoint);
  }
}

export const pineconeRegions: Catalog<PineconeRegion> = {
  id: "pinecone-regions",
  load: async () =>
    (
      await getJson<{ items: PineconeRegion[] }>(
        "/api/catalog/pinecone-regions",
        "Pinecone docs",
      )
    ).items,
};
