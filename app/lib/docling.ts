import { errorFrom } from "./http";
import { readLines } from "./streaming";
import type { PdfPart } from "./types";

export async function readPdfWithDocling(
  file: File,
  endpoint: string,
  signal: AbortSignal,
  onUpdate: (parts: PdfPart[]) => void,
): Promise<PdfPart[]> {
  const form = new FormData();
  form.append("file", file);
  const res = await fetch(`${endpoint}/docling/parse/stream`, {
    method: "POST",
    body: form,
    signal,
  });
  if (!res.ok) throw await errorFrom(res, "Docling");

  let parts: PdfPart[] = [];
  let event = "";
  for await (const line of readLines(res)) {
    if (line.startsWith("event: ")) event = line.slice(7).trim();
    if (!line.startsWith("data: ")) continue;
    const data = JSON.parse(line.slice(6));
    if (event === "error") throw new Error(`Docling: ${data.message}`);
    if (event === "progress" && parts.length === 0) {
      parts = Array.from({ length: data.total_pages }, (_, i) => ({
        from: i + 1,
        to: i + 1,
        text: "",
      }));
    }
    if (event === "page_result") {
      const text = data.markdown.trim() ? data.markdown : " ";
      parts = parts.map((part) => (part.from === data.page ? { ...part, text } : part));
      onUpdate(parts);
    }
  }
  if (parts.length === 0) throw new Error("Docling returned no pages.");
  return parts;
}
