import { breakPatterns, HEADING_PATTERN } from "./chunking";
import {
  ANTHROPIC_API_URL,
  ANTHROPIC_VERSION,
  COMPATIBLE_URLS,
  GEMINI_API_URL,
} from "./cloud";
import {
  AUDIO_MIME,
  IMAGE_MIME,
  LOCAL_CHROMA,
  OPENROUTER_API_URL,
  VIDEO_MIME,
} from "./constants";
import { WORD_STYLES } from "./documents";
import {
  extensionOf,
  EXTENSIONS,
  isCustom,
  isMediaKind,
  isModelParser,
  readsPdfFiles,
  SOURCE_SEPARATOR,
} from "./files";
import {
  embeddingServer,
  endpointOf,
  parserServer,
  parsingModelFor,
  promptToSend,
  providerLabel,
  type AppState,
} from "./store";
import type { CustomId, DocFile, MediaKind, ParserId } from "./types";

/**
 * One step, or all of them. Each step reads what the step before it writes:
 * texts/*.md, then chunks.json, then embeddings.json.
 */
export type ScriptScope = "read" | "chunk" | "embed" | "upload" | "all";

type Value = string | number | boolean | null | Value[] | { [key: string]: Value };

/** Writes a value as Python source. */
function python(value: Value, indent = ""): string {
  if (value === null) return "None";
  if (value === true) return "True";
  if (value === false) return "False";
  if (typeof value === "string") {
    const isBlock = value.includes("\n") && !/["\\\r]/.test(value);
    return isBlock ? `"""${value}"""` : JSON.stringify(value);
  }
  if (typeof value === "number") return String(value);

  const inner = `${indent}    `;
  const [open, close, items] = Array.isArray(value)
    ? ["[", "]", value.map((item) => python(item, inner))]
    : [
        "{",
        "}",
        Object.entries(value).map(
          ([key, item]) => `${JSON.stringify(key)}: ${python(item, inner)}`,
        ),
      ];
  if (items.length === 0) return open + close;
  const line = open + items.join(", ") + close;
  if (line.length < 80 && !line.includes("\n")) return line;
  return `${open}\n${items.map((item) => `${inner}${item},\n`).join("")}${indent}${close}`;
}

const KEY_VARIABLES = {
  openrouter: "OPENROUTER_API_KEY",
  gemini: "GEMINI_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  mistral: "MISTRAL_API_KEY",
  huggingface: "HF_TOKEN",
  fireworks: "FIREWORKS_API_KEY",
  voyage: "VOYAGE_API_KEY",
  cohere: "COHERE_API_KEY",
  pinecone: "PINECONE_API_KEY",
  chroma: "CHROMA_API_KEY",
  mongodb: "MONGODB_URI",
};

type ScriptKey = keyof typeof KEY_VARIABLES;

/** Where a script finds the key of a custom service, such as "CUSTOM_LM_STUDIO_API_KEY". */
function customVariable(state: AppState, provider: CustomId): string {
  const nameOf = (id: string) => {
    const label = providerLabel(state, id as CustomId);
    return label
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_|_$/g, "");
  };
  const name = nameOf(provider);
  const same = state.customServices.filter(({ id }) => nameOf(id) === name);
  const number = same.findIndex(({ id }) => id === provider);
  return ["CUSTOM", name, number > 0 && number + 1, "API_KEY"].filter(Boolean).join("_");
}

/** The parser used for most files of each AI-readable kind. */
function parsersInUse(files: DocFile[]): Partial<Record<MediaKind, ParserId>> {
  const counts = new Map<string, number>();
  const result: Partial<Record<MediaKind, ParserId>> = {};
  for (const { kind, parser } of files) {
    if (!isMediaKind(kind)) continue;
    const count = (counts.get(`${kind}:${parser}`) ?? 0) + 1;
    counts.set(`${kind}:${parser}`, count);
    const best = result[kind];
    if (!best || count > (counts.get(`${kind}:${best}`) ?? 0)) result[kind] = parser;
  }
  return result;
}

/** Writes a Python script that repeats the current setup on other files. */
export function generateScript(
  state: AppState,
  scope: ScriptScope,
): Record<string, string> {
  const { embedding, chunking, database, files } = state;
  const parsers = parsersInUse(files);
  const inUse = new Set(Object.values(parsers));
  const includes = (step: ScriptScope) => scope === "all" || scope === step;
  const reads = includes("read");
  const splits = includes("chunk");
  const embeds = includes("embed");
  const uploads = includes("upload");
  const server = embeddingServer(embedding.provider);

  const readers: Record<string, Value> = {};
  for (const [name, parser] of Object.entries(parsers)) {
    if (parser === "builtin") continue;
    const kind = name as MediaKind;
    const address = parserServer(parser, kind);
    const endpoint = endpointOf(state, parser, address);
    readers[kind] = {
      parser: isCustom(parser) ? "custom" : parser,
      ...(isCustom(parser) && { key: customVariable(state, parser) }),
      ...(endpoint && { server: endpoint }),
      ...(isModelParser(parser) && {
        model: parsingModelFor(state, parser, kind),
        prompt: promptToSend(state, parser, kind),
      }),
      ...(kind === "pdf" &&
        readsPdfFiles(parser) && { pages_per_request: state.pagesPerRequest }),
      ...(kind === "pdf" && parser === "openrouter" && { engine: state.pdfEngine }),
    };
  }

  const tables: Record<string, Value> = {};
  for (const { file, sheet, columns } of files.filter((f) => f.kind === "spreadsheet")) {
    tables[file.name] = {
      sheet: extensionOf(file.name) === "xlsx" ? sheet : "",
      columns,
    };
  }

  const databases: Record<AppState["database"], Record<string, Value>> = {
    pinecone: { ...state.pinecone },
    chroma: {
      ...state.chroma,
      ...(state.chroma.mode === "local" && LOCAL_CHROMA),
      server: state.servers.chroma,
    },
    mongodb: { ...state.mongodb },
    faiss: { ...state.faiss, server: state.servers.faiss },
  };

  const variables = new Set<string>();
  /** A local server needs no key, and a custom service may not either. */
  const addKey = (provider: ParserId | AppState["embedding"]["provider"]) => {
    if (isCustom(provider)) variables.add(customVariable(state, provider));
    else if (provider in KEY_VARIABLES)
      variables.add(KEY_VARIABLES[provider as ScriptKey]);
  };
  if (reads) for (const parser of inUse) addKey(parser);
  if (embeds) addKey(embedding.provider);
  if (uploads && database !== "faiss") {
    if (database !== "chroma" || state.chroma.mode === "cloud") {
      variables.add(KEY_VARIABLES[database]);
    }
  }

  const usesModels = reads && [...inUse].some((parser) => parser !== "builtin");
  const usesHttp = embeds || uploads || usesModels;
  const readsPdf = reads && "pdf" in parsers;
  const dependencies = [
    ...(reads ? ["beautifulsoup4", "html5lib", "mammoth", "openpyxl"] : []),
    ...(splits || embeds ? ["tiktoken"] : []),
    ...(usesHttp ? ["httpx", "python-dotenv"] : []),
    ...(readsPdf && parsers.pdf && readsPdfFiles(parsers.pdf) ? ["pypdf"] : []),
    ...(readsPdf &&
    parsers.pdf &&
    !readsPdfFiles(parsers.pdf) &&
    parsers.pdf !== "docling"
      ? ["pillow", "pypdfium2"]
      : []),
    ...(reads && "image" in parsers ? ["pillow-heif"] : []),
    ...(uploads && database === "mongodb" ? ["pymongo[srv]"] : []),
  ].toSorted();

  const settings = [
    ...(usesModels ? [`READERS = ${python(readers)}`] : []),
    ...(reads ? [`TABLES = ${python(tables)}`] : []),
    ...(splits
      ? [
          `CHUNK_SIZE = ${chunking.size}`,
          "LIMIT = CHUNK_SIZE - 2  # Trimming can add a token or two.",
          `CHUNK_OVERLAP = ${Math.min(chunking.overlap, Math.floor(chunking.size / 2))}`,
          `BREAK_PATTERNS = ${python(breakPatterns(chunking))}`,
          `MERGE_DOCUMENTS = ${python(chunking.merge)}`,
        ]
      : []),
    ...(embeds
      ? [
          `EMBEDDING = ${python({
            provider: isCustom(embedding.provider) ? "custom" : embedding.provider,
            ...(isCustom(embedding.provider) && {
              key: customVariable(state, embedding.provider),
            }),
            model: embedding.models[embedding.provider],
            dimensions: embedding.dimensions,
            server: endpointOf(state, embedding.provider, server),
          })}`,
        ]
      : []),
    ...(uploads ? [`DATABASE = ${python(databases[database])}`] : []),
  ].join("\n");

  const readsPdfText = readsPdf && parsers.pdf === "builtin";
  const body = [
    `# Settings from ChunkCanvas\n\n${settings}`,
    ...(usesHttp ? [HTTP] : []),
    ...(usesModels || embeds ? [SERVICES] : []),
    ...(splits || embeds ? [TOKENS] : []),
    ...(splits ? [CHUNKING] : []),
    ...(reads ? [READING, MARKDOWN, DOCUMENTS] : []),
    ...(readsPdfText ? [PDF_TEXT] : []),
    ...(usesModels ? [media([...inUse])] : []),
    ...(reads ? [readFile(usesModels, readsPdfText)] : []),
    ...(embeds ? [EMBEDDING] : []),
    ...(uploads && (database === "pinecone" || database === "chroma")
      ? [FIRST_SOURCE]
      : []),
    ...(uploads ? [UPLOADS[database]] : []),
    ...(scope === "read" || scope === "upload" ? [] : [SAVE]),
    ...(scope === "embed" || scope === "upload" ? [LOAD] : []),
    MAINS[scope],
    start(usesHttp),
  ]
    .map((part) => part.trim())
    .join("\n\n\n");
  const script = `${header(scope, dependencies, body, usesHttp)}\n\n\n${body}`;

  const env = [...variables]
    .map((variable) => {
      const isOptional = variable.startsWith("CUSTOM_");
      const note = isOptional ? "# Leave this empty if the service needs no key.\n" : "";
      return `${note}${variable}=\n`;
    })
    .join("");
  return {
    [`${SCRIPTS[scope].name}.py`]: `${script}\n`,
    ...(env && { ".env": env }),
  };
}

