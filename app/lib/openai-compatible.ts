import { errorFrom } from "./http";
import { readLines } from "./streaming";

/** A service that speaks OpenAI's chat and transcription formats. */
export interface CompatibleService {
  label: string;
  /** Such as "https://api.example.com/v1". */
  url: string;
  apiKey?: string;
}

export interface CompatibleRequest extends CompatibleService {
  model: string;
  prompt: string;
  signal: AbortSignal;
  /** Settings that only this service needs, such as a temperature. */
  extra?: Record<string, unknown>;
}

const authOf = ({ apiKey }: CompatibleService): Record<string, string> =>
  apiKey ? { Authorization: `Bearer ${apiKey}` } : {};

/** Asks about one attachment, and streams the reply. */
export async function streamChat(
  req: CompatibleRequest,
  attachment: unknown,
  onText?: (text: string) => void,
): Promise<string> {
  const { label } = req;
  const res = await fetch(`${req.url}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...authOf(req) },
    body: JSON.stringify({
      model: req.model,
      messages: [
        { role: "user", content: [{ type: "text", text: req.prompt }, attachment] },
      ],
      stream: true,
      ...req.extra,
    }),
    signal: req.signal,
  });
  if (!res.ok) throw await errorFrom(res, label);

  let text = "";
  for await (const line of readLines(res)) {
    if (!line.startsWith("data: ")) continue;
    const data = line.slice(6).trim();
    if (data === "[DONE]") break;
    const event = JSON.parse(data) as {
      error?: { message?: string };
      choices?: { delta?: { content?: string }; finish_reason?: string | null }[];
    };
    if (event.error) {
      throw new Error(`${label}: ${event.error.message ?? "the model failed"}`);
    }
    const choice = event.choices?.[0];
    if (choice?.finish_reason === "length") {
      throw new Error(
        label === "vLLM"
          ? "The reply was cut off. Start vLLM with a larger --max-model-len."
          : "The model's reply was cut off. Try another model.",
      );
    }
    const token = choice?.delta?.content;
    if (token) {
      text += token;
      onText?.(text);
    }
  }
  return text;
}

/** Turns speech into text. */
export async function transcribe(req: CompatibleRequest, file: File): Promise<string> {
  const form = new FormData();
  form.append("file", file);
  form.append("model", req.model);
  if (req.prompt) form.append("prompt", req.prompt);

  const res = await fetch(`${req.url}/audio/transcriptions`, {
    method: "POST",
    headers: authOf(req),
    body: form,
    signal: req.signal,
  });
  if (!res.ok) throw await errorFrom(res, req.label);
  return ((await res.json()) as { text: string }).text;
}
