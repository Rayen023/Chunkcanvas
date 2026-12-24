export type FileKind =
  | "text"
  | "docx"
  | "slides"
  | "web"
  | "ebook"
  | "spreadsheet"
  | "pdf"
  | "image"
  | "audio"
  | "video";

/** File kinds that can be read by an AI model. */
export type MediaKind = "pdf" | "image" | "audio" | "video";

/** Model providers that are called directly with their own API key. */
export type CloudProvider =
  "gemini" | "openai" | "anthropic" | "mistral" | "huggingface" | "fireworks";

/** Names one of the services the user added. */
export type CustomId = `custom:${string}`;

/** Any service that follows OpenAI's formats, on this computer or online. */
export interface CustomService {
  id: CustomId;
  name: string;
  /** The base URL as it was typed. Read it with `endpointOf`. */
  url: string;
  key: string;
}

export type ParserId =
  "builtin" | "openrouter" | "docling" | "ollama" | "vllm" | CloudProvider | CustomId;

/** Parsers that need a model to be chosen. */
export type ModelParserId = Exclude<ParserId, "builtin" | "docling">;

export type PdfEngine = "auto" | "cloudflare-ai" | "mistral-ocr";

/** One request's worth of PDF pages. A failed part has an error and no text. */
export interface PdfPart {
  from: number;
  to: number;
  text: string;
  error?: string;
}

export type FileStatus = "waiting" | "parsing" | "done" | "error";

export interface DocFile {
  id: string;
  file: File;
  /** Where the file is in the folder it came from, or its name. */
  path: string;
  kind: FileKind;
  parser: ParserId;
  status: FileStatus;
  progress: number;
  error: string | null;
  content: string;
  parts: PdfPart[];
  /** PDF pages where the built-in reader found no text. */
  emptyPages: number[];
  pageCount: number;
  sheets: string[];
  sheet: string;
  headers: string[];
  /** Columns to keep. Null means all of them. */
  columns: string[] | null;
  /** Chunks were made from this file. From then on, changes update them. */
  isChunked: boolean;
  /** The user edited or deleted chunks of this file. */
  chunksChanged: boolean;
}

export type SeparatorId =
  "heading1" | "heading2" | "heading3" | "paragraph" | "rule" | "line" | "sentence";

/** A known separator, or literal text such as "text:|". */
export type Separator = SeparatorId | `text:${string}`;

export interface ChunkingParams {
  /** Maximum tokens per chunk. */
  size: number;
  /** Tokens repeated from the end of the previous chunk. */
  overlap: number;
  /** Where to split, in the order they are tried. */
  separators: Separator[];
  /** Splits all files as one text, so a chunk can hold the end of one and the start of the next. */
  merge: boolean;
}

export interface Chunk {
  id: string;
  /** The files the text comes from. More than one only when files are merged. */
  fileIds: string[];
  text: string;
  edited: boolean;
}

export type EmbeddingProvider =
  | "openrouter"
  | Exclude<CloudProvider, "anthropic">
  | "voyage"
  | "cohere"
  | "ollama"
  | "vllm"
  | CustomId;

export type VectorDb = "pinecone" | "chroma" | "mongodb" | "faiss";

export type KeyName =
  "openrouter" | CloudProvider | "voyage" | "cohere" | "pinecone" | "chroma" | "mongodb";

export type ServerName =
  "ollama" | "vllm" | "vllmAudio" | "vllmEmbeddings" | "docling" | "chroma" | "faiss";

export interface PineconeSettings {
  region: string;
  metric: "cosine" | "euclidean" | "dotproduct";
  index: string;
  namespace: string;
  idPrefix: string;
  textField: string;
  filenameField: string;
}

export interface ChromaSettings {
  mode: "local" | "cloud";
  tenant: string;
  database: string;
  collection: string;
}

export interface MongodbSettings {
  database: string;
  collection: string;
  indexName: string;
  vectorField: string;
  textField: string;
  metadataField: string;
  similarity: "cosine" | "euclidean" | "dotProduct";
}

export interface FaissSettings {
  directory: string;
  path: string;
  metric: "cosine" | "l2" | "ip";
}

export interface MongodbIndex {
  name: string;
  status: string;
  latestDefinition?: {
    fields: {
      type: string;
      path: string;
      numDimensions?: number;
      similarity?: string;
    }[];
  };
}

/** One chunk with its vector, ready for a vector database. */
export interface VectorRecord {
  text: string;
  vector: number[];
  /** The names are joined with SOURCE_SEPARATOR when a chunk spans several files. */
  filename: string;
  chunkIndex: number;
}

/** How providers are grouped in Settings and the sidebar. */
export type ProviderGroupId = "models" | "embeddings" | "databases" | "servers";