const SCRIPTS: Record<ScriptScope, { name: string; example: string; result: string }> = {
  read: {
    name: "read",
    example: "report.pdf notes.md",
    result: "The text of each file is written to the texts folder.",
  },
  chunk: {
    name: "chunk",
    example: "texts/*.md",
    result: "The result is written to chunks.json.",
  },
  embed: {
    name: "embed",
    example: "chunks.json",
    result: "The result is written to embeddings.json.",
  },
  upload: {
    name: "upload",
    example: "embeddings.json",
    result: "This takes a file made by embed.py or downloaded from ChunkCanvas.",
  },
  all: {
    name: "pipeline",
    example: "report.pdf notes.md",
    result: "The result is uploaded, and also written to embeddings.json.",
  },
};

/** Each import, and what the code contains when it needs it. */
const STANDARD_IMPORTS = [
  ["import base64", "base64."],
  ["import csv", "csv."],
  ["import io", "io."],
  ["import json", "json."],
  ["import os", "os."],
  ["import re", "re."],
  ["import sys", "sys."],
  ["import time", "time."],
  ["import zipfile", "zipfile."],
  ["from concurrent.futures import ThreadPoolExecutor", "ThreadPoolExecutor("],
  ["from datetime import datetime", "datetime)"],
  ["from pathlib import Path", "Path("],
  ["from posixpath import dirname, normpath", "normpath("],
  ["from posixpath import join as join_path", "join_path("],
  ["from urllib.parse import unquote", "unquote("],
  ["from xml.etree import ElementTree", "ElementTree."],
];
const INSTALLED_IMPORTS = [
  ["import httpx", "httpx."],
  ["import tiktoken", "tiktoken."],
  ["from bs4 import BeautifulSoup, NavigableString, Tag", "BeautifulSoup("],
];

