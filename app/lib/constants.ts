import type {
  ChunkingParams,
  CustomService,
  KeyName,
  MediaKind,
  PdfEngine,
  ServerName,
  EmbeddingProvider,
} from "./types";

export const OPENROUTER_API_URL = "https://openrouter.ai/api/v1";
export const OPENROUTER_HEADERS = {
  "Content-Type": "application/json",
  "HTTP-Referer": "https://github.com/Rayen023/chunkcanvas",
  "X-Title": "ChunkCanvas",
};

/**
 * The models to start with, by parser, or by parser and kind of file. The lists of models
 * are always loaded live, so these are the only model names in the code.
 */
export const DEFAULT_PARSING_MODELS: Record<string, string> = {
  openrouter: "google/gemini-3-flash-preview",
  gemini: "gemini-helium",
  openai: "gpt-6-luna",
  "openai:audio": "gpt-transcribe",
  anthropic: "claude-haiku-5-5",
  mistral: "mistral-ocr-latest",
  "mistral:audio": "voxtral-mini-latest",
};

export const DEFAULT_EMBEDDING_MODELS: Record<EmbeddingProvider, string> = {
  openrouter: "qwen/qwen3-embedding-8b",
  gemini: "gemini-embedding-2",
  openai: "text-embedding-3-small",
  mistral: "mistral-embed",
  huggingface: "Qwen/Qwen3-Embedding-8B",
  fireworks: "accounts/fireworks/models/qwen3-embedding-8b",
  voyage: "voyage-4",
  cohere: "embed-v4.0",
  ollama: "",
  vllm: "",
};

export const PDF_ENGINES: { value: PdfEngine; label: string }[] = [
  { value: "auto", label: "Automatic (the model reads the PDF)" },
  { value: "cloudflare-ai", label: "Cloudflare text extraction (free)" },
  { value: "mistral-ocr", label: "Mistral OCR (paid, best for scans)" },
];

export const DEFAULT_PAGES_PER_REQUEST = 3;

export const DEFAULT_CHUNKING: ChunkingParams = {
  size: 512,
  overlap: 50,
  separators: ["heading1", "heading2", "heading3", "paragraph", "line", "sentence"],
  merge: false,
};

export const DEFAULT_PROMPTS: Record<MediaKind, string> = {
  pdf: `Extract and return ALL text content from these PDF pages exactly as it appears.
Preserve the structure (headings, lists, tables) as Markdown.
Keep the same language as the source document throughout your response.
Do NOT summarise, paraphrase, or omit any content. Return the full page content.

If a page contains any figures, diagrams, charts, or images:
1. Mark the start with: [FIGURE_START: <brief_id>]
2. Give the figure's visible text, labels, axes, values, and connections.
   If it has no text, state what is visible in one short sentence.
3. Mark the end with: [FIGURE_END: <brief_id>]

Return ONLY the extracted document content (text + figure content).
Do not add introductions such as "The figure shows", comments, or explanations.`,

  image: `Return only the content of this image, exactly as it appears, as Markdown.
Keep the original language, order, headings, lists, and tables.
For charts and diagrams, include the labels, values, and connections.
If there is no text, state what is visible in one short sentence.
Do not add introductions such as "The image shows", comments, or explanations.`,

  audio: `Return only the full verbatim transcript of this audio, in its original language.
If there are multiple speakers, label them.
Do not add introductions, summaries, or comments.`,

  video: `Return only the content of this video, in the order it appears, as Markdown.
Include the full speech word for word, the on-screen text, and the key actions.
Keep the original language of the speech and text. Label multiple speakers.
State actions directly in short sentences.
Do not add introductions such as "The video shows", summaries, or comments.`,
};

export const IMAGE_MIME: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  tiff: "image/tiff",
  tif: "image/tiff",
  // These are converted before they are sent.
  heic: "image/jpeg",
  heif: "image/jpeg",
};

export const AUDIO_MIME: Record<string, string> = {
  wav: "audio/wav",
  mp3: "audio/mp3",
  aiff: "audio/aiff",
  aac: "audio/aac",
  ogg: "audio/ogg",
  flac: "audio/flac",
  m4a: "audio/m4a",
};

export const VIDEO_MIME: Record<string, string> = {
  mp4: "video/mp4",
  mpeg: "video/mpeg",
  mov: "video/mov",
  webm: "video/webm",
  mkv: "video/x-matroska",
  avi: "video/x-msvideo",
};

// NEXT_PUBLIC_ variables must be written out in full so Next.js can inline them.
export const DEFAULT_SERVERS: Record<ServerName, string> = {
  ollama: process.env.NEXT_PUBLIC_OLLAMA_URL || "http://localhost:11434",
  vllm: process.env.NEXT_PUBLIC_VLLM_URL || "http://localhost:8000",
  vllmAudio: process.env.NEXT_PUBLIC_VLLM_AUDIO_URL || "http://localhost:8006",
  vllmEmbeddings: process.env.NEXT_PUBLIC_VLLM_EMBEDDINGS_URL || "http://localhost:8007",
  docling: process.env.NEXT_PUBLIC_DOCLING_URL || "http://localhost:8020",
  chroma: process.env.NEXT_PUBLIC_CHROMA_URL || "http://localhost:8030",
  faiss: process.env.NEXT_PUBLIC_FAISS_URL || "http://localhost:8010",
};

export const DEFAULT_KEYS: Record<KeyName, string> = {
  openrouter: process.env.NEXT_PUBLIC_OPENROUTER_API_KEY ?? "",
  gemini: process.env.NEXT_PUBLIC_GEMINI_API_KEY ?? "",
  openai: process.env.NEXT_PUBLIC_OPENAI_API_KEY ?? "",
  anthropic: process.env.NEXT_PUBLIC_ANTHROPIC_API_KEY ?? "",
  mistral: process.env.NEXT_PUBLIC_MISTRAL_API_KEY ?? "",
  huggingface: process.env.NEXT_PUBLIC_HF_TOKEN ?? "",
  fireworks: process.env.NEXT_PUBLIC_FIREWORKS_API_KEY ?? "",
  voyage: process.env.NEXT_PUBLIC_VOYAGEAI_API_KEY ?? "",
  cohere: process.env.NEXT_PUBLIC_COHERE_API_KEY ?? "",
  pinecone: process.env.NEXT_PUBLIC_PINECONE_API_KEY ?? "",
  chroma: process.env.NEXT_PUBLIC_CHROMA_API_KEY ?? "",
  mongodb: process.env.NEXT_PUBLIC_MONGODB_URI ?? "",
};

export const DEFAULT_CUSTOM_SERVICES: CustomService[] = process.env.NEXT_PUBLIC_CUSTOM_URL
  ? [
      {
        id: "custom:default",
        name: process.env.NEXT_PUBLIC_CUSTOM_NAME ?? "",
        url: process.env.NEXT_PUBLIC_CUSTOM_URL,
        key: process.env.NEXT_PUBLIC_CUSTOM_API_KEY ?? "",
      },
    ]
  : [];

export const DEFAULT_CHROMA_TENANT = process.env.NEXT_PUBLIC_CHROMA_TENANT ?? "";
export const DEFAULT_CHROMA_DATABASE = process.env.NEXT_PUBLIC_CHROMA_DATABASE ?? "";
/** The tenant and database that every local Chroma server starts with. */
export const LOCAL_CHROMA = { tenant: "default_tenant", database: "default_database" };
