import { NextResponse } from "next/server";

/**
 * Voyage AI and Pinecone have no API that lists models or regions. Both publish
 * the list as a Markdown table in their docs, so this route reads it from there.
 * It runs on the server because the docs sites do not allow cross-origin requests.
 */
const SOURCES = {
  voyage: {
    url: "https://docs.voyageai.com/docs/embeddings.md",
    parse: parseVoyageModels,
  },
  "pinecone-regions": {
    url: "https://docs.pinecone.io/guides/indexes/index-configuration.md",
    parse: parsePineconeRegions,
  },
};

const cellsOf = (line: string) =>
  line
    .split("|")
    .slice(1, -1)
    .map((cell) => cell.trim());

const plain = (markdown: string) =>
  markdown
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/[*`\\]/g, "")
    .trim();

const toNumber = (text: string) => Number(text.replace(/\D/g, ""));

/** The first table lists the current models. Later tables list older ones. */
function parseVoyageModels(markdown: string) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((line) => /^\|\s*`voyage-/.test(line));
  if (start < 0) return [];
  const end = lines.findIndex((line, i) => i > start && !line.startsWith("|"));
  return lines.slice(start, end < 0 ? undefined : end).map((line) => {
    const [id, contextLength, dimensions, description = ""] = cellsOf(line);
    return {
      id: plain(id),
      contextLength: toNumber(contextLength),
      dimensions: Number(dimensions.match(/\d+/)?.[0] ?? 0) || null,
      description: plain(description).split(". ")[0],
    };
  });
}

function parsePineconeRegions(markdown: string) {
  return [
    ...markdown.matchAll(/^\|\s*`(aws|gcp|azure)`\s*\|\s*`([a-z0-9-]+)`\s*(?:\(([^)]+)\))?/gm),
  ].map(([, cloud, region, place]) => ({ cloud, region, place: place ?? "" }));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ source: string }> },
) {
  const { source } = await params;
  if (!Object.hasOwn(SOURCES, source)) {
    return NextResponse.json({ message: "Unknown list" }, { status: 404 });
  }

  const { url, parse } = SOURCES[source as keyof typeof SOURCES];
  try {
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const items = parse(await res.text());
    if (items.length === 0) throw new Error("the page layout has changed");
    return NextResponse.json({ items });
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    return NextResponse.json(
      { message: `Could not read the list from ${new URL(url).host}: ${reason}` },
      { status: 502 },
    );
  }
}