function header(
  scope: ScriptScope,
  dependencies: string[],
  body: string,
  usesKeys: boolean,
): string {
  const { name, example, result } = SCRIPTS[scope];
  const isUsed = ([, use]: string[]) =>
    new RegExp(`(?<![\\w.])${use.replace(/[.()]/g, "\\$&")}`).test(body);
  const linesOf = (imports: string[][]) => imports.filter(isUsed).map(([line]) => line);
  const installed = [
    ...linesOf(INSTALLED_IMPORTS),
    ...(usesKeys ? ["from dotenv import load_dotenv", "", "load_dotenv()"] : []),
  ];

  return `
# /// script
# requires-python = ">=3.11"
# dependencies = [
${dependencies.map((dependency) => `#     "${dependency}",`).join("\n")}
# ]
# ///
"""Made by ChunkCanvas.

${usesKeys ? "Fill in .env if there is one, then run:" : "Run:"}
    uv run ${name}.py ${example}

${result}
"""

${linesOf(STANDARD_IMPORTS).join("\n")}

${installed.join("\n")}
`.trim();
}

const HTTP = String.raw`
class Failed(Exception):
    """A service refused a request or could not do the work."""


def post(url, body, headers=None, attempts=3):
    """POST JSON, and try again when the service is busy or failing."""
    for attempt in range(attempts):
        last = attempt == attempts - 1
        try:
            response = httpx.post(url, json=body, headers=headers, timeout=600)
        except httpx.TransportError as error:
            # A timed out job may still be running, and could be billed twice.
            if last or isinstance(error, httpx.ReadTimeout):
                raise Failed(f"{url} could not be reached: {error!r}") from error
        else:
            if response.is_success:
                return response.json()
            if last or (response.status_code != 429 and response.status_code < 500):
                raise Failed(f"{url} answered {response.status_code}: {response.text[:300]}")
        time.sleep(2 * 2**attempt)


def secret(variable):
    return os.environ.get(variable) or sys.exit(f"Set {variable} in .env first.")


def bearer(variable):
    return {"Authorization": f"Bearer {secret(variable)}"}
`;

const SERVICES = String.raw`
SERVICES = ${python(
  Object.fromEntries(
    Object.entries({ openrouter: OPENROUTER_API_URL, ...COMPATIBLE_URLS }).map(
      ([name, url]) => [name, [url, KEY_VARIABLES[name as ScriptKey]]],
    ),
  ),
)}


def service(name, server, variable=None):
    """Where an OpenAI-compatible service is, and the headers it needs."""
    if name == "vllm":
        return f"{server}/v1", {}
    if name == "custom":
        return server, bearer(variable) if os.environ.get(variable) else {}
    url, variable = SERVICES[name]
    return url, bearer(variable)
`;

const TOKENS = String.raw`
ENCODER = tiktoken.get_encoding("o200k_base")


def count_tokens(text):
    parts = (text[i : i + 4000] for i in range(0, len(text), 4000))
    return sum(len(ENCODER.encode(part, disallowed_special=())) for part in parts)
`;

const CHUNKING = String.raw`
# Splitting. This gives the same chunks as the app.

HEADING = re.compile(r"${HEADING_PATTERN}")


def cut(text, pattern):
    parts, start = [], 0
    for match in re.finditer(pattern, text):
        if start < match.end() < len(text):
            parts.append(text[start : match.end()])
            start = match.end()
    return [*parts, text[start:]]


def atomize(text, patterns, limit):
    """Split into (text, tokens) pieces, at the largest break point that works."""
    tokens = count_tokens(text)
    if tokens <= limit or len(text) <= 1:
        return [(text, tokens)]
    for i, pattern in enumerate(patterns):
        parts = cut(text, pattern)
        if len(parts) > 1:
            return [p for part in parts for p in atomize(part, patterns[i + 1 :], limit)]
    middle = len(text) // 2
    return atomize(text[:middle], [], limit) + atomize(text[middle:], [], limit)


def is_heading(text):
    lines = [line for line in text.split("\n") if line.strip()]
    return bool(lines) and all(HEADING.match(line) for line in lines)


def total(pieces):
    return sum(tokens for _, tokens in pieces)


def join(pieces):
    return "".join(text for text, _ in pieces)


def tail_of(text):
    tail = []
    if CHUNK_OVERLAP > 0:
        for piece in reversed(atomize(text, BREAK_PATTERNS, CHUNK_OVERLAP)):
            if total(tail) + piece[1] > CHUNK_OVERLAP:
                break
            tail.insert(0, piece)
    return tail


def split_text(text):
    return [chunk for _, chunk in split_spans(text)]


def split_spans(text):
    """Split into (start, chunk) pairs, where start is the position in the text."""
    queue = atomize(text, BREAK_PATTERNS, LIMIT)[::-1]
    chunks, current, added, taken = [], [], 0, 0

    def add(chunk, end):
        if chunk.strip():
            chunks.append((end - len(chunk.lstrip()), chunk.strip()))

    while queue:
        piece = queue.pop()
        if total(current) + piece[1] <= LIMIT:
            current.append(piece)
            taken += len(piece[0])
            added += 1
            continue

        headings = []
        while added > 0 and is_heading(current[-1][0]):
            headings.insert(0, current.pop())
            added -= 1

        if added > 0:
            chunk = join(current)
            add(chunk, taken - len(join(headings)))
            starts_section = headings or is_heading(piece[0].lstrip().split("\n")[0])
            current = headings if starts_section else tail_of(chunk)
            added = len(headings)
            queue.append(piece)
            continue

        room = LIMIT - total(headings)
        if headings and room >= LIMIT / 4:
            current, added = headings, len(headings)
            queue.extend(atomize(piece[0], BREAK_PATTERNS, room)[::-1])
        else:
            if headings:
                add(join(headings), taken)
            current = []
            queue.append(piece)
    if added > 0:
        add(join(current), taken)
    return chunks


def split_file(name, text):
    """Each row of a table is its own chunk."""
    is_table = name.lower().endswith((".xlsx", ".csv", ".tsv"))
    parts = re.split(r"\n{2,}", text) if is_table else [text]
    return [chunk for part in parts for chunk in split_text(part)]


def split_merged(texts):
    """Split all documents as one text. A chunk can span the end of one and the next."""
    whole, places, chunks = "", [], []
    for name, text in texts.items():
        if text.strip():
            whole += "\n\n" if whole else ""
            places.append((name, len(whole), len(whole) + len(text.strip())))
            whole += text.strip()
    for index, (start, part) in enumerate(split_spans(whole)):
        end = start + len(part)
        names = [name for name, first, last in places if first < end and last > start]
        source = "${SOURCE_SEPARATOR}".join(names)
        chunk = {"source_file": source, "chunk_index": index, "text": part}
        chunks.append({"index": index} | chunk)
    print(f"{len(places)} documents merged: {len(chunks)} chunks")
    return chunks or sys.exit("No text was found.")


def split_files(texts):
    if MERGE_DOCUMENTS:
        return split_merged(texts)
    chunks = []
    for name, text in texts.items():
        parts = split_file(name, text)
        print(f"{name}: {len(parts)} chunks")
        for index, part in enumerate(parts):
            chunk = {"source_file": name, "chunk_index": index, "text": part}
            chunks.append({"index": len(chunks)} | chunk)
    return chunks or sys.exit("No text was found.")
`;

const READING = String.raw`
# Reading

TEXT_TYPES = ${python(EXTENSIONS.text)}


def read_text(path):
    """Read UTF-8, UTF-16, or the older Windows encoding that Excel and Word still write."""
    data = path.read_bytes()
    if data[:2] in (b"\xff\xfe", b"\xfe\xff"):
        text = data.decode("utf-16")
    else:
        try:
            text = data.decode("utf-8-sig")
        except UnicodeDecodeError:
            text = data.decode("cp1252", errors="replace")
    return re.sub(r"\r\n?", "\n", text)


def cell_text(value):
    if value is None:
        return ""
    if isinstance(value, bool):
        return str(value).lower()
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, datetime):
        at_midnight = value.time() == datetime.min.time()
        return value.date().isoformat() if at_midnight else value.isoformat()
    return str(value)


def read_rows(path, sheet):
    if path.suffix.lower() != ".xlsx":
        text = read_text(path)
        first_line = text.split("\n", 1)[0]
        is_tsv = path.suffix.lower() == ".tsv"
        delimiter = "\t" if is_tsv else max(",;\t", key=first_line.count)
        return list(csv.reader(io.StringIO(text), delimiter=delimiter))
    import openpyxl

    book = openpyxl.load_workbook(path, data_only=True)
    worksheet = book[sheet] if sheet in book.sheetnames else book.worksheets[0]
    return [[cell_text(value) for value in row] for row in worksheet.values]


def read_table(path):
    """Write each row as "Column: value" lines."""
    options = TABLES.get(path.name) or next(iter(TABLES.values()), {})
    rows = [r for r in read_rows(path, options.get("sheet")) if any(v.strip() for v in r)]
    if not rows:
        return ""
    headers = []
    for i in range(max(map(len, rows))):
        name = (rows[0][i].strip() if i < len(rows[0]) else "") or f"Column {i + 1}"
        headers.append(f"{name} ({i + 1})" if name in headers else name)
    columns = set(options.get("columns") or headers) & set(headers) or set(headers)
    texts = []
    for row in rows[1:]:
        cells = [(h, re.sub(r"\s*\n\s*", " ", v.strip())) for h, v in zip(headers, row)]
        texts.append("\n".join(f"{h}: {v}" for h, v in cells if v and h in columns))
    return "\n\n".join(filter(None, texts))
`;

const MARKDOWN = String.raw`
# Converting HTML to Markdown

SKIPPED = set(
    "audio button canvas iframe nav noscript object script select style svg template"
    " textarea video".split()
)
BLOCKS = set(
    "address article aside blockquote body caption center dd details dialog div dl dt"
    " fieldset figcaption figure footer form header hr legend main p section summary table"
    " tbody td tfoot th thead tr".split()
)


