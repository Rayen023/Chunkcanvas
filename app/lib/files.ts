import type {
  CustomId,
  CustomService,
  DocFile,
  EmbeddingProvider,
  FileKind,
  MediaKind,
  ModelParserId,
  ParserId,
} from "./types";

export const EXTENSIONS: Record<FileKind, string[]> = {
  text: [
    ...["txt", "md", "mdx", "rst", "tex", "log"],
    ...["json", "jsonl", "xml", "yaml", "yml", "toml", "ini"],
    ...["py", "js", "mjs", "cjs", "jsx", "ts", "tsx", "vue", "svelte", "css", "scss"],
    ...["java", "kt", "scala", "swift", "go", "rs", "c", "h", "cpp", "hpp", "cs", "vb"],
    ...["rb", "php", "lua", "r", "jl", "dart", "sql", "sh", "bash", "zsh", "ps1"],
  ],
  docx: ["docx"],
  slides: ["pptx"],
  web: ["html", "htm", "xhtml"],
  ebook: ["epub"],
  spreadsheet: ["xlsx", "csv", "tsv"],
  pdf: ["pdf"],
  image: ["png", "jpg", "jpeg", "webp", "gif", "bmp", "tiff", "tif", "heic", "heif"],
  audio: ["wav", "mp3", "aiff", "aac", "ogg", "flac", "m4a"],
  video: ["mp4", "mpeg", "mov", "webm", "mkv", "avi"],
};

export const ACCEPTED_EXTENSIONS = Object.values(EXTENSIONS)
  .flat()
  .map((ext) => `.${ext}`);

export const KIND_LABELS: Record<FileKind, string> = {
  text: "Text and code",
  docx: "Word",
  slides: "PowerPoint",
  web: "Web pages",
  ebook: "E-books",
  spreadsheet: "Spreadsheets",
  pdf: "PDF",
  image: "Images",
  audio: "Audio",
  video: "Video",
};

/** Parsers that can read each kind of file. The first one is the default. */
export const PARSERS_BY_KIND: Record<FileKind, ParserId[]> = {
  text: ["builtin"],
  docx: ["builtin"],
  slides: ["builtin"],
  web: ["builtin"],
  ebook: ["builtin"],
  spreadsheet: ["builtin"],
  pdf: [
    ...(["builtin", "openrouter", "gemini", "openai", "anthropic", "mistral"] as const),
    ...(["huggingface", "fireworks", "docling", "ollama", "vllm"] as const),
  ],
  image: [
    ...(["openrouter", "gemini", "openai", "anthropic", "mistral"] as const),
    ...(["huggingface", "fireworks", "ollama", "vllm"] as const),
  ],
  audio: ["openrouter", "gemini", "openai", "mistral", "huggingface", "vllm"],
  video: ["openrouter", "gemini", "vllm"],
};

export function isCustom(provider: string): provider is CustomId {
  return provider.startsWith("custom:");
}

/** Everything that can read a kind of file, with the user's own services last. */
export function parsersFor(kind: MediaKind, services: CustomService[]): ParserId[] {
  // OpenAI's formats have no way to send a video.
  const own = kind === "video" ? [] : services.map(({ id }) => id);
  return [...PARSERS_BY_KIND[kind], ...own];
}

export const PROVIDER_LABELS: Record<
  Exclude<ParserId | EmbeddingProvider, CustomId>,
  string
> = {
  builtin: "Built-in text reader",
  openrouter: "OpenRouter",
  gemini: "Google AI Studio",
  openai: "OpenAI",
  anthropic: "Anthropic",
  mistral: "Mistral AI",
  huggingface: "Hugging Face Inference Providers",
  fireworks: "Fireworks AI",
  voyage: "Voyage AI",
  cohere: "Cohere",
  docling: "Docling",
  ollama: "Ollama",
  vllm: "vLLM",
};

export function isModelParser(parser: ParserId): parser is ModelParserId {
  return parser !== "builtin" && parser !== "docling";
}

/** These read a few PDF pages at once. The others get one page at a time, as an image. */
export function readsPdfFiles(parser: ParserId): boolean {
  return ["openrouter", "gemini", "openai", "anthropic", "mistral"].includes(parser);
}

/** Speech models only turn speech into text, and do not follow instructions. */
export function isSpeechModel(parser: ParserId, kind: MediaKind): boolean {
  return (
    kind === "audio" &&
    (isCustom(parser) || ["openai", "mistral", "huggingface", "vllm"].includes(parser))
  );
}

/** Mistral has dedicated OCR and speech models, which work without a prompt. */
export function takesPrompt(parser: ParserId, kind: MediaKind): boolean {
  if (parser === "huggingface") return kind !== "audio";
  return isModelParser(parser) && parser !== "mistral";
}

export function extensionOf(name: string): string {
  return name.split(".").pop()?.toLowerCase() ?? "";
}

export function kindOf(name: string): FileKind | null {
  const ext = extensionOf(name);
  for (const [kind, extensions] of Object.entries(EXTENSIONS)) {
    if (extensions.includes(ext)) return kind as FileKind;
  }
  return null;
}

export function isMediaKind(kind: FileKind): kind is MediaKind {
  return PARSERS_BY_KIND[kind].length > 1;
}

/** True once a file has been read, also while it is being read again. */
export function wasRead(file: DocFile): boolean {
  return file.status === "done" || file.content !== "";
}

export function needsParsing(file: DocFile): boolean {
  return file.status === "waiting" || file.status === "error";
}

/** The name of a file's text, such as "report.pdf.md". */
export function textName(name: string): string {
  return extensionOf(name) === "md" ? name : `${name}.md`;
}

export function stemOf(name: string): string {
  return name.replace(/\.[^.]+$/, "") || "document";
}

/** Between the names of the files that one chunk comes from. File names rarely hold it. */
export const SOURCE_SEPARATOR = " | ";

/** Record IDs use the first name only, because databases limit how long an ID can be. */
export const firstSource = (filename: string) => filename.split(SOURCE_SEPARATOR)[0];
