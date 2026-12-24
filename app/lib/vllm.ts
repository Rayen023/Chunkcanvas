import { toDataUrl } from "./base64";
import { streamChat, transcribe, type CompatibleRequest } from "./openai-compatible";
import { readPdfAsImages, type PartsOptions } from "./pdf";
import type { PdfPart } from "./types";

const MAX_VIDEO_BYTES = 100 * 1024 * 1024;

export interface VllmRequest {
  endpoint: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
}

const compatible = ({ endpoint, ...req }: VllmRequest): CompatibleRequest => ({
  ...req,
  label: "vLLM",
  url: `${endpoint}/v1`,
  extra: { temperature: 0.2 },
});

export function readPdfWithVllm(
  file: File,
  req: VllmRequest,
  parts: PartsOptions,
): Promise<PdfPart[]> {
  return readPdfAsImages(file, parts, (url, onText) =>
    streamChat(compatible(req), { type: "image_url", image_url: { url } }, onText),
  );
}

export async function readImageWithVllm(file: File, req: VllmRequest) {
  const url = await toDataUrl(file);
  return streamChat(compatible(req), { type: "image_url", image_url: { url } });
}

export async function readVideoWithVllm(file: File, req: VllmRequest) {
  if (file.size > MAX_VIDEO_BYTES) {
    throw new Error("Videos can be up to 100 MB. Compress or trim this one first.");
  }
  const url = await toDataUrl(file);
  return streamChat(compatible(req), { type: "video_url", video_url: { url } });
}

export function readAudioWithVllm(file: File, req: VllmRequest) {
  return transcribe(compatible(req), file);
}