def is_skipped(element):
    return element.name in SKIPPED or element.has_attr("hidden")


def tidy(text):
    text = re.sub(r"[\u00ad\u200b\ufeff]", "", text)
    text = re.sub(r" ?\n ?", "\n", re.sub(r" +", " ", text))
    return re.sub(r"\n{3,}", "\n\n", text).strip(" \n")


def children_of(element):
    return [child for child in element.children if isinstance(child, Tag)]


def blocks_of(parent):
    """The text inside an element, one block per paragraph, list, or table."""
    blocks, line = [], []

    def add(text):
        if text:
            blocks.append(text)

    def end_line():
        add(tidy("".join(line)))
        line.clear()

    def walk(node):
        for child in node.children:
            if isinstance(child, Tag):
                visit(child)
            elif type(child) is NavigableString:
                line.append(re.sub(r"[ \t\r\n\f\u00a0]+", " ", child))

    def visit(element):
        tag = element.name
        if is_skipped(element):
            return
        if tag == "br":
            line.append("\n")
        elif tag == "img":
            if label := tidy(re.sub(r"\s+", " ", element.get("alt", ""))):
                line.append(f" [Image: {label}] ")
        elif tag == "input":
            if element.get("type") == "checkbox":
                line.append("[x] " if element.has_attr("checked") else "[ ] ")
        elif re.fullmatch(r"h[1-6]", tag):
            end_line()
            title = " ".join(blocks_of(element)).replace("\n", " ")
            add(title and "#" * int(tag[1]) + " " + title)
        elif tag == "pre":
            end_line()
            code = element.get_text().lstrip("\n").rstrip(" \n")
            fence = "\x60" * 3
            add(code and f"{fence}\n{code}\n{fence}")
        elif tag in ("ul", "ol"):
            end_line()
            add(list_text(element))
        elif tag == "table" and is_data_table(element):
            end_line()
            captions = [c for c in children_of(element) if c.name == "caption"]
            add("\n".join(blocks_of(captions[0])) if captions else "")
            add(table_to_markdown(grid_of(element)))
        elif tag in BLOCKS:
            end_line()
            walk(element)
            end_line()
        else:
            walk(element)

    walk(parent)
    end_line()
    return blocks


def whole_number(text):
    match = re.match(r"\s*([+-]?\d+)", text or "")
    return int(match[1]) if match else 0


def list_text(element):
    items, number = [], whole_number(element.get("start")) or 1
    for child in children_of(element):
        if is_skipped(child):
            continue
        if child.name in ("ul", "ol"):
            if nested := list_text(child):
                items.append("  " + nested.replace("\n", "\n  "))
            continue
        text = "\n".join(blocks_of(child))
        if not text:
            continue
        marker = f"{number}. " if element.name == "ol" else "- "
        number += 1
        items.append(marker + text.replace("\n", "\n" + " " * len(marker)))
    return "\n".join(items)


def rows_of(table):
    return [row for row in table.find_all("tr") if row.find_parent("table") is table]


def cells_of(row):
    return [cell for cell in children_of(row) if cell.name in ("td", "th")]


def is_data_table(table):
    """Tables with one column, or with tables inside, are there for layout."""
    return not table.find("table") and any(len(cells_of(r)) > 1 for r in rows_of(table))


def grid_of(table):
    """Lay out the cells. A merged cell is repeated, so every row makes sense alone."""
    rows = rows_of(table)
    grid = [{} for _ in rows]
    for top, row in enumerate(rows):
        left = 0
        for cell in cells_of(row):
            while left in grid[top]:
                left += 1
            text = " ".join(blocks_of(cell))
            height, width = (
                min(max(whole_number(cell.get(name)) or 1, 1), 100)
                for name in ("rowspan", "colspan")
            )
            for cells in grid[top : top + height]:
                cells.update(dict.fromkeys(range(left, left + width), text))
            left += width
    return [[r.get(i, "") for i in range(max(r, default=-1) + 1)] for r in grid]


def table_to_markdown(rows):
    width = max(map(len, rows), default=0)
    lines = []
    for row in rows:
        cells = [c.replace("\n", " ").replace("|", "\\|") for c in row]
        cells += [""] * (width - len(cells))
        if any(cells):
            lines.append(f"| {' | '.join(cells)} |")
    if lines:
        lines.insert(1, "|" + " --- |" * width)
    return "\n".join(lines)


def html_to_markdown(html, add_title=False):
    page = BeautifulSoup(html, "html5lib")
    main = page.find("main")
    blocks = (blocks_of(main) if main else []) or blocks_of(page.body)
    title = page.find("title")
    title = tidy(re.sub(r"\s+", " ", title.get_text())) if title else ""
    if add_title and title and not any(block.startswith("# ") for block in blocks):
        blocks.insert(0, f"# {title}")
    return "\n\n".join(blocks)
`;

const DOCUMENTS = String.raw`
# Word, PowerPoint, and e-books

WORD_STYLES = """
${WORD_STYLES.join("\n")}
"""


def read_docx(path):
    import mammoth

    no_data = mammoth.images.img_element(lambda image: {"src": ""})
    with path.open("rb") as file:
        result = mammoth.convert_to_html(file, style_map=WORD_STYLES, convert_image=no_data)
    return html_to_markdown(re.sub(r'<a href="#[^"]*note-ref-[^"]*">↑</a>', "", result.value))


def read_xml(archive, path):
    if path in archive.namelist() and (data := archive.read(path)):
        return ElementTree.fromstring(data)


def all_of(parent, name):
    return parent.findall(f".//{{*}}{name}")


def first_of(parent, name):
    return None if parent is None else parent.find(f".//{{*}}{name}")


def local_name(element):
    return element.tag.rpartition("}")[2]


def link_of(element, name):
    """The value of a namespaced attribute, such as r:id."""
    attributes = {} if element is None else element.attrib
    return next((v for k, v in attributes.items() if k.endswith("}" + name)), None)


def resolve_path(base, link):
    path = unquote(link.partition("#")[0])
    return normpath(join_path("/", dirname(base), path)).lstrip("/")


def links_of(archive, path):
    folder, _, name = path.rpartition("/")
    root = read_xml(archive, f"{folder}/_rels/{name}.rels")
    return {
        link.get("Id"): (link.get("Type").split("/")[-1], resolve_path(path, link.get("Target")))
        for link in ([] if root is None else all_of(root, "Relationship"))
        if link.get("TargetMode") != "External"
    }


def slide_lines(shape, is_list):
    """The paragraphs in a shape, one per line."""
    lines = []
    for paragraph in all_of(shape, "p"):
        text = ""
        for node in paragraph:
            if local_name(node) == "br":
                text += " "
            elif local_name(node) in ("r", "fld"):
                run = first_of(node, "t")
                text += (run.text or "") if run is not None else ""
        text = re.sub(r"[ \t\r\n\v\u00a0]+", " ", text).strip(" ")
        if not text:
            continue
        style = paragraph.find("{*}pPr")
        marks = {local_name(node) for node in ([] if style is None else style)}
        is_item = marks & {"buChar", "buAutoNum"} or (is_list and "buNone" not in marks)
        level = int(style.get("lvl", 0)) if style is not None else 0
        lines.append("  " * level + "- " + text if is_item else text)
    return "\n".join(lines)


