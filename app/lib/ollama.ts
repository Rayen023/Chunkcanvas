import { toBase64 } from "./base64";
import { errorFrom } from "./http";
import { readPdfAsImages, type PartsOptions } from "./pdf";
import { readLines } from "./streaming";
import type { PdfPart } from "./types";

export interface OllamaRequest {
  endpoint: string;
  model: string;
  prompt: string;
  signal: AbortSignal;
}

async function chat(
  req: OllamaRequest,
  image: string,
  onText?: (text: string) => void,
): Promise<string> {
  const res = await fetch(`${req.endpoint}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: req.model,
      messages: [{ role: "user", content: req.prompt, images: [image] }],
      stream: true,
      keep_alive: "5m",
      options: { num_ctx: 16000, num_predict: -1, temperature: 0.6 },
    }),
    signal: req.signal,
  });
  if (!res.ok) throw await errorFrom(res, "Ollama");

  let text = "";
  for await (const line of readLines(res)) {
    if (!line.trim()) continue;
    const event = JSON.parse(line) as {
      error?: string;
      done_reason?: string;
      message?: { content?: string };
    };
    if (event.error) throw new Error(`Ollama: ${event.error}`);
    if (event.done_reason === "length") {
      throw new Error("The reply was cut off because it did not fit the model's context.");
    }
    if (event.message?.content) {
      text += event.message.content;
      onText?.(text);
    }
  }
  return text;
}

/** Frees the memory the model uses. */
async function unload({ endpoint, model }: OllamaRequest): Promise<void> {
  await fetch(`${endpoint}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, keep_alive: 0 }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

export async function readImageWithOllama(file: File, req: OllamaRequest) {
  try {
    return await chat(req, await toBase64(file));
  } finally {
    void unload(req);
  }
}

export async function readPdfWithOllama(
  file: File,
  req: OllamaRequest,
  parts: PartsOptions,
): Promise<PdfPart[]> {
  try {
    return await readPdfAsImages(file, parts, (image, onText) =>
      chat(req, image.slice(image.indexOf(",") + 1), onText),
    );
  } finally {
    void unload(req);
  }
}
