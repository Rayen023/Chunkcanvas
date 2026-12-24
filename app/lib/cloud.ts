import { toBase64 } from "./base64";
import { AUDIO_MIME, IMAGE_MIME, VIDEO_MIME } from "./constants";
import { extensionOf, isCustom, isSpeechModel, readsPdfFiles } from "./files";
import { postJson } from "./http";
import { streamChat, transcribe, type CompatibleRequest } from "./openai-compatible";
import { readPdfAsFiles, readPdfAsImages, type PartsOptions } from "./pdf";
import type { CloudProvider, CustomId, MediaKind, PdfPart } from "./types";

export const GEMINI_API_URL = "https://generativelanguage.googleapis.com/v1beta";
export const ANTHROPIC_API_URL = "https://api.anthropic.com/v1";
export const ANTHROPIC_VERSION = "2026-10-21";

/** Addresses of the services that follow OpenAI's formats. */
export const COMPATIBLE_URLS = {
  openai: "https://api.openai.com/v1",
  mistral: "https://api.mistral.ai/v1",
  huggingface: "https://router.huggingface.co/v1",
  fireworks: "https://api.fireworks.ai/inference/v1",
};

export const anthropicHeaders = (apiKey: string) => ({
  "x-api-key": apiKey,
  "anthropic-version": ANTHROPIC_VERSION,
  // The key is the user's own, and goes from their browser straight to Anthropic.
  "anthropic-dangerous-direct-browser-access": "true",
});

const MB = 1024 * 1024;
/** Files grow by a third when they are sent as text, and Gemini takes 100 MB in all. */
const MAX_GEMINI_BYTES = 70 * MB;
const MAX_SPEECH_BYTES = 25 * MB;

export interface CloudRequest {
  provider: CloudProvider | CustomId;
  /** The provider's name, for messages. */
  label: string;
  /** Only for a custom service. */
  url: string;
  apiKey: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
}

interface Attachment {
  /** Base64 text. */
  data: string;
  mime: string;
  name: string;
}

const CUT_OFF = "The model's reply was cut off. Send fewer pages, or try another model.";
const BLOCKED = "The model refused to read this. Try another model.";

async function askGemini(req: CloudRequest, { data, mime }: Attachment): Promise<string> {
  const json = await postJson<{
    promptFeedback?: { blockReason?: string };
    candidates?: {
      finishReason?: string;
      content?: { parts?: { text?: string; thought?: boolean }[] };
    }[];
  }>(
    `${GEMINI_API_URL}/models/${req.model}:generateContent`,
    {
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: mime, data } }, { text: req.prompt }],
        },
      ],
    },
    {
      label: req.label,
      headers: { "x-goog-api-key": req.apiKey },
      signal: req.signal,
    },
  );
  const candidate = json.candidates?.[0];
  if (!candidate || json.promptFeedback?.blockReason) throw new Error(BLOCKED);
  if (candidate.finishReason === "MAX_TOKENS") throw new Error(CUT_OFF);
  if (candidate.finishReason && candidate.finishReason !== "STOP") {
    throw new Error(`${BLOCKED} Reason: ${candidate.finishReason}.`);
  }
  return (candidate.content?.parts ?? [])
    .filter((part) => !part.thought)
    .map((part) => part.text ?? "")
    .join("");
}

async function askOpenAi(req: CloudRequest, file: Attachment): Promise<string> {
  const url = `data:${file.mime};base64,${file.data}`;
  const json = await postJson<{
    status?: string;
    incomplete_details?: { reason?: string } | null;
    output?: { type: string; content?: { type: string; text?: string }[] }[];
  }>(
    `${COMPATIBLE_URLS.openai}/responses`,
    {
      model: req.model,
      store: false,
      input: [
        {
          role: "user",
          content: [
            file.mime === "application/pdf"
              ? { type: "input_file", filename: file.name, file_data: url }
              : { type: "input_image", image_url: url },
            { type: "input_text", text: req.prompt },
          ],
        },
      ],
    },
    {
      label: req.label,
      headers: { Authorization: `Bearer ${req.apiKey}` },
      signal: req.signal,
    },
  );
  if (json.status === "incomplete") {
    const isCut = json.incomplete_details?.reason === "max_output_tokens";
    throw new Error(isCut ? CUT_OFF : BLOCKED);
  }
  const content = (json.output ?? []).flatMap((item) => item.content ?? []);
  if (content.some((part) => part.type === "refusal")) throw new Error(BLOCKED);
  return content.map((part) => (part.type === "output_text" ? part.text : "")).join("");
}