def slide_table(table):
    grid = []
    for row in all_of(table, "tr"):
        cells = []
        for i, cell in enumerate(all_of(row, "tc")):
            if cell.get("hMerge") in ("1", "true"):
                cells.append(cells[i - 1] if i else "")
            elif cell.get("vMerge") in ("1", "true"):
                cells.append(grid[-1][i] if grid and i < len(grid[-1]) else "")
            else:
                cells.append(slide_lines(cell, False))
        grid.append(cells)
    return table_to_markdown(grid)


def read_shapes(archive, links, parent):
    """Yield (is_title, text) for everything on a slide."""
    for shape in parent:
        kind = local_name(shape)
        placeholder = first_of(shape, "ph")
        type_ = None if placeholder is None else placeholder.get("type", "body")
        if kind == "grpSp":
            yield from read_shapes(archive, links, shape)
        elif kind == "AlternateContent" and len(shape):
            # The other branch repeats the same content for older versions.
            yield from read_shapes(archive, links, shape[0])
        elif kind == "sp" and type_ not in ("dt", "ftr", "sldNum"):
            text = slide_lines(shape, type_ in ("body", "obj"))
            yield type_ in ("title", "ctrTitle"), text
        elif kind == "pic":
            label = first_of(shape, "cNvPr")
            label = "" if label is None else re.sub(r"\s+", " ", label.get("descr", "")).strip()
            yield False, label and f"[Image: {label}]"
        elif kind == "graphicFrame":
            if (table := first_of(shape, "tbl")) is not None:
                yield False, slide_table(table)
            diagram = links.get(link_of(first_of(shape, "relIds"), "dm"))
            data = read_xml(archive, diagram[1]) if diagram else None
            points = [] if data is None else all_of(data, "pt")
            points = [p for p in points if p.get("type", "node") in ("node", "asst")]
            yield False, "\n".join(filter(None, (slide_lines(p, True) for p in points)))


def read_slide(archive, path, number):
    links = links_of(archive, path)
    blocks, title = [], ""
    shapes = first_of(read_xml(archive, path), "spTree")
    for is_title, text in read_shapes(archive, links, [] if shapes is None else shapes):
        if is_title and not title:
            title = text.replace("\n", " ")
        else:
            blocks.append(text)

    notes_path = next((path for type_, path in links.values() if type_ == "notesSlide"), None)
    notes = read_xml(archive, notes_path) if notes_path else None
    for shape in [] if notes is None else all_of(notes, "sp"):
        placeholder = first_of(shape, "ph")
        if placeholder is not None and placeholder.get("type") == "body":
            text = slide_lines(shape, False)
            blocks.append(text and f"Speaker notes:\n{text}")

    heading = f"# Slide {number}: {title}" if title else f"# Slide {number}"
    return "\n\n".join([heading, *filter(None, blocks)])


def read_pptx(path):
    with zipfile.ZipFile(path) as archive:
        presentation = "ppt/presentation.xml"
        links = links_of(archive, presentation)
        ids = [link_of(s, "id") for s in all_of(read_xml(archive, presentation), "sldId")]
        paths = [links[id_][1] for id_ in ids if id_ in links]
        slides = [read_slide(archive, slide, i) for i, slide in enumerate(paths, 1)]
    # A deck of pictures has only slide numbers, which is no text to search.
    has_text = any(not re.fullmatch(r"# Slide \d+", slide) for slide in slides)
    return "\n\n".join(slides) if has_text else ""


VOID_TAGS = set("area base br col embed hr img input link meta source track wbr".split())


def close_tag(match):
    """E-books may write <a/>, which HTML reads as a tag that is never closed."""
    name, attributes = match.groups()
    return match[0] if name.lower() in VOID_TAGS else f"<{name}{attributes}></{name}>"


def read_epub(path):
    chapters = []
    with zipfile.ZipFile(path) as archive:
        container = read_xml(archive, "META-INF/container.xml")
        package = first_of(container, "rootfile").get("full-path")
        book = read_xml(archive, package)
        encryption = read_xml(archive, "META-INF/encryption.xml")
        references = [] if encryption is None else all_of(encryption, "CipherReference")
        locked = {resolve_path("", reference.get("URI")) for reference in references}
        items = {item.get("id"): item for item in all_of(book, "item")}
        for entry in all_of(book, "itemref"):
            item = items.get(entry.get("idref"))
            if item is None or "nav" in item.get("properties", "").split():
                continue
            chapter = resolve_path(package, item.get("href"))
            if chapter in locked:
                sys.exit(f"{path.name} is copy protected and cannot be read.")
            if chapter in archive.namelist():
                html = archive.read(chapter).decode("utf-8", errors="replace")
                html = re.sub(r"(?i)<([a-z][\w:-]*)([^<>]*)/>", close_tag, html)
                chapters.append(html_to_markdown(html))
    return "\n\n".join(filter(None, chapters))
`;

const PDF_TEXT = String.raw`
def read_pdf_text(path):
    import pypdfium2

    with pypdfium2.PdfDocument(path) as pdf:
        pages = [page.get_textpage().get_text_bounded().strip() for page in pdf]
    return "\n\n".join(page.replace("\r\n", "\n") for page in pages if page)
`;

/** Only the functions for the services in use are written to the script. */
const ASK_DIRECTLY = {
  gemini: String.raw`
def ask_gemini(reader, data, mime, prompt):
    file = {"inlineData": {"mimeType": mime, "data": encode(data)}}
    body = {"contents": [{"role": "user", "parts": [file, {"text": prompt}]}]}
    answer = post(
        f"${GEMINI_API_URL}/models/{reader['model']}:generateContent",
        body,
        {"x-goog-api-key": secret("GEMINI_API_KEY")},
    )
    reply = (answer.get("candidates") or [{}])[0]
    if reply.get("finishReason") != "STOP":
        reason = reply.get("finishReason") or answer.get("promptFeedback")
        raise Failed(f"incomplete reply: {reason}")
    parts = reply.get("content", {}).get("parts", [])
    return "".join(part.get("text", "") for part in parts if not part.get("thought"))
`,
  openai: String.raw`
def ask_openai(reader, data, mime, prompt):
    url = f"data:{mime};base64,{encode(data)}"
    file = {"type": "input_image", "image_url": url}
    if mime == "application/pdf":
        file = {"type": "input_file", "filename": "pages.pdf", "file_data": url}
    content = [file, {"type": "input_text", "text": prompt}]
    body = {"model": reader["model"], "store": False}
    body["input"] = [{"role": "user", "content": content}]
    answer = post("${COMPATIBLE_URLS.openai}/responses", body, bearer("OPENAI_API_KEY"))
    if answer.get("status") == "incomplete":
        raise Failed(f"incomplete reply: {answer.get('incomplete_details')}")
    parts = [part for item in answer["output"] for part in item.get("content") or []]
    if any(part["type"] == "refusal" for part in parts):
        raise Failed("the model refused to read this")
    return "".join(part["text"] for part in parts if part["type"] == "output_text")
`,
  anthropic: String.raw`
def ask_anthropic(reader, data, mime, prompt):
    source = {"type": "base64", "media_type": mime, "data": encode(data)}
    file = {"type": "document" if mime == "application/pdf" else "image", "source": source}
    content = [file, {"type": "text", "text": prompt}]
    body = {"model": reader["model"], "max_tokens": 20_000}
    body["messages"] = [{"role": "user", "content": content}]
    headers = {"x-api-key": secret("ANTHROPIC_API_KEY")}
    headers["anthropic-version"] = "${ANTHROPIC_VERSION}"
    answer = post("${ANTHROPIC_API_URL}/messages", body, headers)
    if answer["stop_reason"] != "end_turn":
        raise Failed(f"incomplete reply: {answer['stop_reason']}")
    return "".join(part["text"] for part in answer["content"] if part["type"] == "text")
