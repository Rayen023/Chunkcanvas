import type { CloudRequest } from "./cloud";
import { readDocx, readEpub, readPptx, readText } from "./documents";
import { isCustom, isMediaKind, isModelParser, KIND_LABELS } from "./files";
import { withoutHeic } from "./heic";
import { htmlToMarkdown } from "./markdown";
import { partsToText, readPdfText, type PartsOptions } from "./pdf";
import { readTable, tableToText } from "./spreadsheet";
import {
  apiKeyOf,
  endpointOf,
  parserServer,
  parsingModelFor,
  promptFor,
  promptToSend,
  providerLabel,
  type Preferences,
} from "./store";
import type {
  CloudProvider,
  CustomId,
  DocFile,
  KeyName,
  MediaKind,
  PdfPart,
} from "./types";

type Parsed = Partial<DocFile> & { content: string };

/** What is missing before a file can be parsed, or null when it is ready. */
export function missingSetup(
  file: DocFile,
  prefs: Preferences,
): "key" | "address" | "model" | null {
  const { parser, kind } = file;
  if (!isModelParser(parser) || !isMediaKind(kind)) return null;
  if (isCustom(parser)) {
    if (!endpointOf(prefs, parser, null)) return "address";
  } else if (!parserServer(parser, kind) && !prefs.keys[parser as KeyName]) return "key";
  return parsingModelFor(prefs, parser, kind) ? null : "model";
}

async function readBuiltin(doc: DocFile, signal: AbortSignal): Promise<Parsed> {
  const { file, kind } = doc;
  switch (kind) {
    case "text":
      return { content: await readText(file) };
    case "docx":
      return { content: await readDocx(file) };
    case "slides":
      return { content: await readPptx(file) };
    case "ebook":
      return { content: await readEpub(file) };
    case "web":
      return { content: htmlToMarkdown(await readText(file), { addTitle: true }) };
    case "spreadsheet": {
      const { sheets, sheet, table } = await readTable(file, doc.sheet);
      const columns = doc.columns?.filter((name) => table.headers.includes(name));
      const kept = columns?.length ? columns : null;
      return {
        content: tableToText(table, kept),
        sheets,
        sheet,
        headers: table.headers,
        columns: kept,
      };
    }
    case "pdf":
      return readPdfText(file, signal);
    default:
      throw new Error(`${KIND_LABELS[kind]} need an AI model to be read.`);
  }
}

function cloudRequest(
  provider: CloudProvider | CustomId,
  kind: MediaKind,
  prefs: Preferences,
  signal: AbortSignal,
): CloudRequest {
  return {
    provider,
    label: providerLabel(prefs, provider),
    url: endpointOf(prefs, provider, null),
    apiKey: apiKeyOf(prefs, provider),
    model: parsingModelFor(prefs, provider, kind),
    prompt: promptToSend(prefs, provider, kind),
    signal,
  };
}

async function readPdf(
  doc: DocFile,
  prefs: Preferences,
  opts: PartsOptions,
): Promise<PdfPart[]> {
  const { file, parser } = doc;
  const prompt = promptFor(prefs, "pdf");
  const { signal } = opts;

  const readWithCloud = async (provider: CloudProvider | CustomId) => {
    const { readPdfWithCloud } = await import("./cloud");
    const request = cloudRequest(provider, "pdf", prefs, signal);
    return readPdfWithCloud(file, request, prefs.pagesPerRequest, opts);
  };

  switch (parser) {
    case "openrouter": {
      const { readPdfWithOpenRouter } = await import("./openrouter");
      const model = parsingModelFor(prefs, parser, "pdf");
      const request = { apiKey: prefs.keys.openrouter, model, prompt, signal };
      return readPdfWithOpenRouter(
        file,
        request,
        prefs.pdfEngine,
        prefs.pagesPerRequest,
        opts,
      );
    }
    case "ollama": {
      const { readPdfWithOllama } = await import("./ollama");
      const model = parsingModelFor(prefs, parser, "pdf");
      return readPdfWithOllama(
        file,
        { endpoint: prefs.servers.ollama, model, prompt, signal },
        opts,
      );
    }
    case "vllm": {
      const { readPdfWithVllm } = await import("./vllm");
      const model = parsingModelFor(prefs, parser, "pdf");
      return readPdfWithVllm(
        file,
        { endpoint: prefs.servers.vllm, model, prompt, signal },
        opts,
      );
    }
    case "gemini":
    case "openai":
    case "anthropic":
    case "mistral":
    case "huggingface":
    case "fireworks":
      return readWithCloud(parser);
    case "docling": {
      const { readPdfWithDocling } = await import("./docling");
      return readPdfWithDocling(file, prefs.servers.docling, signal, opts.onUpdate);
    }
    default:
      if (isCustom(parser)) return readWithCloud(parser);
      throw new Error(`${providerLabel(prefs, parser)} cannot read this file.`);
  }
}

async function readMedia(
  doc: DocFile,
  kind: Exclude<MediaKind, "pdf">,
  prefs: Preferences,
  signal: AbortSignal,
): Promise<string> {
  const { parser } = doc;
  if (!isModelParser(parser)) {
    throw new Error(`${providerLabel(prefs, parser)} cannot read this file.`);
  }
  const file = await withoutHeic(doc.file);
  const model = parsingModelFor(prefs, parser, kind);
  const prompt = promptToSend(prefs, parser, kind);

  if (parser === "openrouter") {
    const client = await import("./openrouter");
    const request = { apiKey: prefs.keys.openrouter, model, prompt, signal };
    if (kind === "image") return client.readImageWithOpenRouter(file, request);
    if (kind === "audio") return client.readAudioWithOpenRouter(file, request);
    return client.readVideoWithOpenRouter(file, request);
  }

  if (parser === "ollama") {
    const { readImageWithOllama } = await import("./ollama");
    return readImageWithOllama(file, {
      endpoint: prefs.servers.ollama,
      model,
      prompt,
      signal,
    });
  }

  if (parser !== "vllm") {
    const { readMediaWithCloud } = await import("./cloud");
    return readMediaWithCloud(file, kind, cloudRequest(parser, kind, prefs, signal));
  }

  const client = await import("./vllm");
  const endpoint = prefs.servers[parserServer("vllm", kind) ?? "vllm"];
  const request = { endpoint, model, prompt, signal };
  if (kind === "image") return client.readImageWithVllm(file, request);
  if (kind === "video") return client.readVideoWithVllm(file, request);
  return client.readAudioWithVllm(file, request);
}

/** Reads a file with its chosen parser. `opts.previous` retries only failed PDF pages. */
export async function parseFile(
  doc: DocFile,
  prefs: Preferences,
  opts: PartsOptions,
): Promise<Parsed> {
  if (doc.parser === "builtin") return readBuiltin(doc, opts.signal);
  if (doc.kind === "pdf") {
    const parts = await readPdf(doc, prefs, opts);
    return { content: partsToText(parts), parts, pageCount: parts.at(-1)?.to ?? 0 };
  }
  if (!isMediaKind(doc.kind)) throw new Error("This file has no AI parser.");
  return { content: await readMedia(doc, doc.kind, prefs, opts.signal) };
}