async function askAnthropic(
  req: CloudRequest,
  { data, mime }: Attachment,
): Promise<string> {
  const json = await postJson<{
    stop_reason?: string;
    content?: { type: string; text?: string }[];
  }>(
    `${ANTHROPIC_API_URL}/messages`,
    {
      model: req.model,
      max_tokens: 20_000,
      messages: [
        {
          role: "user",
          content: [
            {
              type: mime === "application/pdf" ? "document" : "image",
              source: { type: "base64", media_type: mime, data },
            },
            { type: "text", text: req.prompt },
          ],
        },
      ],
    },
    {
      label: req.label,
      headers: anthropicHeaders(req.apiKey),
      signal: req.signal,
    },
  );
  if (json.stop_reason === "refusal") throw new Error(BLOCKED);
  if (json.stop_reason !== "end_turn") throw new Error(CUT_OFF);
  return (json.content ?? [])
    .map((part) => (part.type === "text" ? part.text : ""))
    .join("");
}

/** Mistral's OCR models return each page as Markdown, and take no prompt. */
async function askMistral(
  req: CloudRequest,
  { data, mime }: Attachment,
): Promise<string> {
  const url = `data:${mime};base64,${data}`;
  const json = await postJson<{ pages: { markdown: string }[] }>(
    `${COMPATIBLE_URLS.mistral}/ocr`,
    {
      model: req.model,
      document:
        mime === "application/pdf"
          ? { type: "document_url", document_url: url }
          : { type: "image_url", image_url: url },
    },
    {
      label: req.label,
      headers: { Authorization: `Bearer ${req.apiKey}` },
      signal: req.signal,
    },
  );
  // Pictures come back as links to images that are not part of the reply.
  const withoutImages = (text: string) => text.replace(/!\[[^\]]*\]\(img-[^)]*\)/g, "");
  return json.pages.map((page) => withoutImages(page.markdown).trim()).join("\n\n");
}

function compatible(req: CloudRequest): CompatibleRequest {
  const { provider } = req;
  if (provider === "gemini" || provider === "anthropic") {
    throw new Error(`${req.label} cannot read this file.`);
  }
  return {
    ...req,
    url: isCustom(provider) ? req.url : COMPATIBLE_URLS[provider],
    // Without this, Fireworks stops after a short reply.
    extra: provider === "fireworks" ? { max_tokens: 16_384 } : undefined,
  };
}

function ask(req: CloudRequest, file: Attachment): Promise<string> {
  switch (req.provider) {
    case "gemini":
      return askGemini(req, file);
    case "openai":
      return askOpenAi(req, file);
    case "anthropic":
      return askAnthropic(req, file);
    case "mistral":
      return askMistral(req, file);
    default: {
      const url = `data:${file.mime};base64,${file.data}`;
      return streamChat(compatible(req), { type: "image_url", image_url: { url } });
    }
  }
}

export function readPdfWithCloud(
  file: File,
  req: CloudRequest,
  pagesPerRequest: number,
  parts: PartsOptions,
): Promise<PdfPart[]> {
  if (!readsPdfFiles(req.provider)) {
    return readPdfAsImages(file, parts, (url, onText) =>
      streamChat(compatible(req), { type: "image_url", image_url: { url } }, onText),
    );
  }
  return readPdfAsFiles(file, pagesPerRequest, parts, async (pdf, { from, to }) =>
    ask(
      { ...req, prompt: `[Pages ${from}-${to}] ${req.prompt}` },
      {
        data: await toBase64(pdf),
        mime: "application/pdf",
        name: `pages_${from}-${to}.pdf`,
      },
    ),
  );
}

export async function readMediaWithCloud(
  file: File,
  kind: Exclude<MediaKind, "pdf">,
  req: CloudRequest,
): Promise<string> {
  if (isSpeechModel(req.provider, kind)) {
    if (req.provider === "openai" && file.size > MAX_SPEECH_BYTES) {
      throw new Error(
        "OpenAI takes audio files up to 25 MB. Compress or split this one.",
      );
    }
    return transcribe(compatible(req), file);
  }
  if (req.provider === "gemini" && file.size > MAX_GEMINI_BYTES) {
    throw new Error(
      "Files can be up to 70 MB for Gemini. Compress or trim this one first.",
    );
  }
  const types = { image: IMAGE_MIME, audio: AUDIO_MIME, video: VIDEO_MIME }[kind];
  const mime = file.type.startsWith("image/jpeg")
    ? "image/jpeg"
    : (types[extensionOf(file.name)] ?? file.type);
  return ask(req, { data: await toBase64(file), mime, name: file.name });
}