`,
  mistral: String.raw`
def ask_mistral(reader, data, mime, prompt):
    """Mistral's OCR models return each page as Markdown, and take no prompt."""
    kind = "document_url" if mime == "application/pdf" else "image_url"
    document = {"type": kind, kind: f"data:{mime};base64,{encode(data)}"}
    body = {"model": reader["model"], "document": document}
    answer = post("${COMPATIBLE_URLS.mistral}/ocr", body, bearer("MISTRAL_API_KEY"))
    # Pictures come back as links to images that are not part of the reply.
    pages = [re.sub(r"!\[[^\]]*\]\(img-[^)]*\)", "", p["markdown"]) for p in answer["pages"]]
    return "\n\n".join(page.strip() for page in pages)
`,
};

function media(inUse: ParserId[]): string {
  const asked = (Object.keys(ASK_DIRECTLY) as (keyof typeof ASK_DIRECTLY)[]).filter(
    (name) => inUse.includes(name),
  );
  const functions = asked.map((name) => ASK_DIRECTLY[name].trim()).join("\n\n\n");
  return String.raw`
IMAGE_MIME = ${python(IMAGE_MIME)}
AUDIO_MIME = ${python(AUDIO_MIME)}
VIDEO_MIME = ${python(VIDEO_MIME)}

BAD_ENDINGS = ("length", "content_filter", "error")


def encode(data):
    return base64.b64encode(data).decode()


def ask(reader, attachment, prompt=None, plugins=None):
    """Ask a model about one attachment, in OpenAI's chat format."""
    content = [{"type": "text", "text": prompt or reader["prompt"]}, attachment]
    body = {"model": reader["model"], "messages": [{"role": "user", "content": content}]}
    url, headers = service(reader["parser"], reader.get("server"), reader.get("key"))
    if plugins:
        body["plugins"] = plugins
    if reader["parser"] == "vllm":
        body["temperature"] = 0.2
    if reader["parser"] == "fireworks":
        body["max_tokens"] = 16_384
    answer = post(f"{url}/chat/completions", body, headers)
    choice = answer["choices"][0] if answer.get("choices") else answer
    if choice.get("error") or choice.get("finish_reason") in BAD_ENDINGS:
        raise Failed(f"incomplete reply: {choice.get('error') or choice['finish_reason']}")
    return choice["message"]["content"] or ""


${functions}


# Services with their own request format.
ASK_DIRECTLY = {${asked.map((name) => `"${name}": ask_${name}`).join(", ")}}


def read_pages(requests, read, workers):
    """Read pages side by side. A page that fails is reported and left out."""

    def attempt(request):
        label, data = request
        try:
            text = read(label, data)
            if text.strip():
                return label, text
            print(f"  {label} was left out: the model returned no text", file=sys.stderr)
        except Failed as error:
            print(f"  {label} was left out: {error}", file=sys.stderr)

    with ThreadPoolExecutor(workers) as pool:
        pages = [page for page in pool.map(attempt, requests) if page]
    return pages or sys.exit("No page could be read.")


def ask_about_image(reader, data, mime):
    if reader["parser"] == "ollama":
        message = {"role": "user", "content": reader["prompt"], "images": [encode(data)]}
        options = {"num_ctx": 16000, "num_predict": -1, "temperature": 0.6}
        body = {"model": reader["model"], "messages": [message], "stream": False}
        answer = post(f"{reader['server']}/api/chat", body | {"options": options})
        if answer.get("done_reason") == "length":
            raise Failed("the reply did not fit the model's context")
        return answer["message"]["content"]
    if reader["parser"] in ASK_DIRECTLY:
        return ASK_DIRECTLY[reader["parser"]](reader, data, mime, reader["prompt"])
    url = f"data:{mime};base64,{encode(data)}"
    return ask(reader, {"type": "image_url", "image_url": {"url": url}})


def read_pdf_as_images(path, reader):
    import pypdfium2

    images = []
    with pypdfium2.PdfDocument(path) as pdf:
        for page in pdf:
            buffer = io.BytesIO()
            page.render(scale=1).to_pil().convert("RGB").save(buffer, "JPEG", quality=92)
            images.append(buffer.getvalue())
    requests = [(f"Page {i}", image) for i, image in enumerate(images, 1)]
    return read_pages(requests, lambda _, i: ask_about_image(reader, i, "image/jpeg"), 2)


def read_pdf_as_files(path, reader):
    from pypdf import PdfReader, PdfWriter

    source = PdfReader(path)
    size, count = reader["pages_per_request"], len(source.pages)
    plugins = None
    if reader.get("engine", "auto") != "auto":
        plugins = [{"id": "file-parser", "pdf": {"engine": reader["engine"]}}]

    requests = []
    for start in range(0, count, size):
        end = min(start + size, count)
        writer, buffer = PdfWriter(), io.BytesIO()
        for page in source.pages[start:end]:
            writer.add_page(page)
        writer.write(buffer)
        label = f"Page {end}" if end == start + 1 else f"Pages {start + 1}-{end}"
        requests.append((label, buffer.getvalue()))

    def read(label, data):
        prompt = f"[{label}] {reader['prompt']}"
        if reader["parser"] in ASK_DIRECTLY:
            mime = "application/pdf"
            return ASK_DIRECTLY[reader["parser"]](reader, data, mime, prompt)
        url = f"data:application/pdf;base64,{encode(data)}"
        file = {"filename": f"{label}.pdf", "file_data": url}
        return ask(reader, {"type": "file", "file": file}, prompt, plugins)

    return read_pages(requests, read, 4)


def read_pdf_with_docling(path, reader):
    pages = []
    with (
        path.open("rb") as file,
        httpx.stream(
            "POST",
            f"{reader['server']}/docling/parse/stream",
            files={"file": (path.name, file, "application/pdf")},
            timeout=None,
        ) as response,
    ):
        response.raise_for_status()
        event = ""
        for line in response.iter_lines():
            if line.startswith("event: "):
                event = line[7:]
            elif line.startswith("data: "):
                data = json.loads(line[6:])
                if event == "error":
                    sys.exit(f"Docling failed: {data['message']}")
                if event == "page_result":
                    pages.append((f"Page {data['page']}", data["markdown"]))
    return pages


def read_pdf(path, reader):
    if "pages_per_request" in reader:
        pages = read_pdf_as_files(path, reader)
    elif reader["parser"] == "docling":
        pages = read_pdf_with_docling(path, reader)
    else:
        pages = read_pdf_as_images(path, reader)
    return "\n\n".join(f"--- {n} ---\n{t.strip()}" for n, t in pages if t.strip())


def read_audio(path, reader):
    ext = path.suffix[1:].lower()
    if reader["parser"] == "openrouter":
        audio = {"data": encode(path.read_bytes()), "format": ext}
        return ask(reader, {"type": "input_audio", "input_audio": audio})
    if reader["parser"] == "gemini":
        read = ASK_DIRECTLY["gemini"]
        return read(reader, path.read_bytes(), AUDIO_MIME[ext], reader["prompt"])
    url, headers = service(reader["parser"], reader.get("server"), reader.get("key"))
    data = {"model": reader["model"]}
    if reader["prompt"]:
        data["prompt"] = reader["prompt"]
    with path.open("rb") as file:
        response = httpx.post(
            f"{url}/audio/transcriptions",
            files={"file": (path.name, file)},
            data=data,
            headers=headers,
            timeout=None,
        )
    if not response.is_success:
        sys.exit(f"{path.name}: {url} answered {response.status_code}: {response.text[:300]}")
    return response.json()["text"]


