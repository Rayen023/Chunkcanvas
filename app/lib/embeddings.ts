import { COMPATIBLE_URLS, GEMINI_API_URL } from "./cloud";
import { OPENROUTER_API_URL } from "./constants";
import { abortError, postJson } from "./http";
import { openRouterHeaders } from "./openrouter";
import { countTokens } from "./tokenizer";
import type { EmbeddingProvider } from "./types";

/** Most texts each provider takes in one request. */
const MAX_TEXTS: Partial<Record<EmbeddingProvider, number>> = {
  openrouter: 128,
  gemini: 100,
  openai: 128,
  mistral: 64,
  fireworks: 64,
  voyage: 128,
  cohere: 96,
};
const MAX_TEXTS_ELSEWHERE = 32;

// Voyage's strictest models take 120K tokens per request. The margin covers
// differences between tokenizers.
const MAX_TOKENS = 80_000;

/** Mistral takes 16K tokens per request, and counts more of them than this app does. */
const MAX_TOKENS_MISTRAL = 10_000;

export interface EmbedRequest {
  provider: EmbeddingProvider;
  model: string;
  /** Null uses the model's own size. */
  dimensions: number | null;
  apiKey: string;
  endpoint: string;
  /** The provider's name, for messages. */
  label: string;
  signal: AbortSignal;
}

interface OpenAiResponse {
  error?: { message?: string };
  data?: { index?: number; embedding: number[] }[];
}

function fromOpenAi(json: OpenAiResponse): number[][] {
  if (json.error) throw new Error(json.error.message ?? "The request failed");
  return (json.data ?? [])
    .toSorted((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .map((item) => item.embedding);
}

async function embedBatch(req: EmbedRequest, texts: string[]): Promise<number[][]> {
  const { model, signal, apiKey, endpoint, label } = req;
  const dimensions = req.dimensions ?? undefined;
  const bearer = { Authorization: `Bearer ${apiKey}` };

  switch (req.provider) {
    case "openrouter":
      return fromOpenAi(
        await postJson<OpenAiResponse>(
          `${OPENROUTER_API_URL}/embeddings`,
          { model, input: texts, dimensions },
          { label, headers: openRouterHeaders(apiKey), signal },
        ),
      );
    case "gemini": {
      // Newer models read the task from the text. The first one has a setting for it.
      const hasTaskType = model.includes("embedding-001");
      const json = await postJson<{ embeddings: { values: number[] }[] }>(
        `${GEMINI_API_URL}/models/${model}:batchEmbedContents`,
        {
          requests: texts.map((text) => ({
            model: `models/${model}`,
            content: {
              parts: [{ text: hasTaskType ? text : `title: none | text: ${text}` }],
            },
            taskType: hasTaskType ? "RETRIEVAL_DOCUMENT" : undefined,
            outputDimensionality: dimensions,
          })),
        },
        { label, headers: { "x-goog-api-key": apiKey }, signal },
      );
      return json.embeddings.map(({ values }) => values);
    }
    case "openai":
    case "mistral":
    case "huggingface":
    case "fireworks": {
      const { provider } = req;
      const size = provider === "mistral" ? "output_dimension" : "dimensions";
      return fromOpenAi(
        await postJson<OpenAiResponse>(
          `${COMPATIBLE_URLS[provider]}/embeddings`,
          { model, input: texts, [size]: dimensions },
          { label: label, headers: bearer, signal },
        ),
      );
    }
    case "voyage":
      return fromOpenAi(
        await postJson<OpenAiResponse>(
          "https://api.voyageai.com/v1/embeddings",
          { model, input: texts, input_type: "document", output_dimension: dimensions },
          { label, headers: bearer, signal },
        ),
      );
    case "cohere": {
      const json = await postJson<{ embeddings: { float: number[][] } }>(
        "https://api.cohere.com/v2/embed",
        {
          model,
          texts,
          input_type: "search_document",
          embedding_types: ["float"],
          output_dimension: dimensions,
        },
        { label, headers: bearer, signal },
      );
      return json.embeddings.float;
    }
    case "ollama": {
      const json = await postJson<{ embeddings: number[][] }>(
        `${endpoint}/api/embed`,
        { model, input: texts, dimensions, keep_alive: "5m" },
        { label, signal },
      );
      return json.embeddings;
    }
    case "vllm":
      return fromOpenAi(
        await postJson<OpenAiResponse>(
          `${endpoint}/v1/embeddings`,
          { model, input: texts, dimensions },
          { label, signal },
        ),
      );
    // Any other service that follows OpenAI's format.
    default:
      return fromOpenAi(
        await postJson<OpenAiResponse>(
          `${endpoint}/embeddings`,
          { model, input: texts, dimensions },
          { label, headers: apiKey ? bearer : undefined, signal },
        ),
      );
  }
}

function toBatches(texts: string[], maxTexts: number, maxTokens: number): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [];
  let tokens = 0;
  for (const text of texts) {
    const count = countTokens(text);
    if (batch.length > 0 && (batch.length >= maxTexts || tokens + count > maxTokens)) {
      batches.push(batch);
      batch = [];
      tokens = 0;
    }
    batch.push(text);
    tokens += count;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

/** Embeds texts batch by batch, so finished batches survive a failure or a cancel. */
export async function embedTexts(
  texts: string[],
  req: EmbedRequest,
  onBatch: (texts: string[], vectors: number[][]) => void,
): Promise<void> {
  const maxTokens = req.provider === "mistral" ? MAX_TOKENS_MISTRAL : MAX_TOKENS;
  for (const batch of toBatches(
    texts,
    MAX_TEXTS[req.provider] ?? MAX_TEXTS_ELSEWHERE,
    maxTokens,
  )) {
    if (req.signal.aborted) throw abortError();
    const vectors = await embedBatch(req, batch);
    if (vectors.length !== batch.length) {
      throw new Error(`Got ${vectors.length} embeddings for ${batch.length} chunks.`);
    }
    onBatch(batch, vectors);
  }
}
