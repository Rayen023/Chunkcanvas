import type { PDFDocumentProxy } from "pdfjs-dist";
import { toDataUrl } from "./base64";
import { abortError, isAbort, messageOf, runPool } from "./http";
import type { PdfPart } from "./types";

async function withPdf<T>(
  file: File,
  read: (pdf: PDFDocumentProxy) => Promise<T>,
): Promise<T> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = `https://unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.mjs`;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  try {
    return await read(await task.promise);
  } finally {
    await task.destroy().catch(() => {});
  }
}

// Scanned pages often still carry a stray page number.
const MIN_PAGE_CHARACTERS = 5;

/** Reads the text layer of a PDF and reports the pages that have none. */
export function readPdfText(
  file: File,
  signal: AbortSignal,
): Promise<{ content: string; pageCount: number; emptyPages: number[] }> {
  return withPdf(file, async (pdf) => {
    const pages: string[] = [];
    const emptyPages: number[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      if (signal.aborted) throw abortError();
      const page = await pdf.getPage(number);
      const { items } = await page.getTextContent();
      const text = items
        .map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : "") : ""))
        .join("")
        .trim();
      if (text.replace(/\s/g, "").length < MIN_PAGE_CHARACTERS) emptyPages.push(number);
      if (text) pages.push(text);
    }
    return { content: pages.join("\n\n"), pageCount: pdf.numPages, emptyPages };
  });
}

async function renderPage(pdf: PDFDocumentProxy, number: number): Promise<string> {
  const page = await pdf.getPage(number);
  try {
    const viewport = page.getViewport({ scale: 1 });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    await page.render({ canvas, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.92),
    );
    if (!blob) throw new Error("The page could not be rendered");
    return toDataUrl(blob);
  } finally {
    page.cleanup();
  }
}

const headerOf = (part: PdfPart) =>
  part.from === part.to
    ? `--- Page ${part.from} ---`
    : `--- Pages ${part.from}-${part.to} ---`;

/** Joins the parts that were read. Failed parts are left out, so they never become chunks. */
export function partsToText(parts: PdfPart[]): string {
  return parts
    .filter((part) => !part.error && part.text.trim())
    .map((part) => `${headerOf(part)}\n${part.text.trim()}`)
    .join("\n\n");
}

/** Adds parts that were read on a retry to text the user may already have edited. */
export function insertParts(content: string, parts: PdfPart[], added: PdfPart[]): string {
  return added.reduce((text, part) => {
    const block = `${headerOf(part)}\n${part.text.trim()}`;
    const next = parts.find(
      (other) => other.from > part.to && !other.error && text.includes(headerOf(other)),
    );
    if (!next) return [text, block].filter(Boolean).join("\n\n");
    const at = text.indexOf(headerOf(next));
    return `${text.slice(0, at)}${block}\n\n${text.slice(at)}`;
  }, content);
}

export interface PartsOptions {
  /** Parts from an earlier run. Only the failed ones are read again. */
  previous: PdfPart[];
  signal: AbortSignal;
  onUpdate: (parts: PdfPart[]) => void;
}

async function readParts(
  pageCount: number,
  pagesPerRequest: number,
  concurrency: number,
  opts: PartsOptions,
  read: (part: PdfPart, onText: (text: string) => void) => Promise<string>,
): Promise<PdfPart[]> {
  let parts: PdfPart[] = opts.previous.map((part) => ({ ...part }));
  if (parts.length === 0) {
    for (let from = 1; from <= pageCount; from += pagesPerRequest) {
      parts.push({ from, to: Math.min(from + pagesPerRequest - 1, pageCount), text: "" });
    }
  }
  const pending = parts.filter((part) => !part.text);
  const set = (from: number, change: Partial<PdfPart>) => {
    parts = parts.map((part) => (part.from === from ? { ...part, ...change } : part));
    opts.onUpdate(parts);
  };

  await runPool(pending, concurrency, async (part) => {
    if (opts.signal.aborted) throw abortError();
    let lastUpdate = 0;
    try {
      const text = await read(part, (partial) => {
        if (Date.now() - lastUpdate < 200) return;
        lastUpdate = Date.now();
        set(part.from, { text: partial, error: undefined });
      });
      if (!text.trim()) throw new Error("The model returned no text.");
      set(part.from, { text, error: undefined });
    } catch (err) {
      if (isAbort(err)) throw err;
      set(part.from, { text: "", error: messageOf(err) });
    }
  });

  if (parts.every((part) => part.error)) throw new Error(parts[0].error);
  return parts;
}

/** Sends pages to a vision model as images, one page per request. */
export function readPdfAsImages(
  file: File,
  opts: PartsOptions,
  read: (image: string, onText: (text: string) => void) => Promise<string>,
): Promise<PdfPart[]> {
  return withPdf(file, (pdf) =>
    readParts(pdf.numPages, 1, 2, opts, async (part, onText) =>
      read(await renderPage(pdf, part.from), onText),
    ),
  );
}

/** Sends pages to a model as small PDF files. */
export async function readPdfAsFiles(
  file: File,
  pagesPerRequest: number,
  opts: PartsOptions,
  read: (pdf: Blob, part: PdfPart) => Promise<string>,
): Promise<PdfPart[]> {
  const { PDFDocument } = await import("pdf-lib");
  const source = await PDFDocument.load(await file.arrayBuffer());

  return readParts(source.getPageCount(), pagesPerRequest, 4, opts, async (part) => {
    const target = await PDFDocument.create();
    const numbers = Array.from(
      { length: part.to - part.from + 1 },
      (_, i) => part.from - 1 + i,
    );
    for (const page of await target.copyPages(source, numbers)) target.addPage(page);
    const bytes = await target.save();
    return read(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }), part);
  });
}