def heic_to_jpeg(path):
    """Convert an iPhone photo, because most models do not accept HEIC."""
    from pillow_heif import open_heif

    buffer = io.BytesIO()
    open_heif(path).to_pillow().convert("RGB").save(buffer, "JPEG", quality=92)
    return buffer.getvalue()


def read_media(path):
    ext = path.suffix[1:].lower()
    is_image, is_video = ext in IMAGE_MIME, ext in VIDEO_MIME
    kind = "pdf" if ext == "pdf" else "image" if is_image else "video" if is_video else "audio"
    reader = READERS.get(kind)
    if not reader:
        sys.exit(f"{path.name}: this script was made without settings for {kind} files.")
    if kind == "pdf":
        return read_pdf(path, reader)
    if kind == "audio":
        return read_audio(path, reader)
    if kind == "image":
        data = heic_to_jpeg(path) if ext in ("heic", "heif") else path.read_bytes()
        return ask_about_image(reader, data, IMAGE_MIME[ext])
    if reader["parser"] == "gemini":
        read = ASK_DIRECTLY["gemini"]
        return read(reader, path.read_bytes(), VIDEO_MIME[ext], reader["prompt"])
    url = f"data:{VIDEO_MIME[ext]};base64,{encode(path.read_bytes())}"
    return ask(reader, {"type": "video_url", "video_url": {"url": url}})
`.replace(/\n{4,}/g, "\n\n\n");
}

const EMBEDDING = String.raw`
# Embedding


def embed_batch(texts):
    provider, model = EMBEDDING["provider"], EMBEDDING["model"]
    size = EMBEDDING["dimensions"]
    if provider == "cohere":
        body = {"model": model, "texts": texts, "input_type": "search_document"}
        body["embedding_types"] = ["float"]
        if size:
            body["output_dimension"] = size
        answer = post("https://api.cohere.com/v2/embed", body, bearer("COHERE_API_KEY"))
        return answer["embeddings"]["float"]
    if provider == "gemini":
        requests = []
        for text in texts:
            # Newer models read the task from the text. The first one has a setting for it.
            has_task = "embedding-001" in model
            content = text if has_task else f"title: none | text: {text}"
            request = {"model": f"models/{model}", "content": {"parts": [{"text": content}]}}
            if has_task:
                request["taskType"] = "RETRIEVAL_DOCUMENT"
            if size:
                request["outputDimensionality"] = size
            requests.append(request)
        answer = post(
            f"${GEMINI_API_URL}/models/{model}:batchEmbedContents",
            {"requests": requests},
            {"x-goog-api-key": secret("GEMINI_API_KEY")},
        )
        return [item["values"] for item in answer["embeddings"]]

    body = {"model": model, "input": texts}
    if provider == "ollama":
        if size:
            body["dimensions"] = size
        return post(f"{EMBEDDING['server']}/api/embed", body)["embeddings"]
    if provider == "voyage":
        url, headers = "https://api.voyageai.com/v1", bearer("VOYAGE_API_KEY")
        body["input_type"] = "document"
        if size:
            body["output_dimension"] = size
    else:
        url, headers = service(provider, EMBEDDING["server"], EMBEDDING.get("key"))
        if size:
            body["output_dimension" if provider == "mistral" else "dimensions"] = size
    answer = post(f"{url}/embeddings", body, headers)
    if "error" in answer:
        raise Failed(f"Embedding failed: {answer['error']}")
    return [item["embedding"] for item in sorted(answer["data"], key=lambda d: d["index"])]


def embed(chunks):
    # Mistral takes fewer tokens per request.
    limit = 10_000 if EMBEDDING["provider"] == "mistral" else 80_000
    batch, tokens = [], 0
    for chunk in chunks:
        count = count_tokens(chunk["text"])
        if batch and (len(batch) == 32 or tokens + count > limit):
            add_vectors(batch)
            batch, tokens = [], 0
        batch.append(chunk)
        tokens += count
    add_vectors(batch)
    print(f"Embedded {len(chunks)} chunks with {len(chunks[0]['embedding'])} dimensions")


def add_vectors(batch):
    vectors = embed_batch([chunk["text"] for chunk in batch])
    for chunk, vector in zip(batch, vectors, strict=True):
        chunk["embedding"] = vector
`;

const FIRST_SOURCE = String.raw`
def first_source(chunk):
    """Record IDs use one name, because databases limit how long an ID can be."""
    return chunk["source_file"].split("${SOURCE_SEPARATOR}")[0]
`;

const UPLOADS: Record<AppState["database"], string> = {
  pinecone: String.raw`
# Upload to Pinecone


def upload(chunks):
    from urllib.parse import quote

    api = "https://api.pinecone.io/indexes"
    headers = {"Api-Key": secret("PINECONE_API_KEY")}
    name = DATABASE["index"]
    if not name:
        sys.exit("Set the index name in DATABASE first.")

    index = httpx.get(f"{api}/{name}", headers=headers)
    if index.status_code == 404:
        cloud, region = DATABASE["region"].split("/")
        body = {
            "name": name,
            "dimension": len(chunks[0]["embedding"]),
            "metric": DATABASE["metric"],
            "spec": {"serverless": {"cloud": cloud, "region": region}},
        }
        post(api, body, headers)
        index = httpx.get(f"{api}/{name}", headers=headers)
    while not index.raise_for_status().json()["status"]["ready"]:
        time.sleep(2)
        index = httpx.get(f"{api}/{name}", headers=headers)
    host = index.json()["host"]

    vectors = []
    for chunk in chunks:
        prefix = "_".join(filter(None, [DATABASE["idPrefix"], first_source(chunk)]))
        metadata = {
            DATABASE["filenameField"] or "filename": chunk["source_file"],
            DATABASE["textField"] or "text": chunk["text"],
        }
        # Record IDs can only hold ASCII, up to 512 characters.
        prefix = re.sub(r"[^\x20-\x7e]", lambda match: quote(match[0]), prefix)[-480:]
        id_ = f"{prefix}_chunk_{chunk['chunk_index']}"
        vectors.append({"id": id_, "values": chunk["embedding"], "metadata": metadata})

    # A request can hold 100 vectors and 2 MB.
    batch, size = [], 0
    for vector in vectors:
        length = len(json.dumps(vector))
        if batch and (len(batch) == 100 or size + length > 1_500_000):
            send(host, headers, batch)
            batch, size = [], 0
        batch.append(vector)
        size += length
    send(host, headers, batch)


def send(host, headers, vectors):
    body = {"vectors": vectors, "namespace": DATABASE["namespace"]}
    post(f"https://{host}/vectors/upsert", body, headers)
`,
  chroma: String.raw`
# Upload to Chroma


