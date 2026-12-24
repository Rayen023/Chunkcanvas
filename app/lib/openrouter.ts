import { toBase64, toDataUrl } from "./base64";
import {
  IMAGE_MIME,
  OPENROUTER_API_URL,
  OPENROUTER_HEADERS,
  VIDEO_MIME,
} from "./constants";
import { extensionOf } from "./files";
import { postJson } from "./http";
import { readPdfAsFiles, type PartsOptions } from "./pdf";
import type { PdfEngine, PdfPart } from "./types";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface OpenRouterRequest {
  apiKey: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
}

interface ChatResponse {
  error?: { message?: string };
  choices?: {
    message?: { content?: string };
    finish_reason?: string;
    error?: { message?: string };
  }[];
}

export const openRouterHeaders = (apiKey: string) => ({
  ...OPENROUTER_HEADERS,
  Authorization: `Bearer ${apiKey}`,
});

async function ask(
  req: OpenRouterRequest,
  attachment: unknown,
  extra: { prompt?: string; plugins?: unknown[] } = {},
): Promise<string> {
  const json = await postJson<ChatResponse>(
    `${OPENROUTER_API_URL}/chat/completions`,
    {
      model: req.model,
      messages: [
        {
          role: "user",
          content: [{ type: "text", text: extra.prompt ?? req.prompt }, attachment],
        },
      ],
      plugins: extra.plugins,
    },
    { label: "OpenRouter", headers: openRouterHeaders(req.apiKey), signal: req.signal },
  );
  if (json.error) throw new Error(`OpenRouter: ${json.error.message ?? "unknown error"}`);

  const choice = json.choices?.[0];
  if (choice?.error || choice?.finish_reason === "error") {
    throw new Error(`OpenRouter: ${choice.error?.message ?? "the model failed"}`);
  }
  if (choice?.finish_reason === "length") {
    throw new Error("The model's reply was cut off. Send fewer pages per request.");
  }
  if (choice?.finish_reason === "content_filter") {
    throw new Error("The model's content filter blocked the reply. Try another model.");
  }
  return choice?.message?.content ?? "";
}

export function readPdfWithOpenRouter(
  file: File,
  req: OpenRouterRequest,
  engine: PdfEngine,
  pagesPerRequest: number,
  parts: PartsOptions,
): Promise<PdfPart[]> {
  const plugins =
    engine === "auto" ? undefined : [{ id: "file-parser", pdf: { engine } }];
  return readPdfAsFiles(file, pagesPerRequest, parts, async (pdf, part) =>
    ask(
      req,
      {
        type: "file",
        file: {
          filename: `pages_${part.from}-${part.to}.pdf`,
          file_data: await toDataUrl(pdf),
        },
      },
      { prompt: `[Pages ${part.from}-${part.to}] ${req.prompt}`, plugins },
    ),
  );
}

export async function readImageWithOpenRouter(file: File, req: OpenRouterRequest) {
  const url = await toDataUrl(file, IMAGE_MIME[extensionOf(file.name)]);
  return ask(req, { type: "image_url", image_url: { url } });
}

export async function readAudioWithOpenRouter(file: File, req: OpenRouterRequest) {
  return ask(req, {
    type: "input_audio",
    input_audio: { data: await toBase64(file), format: extensionOf(file.name) },
  });
}

export async function readVideoWithOpenRouter(file: File, req: OpenRouterRequest) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Videos can be up to 100 MB. Compress or trim this one first.");
  }
  const url = await toDataUrl(file, VIDEO_MIME[extensionOf(file.name)]);
  return ask(req, { type: "video_url", video_url: { url } });
}