def upload(chunks):
    if not DATABASE["database"] or not DATABASE["collection"]:
        sys.exit("Set the database and collection names in DATABASE first.")
    base, tenant, headers = DATABASE["server"], "default_tenant", None
    if DATABASE["mode"] == "cloud":
        base, tenant = "https://api.trychroma.com", DATABASE["tenant"]
        headers = {"x-chroma-token": secret("CHROMA_API_KEY")}
    url = f"{base}/api/v2/tenants/{tenant}/databases/{DATABASE['database']}/collections"
    body = {"name": DATABASE["collection"], "get_or_create": True}
    collection = post(url, body, headers)

    for i in range(0, len(chunks), 100):
        batch = chunks[i : i + 100]
        body = {
            "ids": [f"{first_source(c)}_chunk_{c['chunk_index']}" for c in batch],
            "documents": [c["text"] for c in batch],
            "embeddings": [c["embedding"] for c in batch],
            "metadatas": [
                {"filename": c["source_file"], "chunk_index": c["chunk_index"]}
                for c in batch
            ],
        }
        post(f"{url}/{collection['id']}/upsert", body, headers)
`,
  mongodb: String.raw`
# Upload to MongoDB Atlas


def upload(chunks):
    from pymongo import MongoClient
    from pymongo.operations import SearchIndexModel

    if not all(DATABASE[name] for name in ("database", "collection", "indexName")):
        sys.exit("Set the database, collection, and index names in DATABASE first.")
    uri = secret("MONGODB_URI")
    with MongoClient(uri) as client:
        collection = client[DATABASE["database"]][DATABASE["collection"]]
        index = next(iter(collection.list_search_indexes(DATABASE["indexName"])), None)
        fields = index["latestDefinition"].get("fields", []) if index else []
        paths = [field["path"] for field in fields if field["type"] == "vector"]
        vector_field = paths[0] if paths else DATABASE["vectorField"]

        collection.insert_many(
            {
                DATABASE["textField"]: chunk["text"],
                vector_field: chunk["embedding"],
                DATABASE["metadataField"] or "metadata": {
                    "filename": chunk["source_file"],
                    "chunk_index": chunk["chunk_index"],
                },
            }
            for chunk in chunks
        )
        if index:
            return
        field = {
            "type": "vector",
            "path": vector_field,
            "numDimensions": len(chunks[0]["embedding"]),
            "similarity": DATABASE["similarity"],
        }
        collection.create_search_index(
            SearchIndexModel(
                definition={"fields": [field]},
                name=DATABASE["indexName"],
                type="vectorSearch",
            )
        )
`,
  faiss: String.raw`
# Upload to the ChunkCanvas FAISS server


def numeric_id(text):
    value = 2166136261
    for i in range(0, len(data := text.encode("utf-16-le")), 2):
        value = ((value ^ int.from_bytes(data[i : i + 2], "little")) * 16777619) % 2**32
    return value % 2147483647


def upload(chunks):
    url, path = f"{DATABASE['server']}/faiss/indexes", DATABASE["path"]
    if not path:
        sys.exit("Set the index name in DATABASE first.")
    query = {"base_dir": DATABASE["directory"]}
    known = httpx.get(f"{url}/list", params=query).json().get("indexes", [])
    path = next((i["db_path"] for i in known if i["name"] == path), path)
    if "/" not in path:
        body = {
            "base_dir": DATABASE["directory"],
            "db_name": path,
            "dimension": len(chunks[0]["embedding"]),
            "metric": DATABASE["metric"],
        }
        path = post(f"{url}/create", body)["db_path"]

    for i in range(0, len(chunks), 500):
        items = [
            {
                "id": numeric_id(f"{c['source_file']}::{c['chunk_index']}::{c['text']}"),
                "text": c["text"],
                "vector": c["embedding"],
                "metadata": {"filename": c["source_file"], "chunk_index": c["chunk_index"]},
            }
            for c in chunks[i : i + 500]
        ]
        post(f"{url}/upsert", {"db_path": path, "items": items})
`,
};

function readFile(usesModels: boolean, readsPdfText: boolean): string {
  const pdf = readsPdfText
    ? '    if ext == ".pdf":\n        return read_pdf_text(path)\n'
    : "";
  const other = usesModels
    ? "return read_media(path)"
    : 'sys.exit(f"{path.name}: this script was made without settings for this file type.")';
  return `
def read_file(path):
    ext = path.suffix.lower()
    if ext in (".xlsx", ".csv", ".tsv"):
        return read_table(path)
    if ext[1:] in TEXT_TYPES:
        return read_text(path)
    if ext == ".docx":
        return read_docx(path)
    if ext == ".pptx":
        return read_pptx(path)
    if ext == ".epub":
        return read_epub(path)
    if ext in (".html", ".htm", ".xhtml"):
        return html_to_markdown(read_text(path), add_title=True)
${pdf}    ${other}
`;
}

const SAVE = String.raw`
def save(chunks, path):
    names = (chunk["source_file"].split("${SOURCE_SEPARATOR}") for chunk in chunks)
    files = list(dict.fromkeys(name for group in names for name in group))
    metadata = {"source_files": files, "num_chunks": len(chunks)}
    result = {"metadata": metadata, "chunks": chunks}
    Path(path).write_text(json.dumps(result, ensure_ascii=False, indent=2), "utf-8")
    print(f"Wrote {path}")
`;

const LOAD = String.raw`
def load(default):
    path = Path(sys.argv[1] if len(sys.argv) > 1 else default)
    if not path.is_file():
        sys.exit(f"{path} was not found.")
    return json.loads(path.read_text("utf-8"))["chunks"] or sys.exit("There are no chunks.")
`;

const MAINS: Record<ScriptScope, string> = {
  read: String.raw`
def main():
    paths = [Path(name) for name in sys.argv[1:]]
    if not paths:
        sys.exit("Usage: uv run read.py FILE [FILE ...]")
    folder = Path("texts")
    folder.mkdir(exist_ok=True)
    for path in paths:
        name = path.name if path.suffix.lower() == ".md" else f"{path.name}.md"
        (folder / name).write_text(read_file(path), "utf-8")
        print(f"Wrote {folder / name}")
`,
  chunk: String.raw`
def main():
    paths = [Path(name) for name in sys.argv[1:]] or sorted(Path("texts").glob("*.md"))
    if not paths:
        sys.exit("Usage: uv run chunk.py TEXT_FILE [TEXT_FILE ...]")
    texts = {}
    for path in paths:
        # The text of report.pdf is in report.pdf.md.
        name = path.stem if path.suffix == ".md" and Path(path.stem).suffix else path.name
        texts[name] = path.read_text("utf-8-sig")
    save(split_files(texts), "chunks.json")
`,
  embed: String.raw`
def main():
    chunks = load("chunks.json")
    embed(chunks)
    save(chunks, "embeddings.json")
`,
  upload: String.raw`
def main():
    chunks = load("embeddings.json")
    if not all(chunk.get("embedding") for chunk in chunks):
        sys.exit("Some chunks have no embedding. Run embed.py on this file first.")
    upload(chunks)
    print(f"Uploaded {len(chunks)} chunks")
`,
  all: String.raw`
def main():
    paths = [Path(name) for name in sys.argv[1:]]
    if not paths:
        sys.exit("Usage: uv run pipeline.py FILE [FILE ...]")
    chunks = split_files({path.name: read_file(path) for path in paths})
    embed(chunks)
    save(chunks, "embeddings.json")
    upload(chunks)
    print(f"Uploaded {len(chunks)} chunks")
`,
};

const start = (usesHttp: boolean) => `
if __name__ == "__main__":
${
  usesHttp
    ? `    try:
        main()
    except Failed as error:
        sys.exit(str(error))`
    : "    main()"
}
`;
