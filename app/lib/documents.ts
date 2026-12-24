import type JSZip from "jszip";
import { htmlToMarkdown, tableToMarkdown } from "./markdown";

// script-generator.ts has the same readers in Python. Change both together.

/** Reads UTF-8, UTF-16, or the older Windows encoding that Excel and Word still write. */
export async function readText(file: File): Promise<string> {
  const data = await file.arrayBuffer();
  const [first, second] = new Uint8Array(data.slice(0, 2));
  let encoding = "utf-8";
  if (first === 0xff && second === 0xfe) encoding = "utf-16le";
  if (first === 0xfe && second === 0xff) encoding = "utf-16be";

  let text: string;
  try {
    text = new TextDecoder(encoding, { fatal: encoding === "utf-8" }).decode(data);
  } catch {
    text = new TextDecoder("windows-1252").decode(data);
  }
  return text.replace(/\r\n?/g, "\n");
}

// Files that are a zip of XML files

async function openZip(file: File): Promise<JSZip> {
  const { default: Zip } = await import("jszip");
  try {
    return await Zip.loadAsync(await file.arrayBuffer());
  } catch {
    throw new Error("This file cannot be opened. It may be damaged or have a password.");
  }
}

async function readXml(zip: JSZip, path: string): Promise<Element | null> {
  const text = await zip.file(path)?.async("string");
  if (!text) return null;
  return new DOMParser().parseFromString(text, "application/xml").documentElement;
}

/** Resolves a link inside a zip, which can be relative to the file that has it. */
function resolvePath(base: string, link: string): string {
  return decodeURIComponent(new URL(link, `https://zip/${base}`).pathname.slice(1));
}

const allOf = (parent: Element, name: string) => [
  ...parent.getElementsByTagNameNS("*", name),
];
const firstOf = (parent: Element | null | undefined, name: string): Element | undefined =>
  parent?.getElementsByTagNameNS("*", name)[0];

/** The value of a namespaced attribute, such as r:id. */
const linkOf = (element: Element | undefined, name: string) =>
  [...(element?.attributes ?? [])].find((a) => a.namespaceURI && a.localName === name)?.value;

// Word

/** Titles become headings, and the table of contents is left out. */
export const WORD_STYLES = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='TOC Heading'] => !",
  ...Array.from({ length: 9 }, (_, i) => `p[style-name='toc ${i + 1}'] => !`),
];

export async function readDocx(file: File): Promise<string> {
  await openZip(file);
  const { default: mammoth } = await import("mammoth");
  const { value } = await mammoth.convertToHtml(
    { arrayBuffer: await file.arrayBuffer() },
    {
      styleMap: WORD_STYLES,
      // Only the description of an image is used, so its data is not needed.
      convertImage: mammoth.images.imgElement(async () => ({ src: "" })),
    },
  );
  return htmlToMarkdown(value.replace(/<a href="#[^"]*note-ref-[^"]*">↑<\/a>/g, ""));
}

// PowerPoint

type Links = Map<string, { type: string; path: string }>;

async function linksOf(zip: JSZip, path: string): Promise<Links> {
  const slash = path.lastIndexOf("/") + 1;
  const root = await readXml(zip, `${path.slice(0, slash)}_rels/${path.slice(slash)}.rels`);
  const links: Links = new Map();
  for (const link of root ? allOf(root, "Relationship") : []) {
    if (link.getAttribute("TargetMode") === "External") continue;
    links.set(link.getAttribute("Id") ?? "", {
      type: link.getAttribute("Type")?.split("/").pop() ?? "",
      path: resolvePath(path, link.getAttribute("Target") ?? ""),
    });
  }
  return links;
}

/** The paragraphs in a shape, one per line. */
function slideLines(shape: Element, isList: boolean): string {
  const lines: string[] = [];
  for (const paragraph of allOf(shape, "p")) {
    let text = "";
    for (const node of paragraph.children) {
      if (node.localName === "br") text += " ";
      else if (node.localName === "r" || node.localName === "fld") {
        text += firstOf(node, "t")?.textContent ?? "";
      }
    }
    text = text.replace(/[ \t\r\n\v\u00a0]+/g, " ").replace(/^ | $/g, "");
    if (!text) continue;
    const style = [...paragraph.children].find((node) => node.localName === "pPr");
    const has = (name: string) => firstOf(style, name) !== undefined;
    const isItem = has("buChar") || has("buAutoNum") || (isList && !has("buNone"));
    const level = Number(style?.getAttribute("lvl") ?? 0);
    lines.push(isItem ? `${"  ".repeat(level)}- ${text}` : text);
  }
  return lines.join("\n");
}

function slideTable(table: Element): string {
  const grid: string[][] = [];
  for (const row of allOf(table, "tr")) {
    const cells: string[] = [];
    allOf(row, "tc").forEach((cell, i) => {
      const isMerged = (name: string) => ["1", "true"].includes(cell.getAttribute(name) ?? "");
      if (isMerged("hMerge")) cells.push(cells[i - 1] ?? "");
      else if (isMerged("vMerge")) cells.push(grid.at(-1)?.[i] ?? "");
      else cells.push(slideLines(cell, false));
    });
    grid.push(cells);
  }
  return tableToMarkdown(grid);
}

async function readSlide(zip: JSZip, path: string, number: number): Promise<string> {
  const slide = await readXml(zip, path);
  const links = await linksOf(zip, path);
  const blocks: string[] = [];
  let title = "";

  const readShapes = async (parent: Element): Promise<void> => {
    for (const shape of parent.children) {
      const placeholder = firstOf(shape, "ph");
      const type = placeholder?.getAttribute("type") ?? "body";
      switch (shape.localName) {
        case "grpSp":
          await readShapes(shape);
          break;
        case "AlternateContent":
          // The other branch repeats the same content for older versions.
          if (shape.children[0]) await readShapes(shape.children[0]);
          break;
        case "sp": {
          if (placeholder && ["dt", "ftr", "sldNum"].includes(type)) break;
          const isTitle = placeholder && (type === "title" || type === "ctrTitle");
          const isList = placeholder !== undefined && (type === "body" || type === "obj");
          const text = slideLines(shape, isList);
          if (isTitle && !title) title = text.replaceAll("\n", " ");
          else blocks.push(text);
          break;
        }
        case "pic": {
          const label = firstOf(shape, "cNvPr")?.getAttribute("descr") ?? "";
          const text = label.replace(/\s+/g, " ").trim();
          if (text) blocks.push(`[Image: ${text}]`);
          break;
        }
        case "graphicFrame": {
          const table = firstOf(shape, "tbl");
          if (table) blocks.push(slideTable(table));
          const diagram = links.get(linkOf(firstOf(shape, "relIds"), "dm") ?? "");
          const data = diagram && (await readXml(zip, diagram.path));
          const points = data ? allOf(data, "pt") : [];
          blocks.push(
            points
              .filter((point) => ["node", "asst"].includes(point.getAttribute("type") ?? "node"))
              .map((point) => slideLines(point, true))
              .filter(Boolean)
              .join("\n"),
          );
        }
      }
    }
  };
  const shapes = firstOf(slide, "spTree");
  if (shapes) await readShapes(shapes);

  const notesPath = [...links.values()].find(({ type }) => type === "notesSlide")?.path;
  const notes = notesPath ? await readXml(zip, notesPath) : null;
  for (const shape of notes ? allOf(notes, "sp") : []) {
    if (firstOf(shape, "ph")?.getAttribute("type") !== "body") continue;
    const text = slideLines(shape, false);
    if (text) blocks.push(`Speaker notes:\n${text}`);
  }

  const heading = title ? `# Slide ${number}: ${title}` : `# Slide ${number}`;
  return [heading, ...blocks.filter(Boolean)].join("\n\n");
}

export async function readPptx(file: File): Promise<string> {
  const zip = await openZip(file);
  const path = "ppt/presentation.xml";
  const presentation = await readXml(zip, path);
  if (!presentation) throw new Error("This is not a readable .pptx file.");
  const links = await linksOf(zip, path);
  const slides: string[] = [];
  for (const slide of allOf(presentation, "sldId")) {
    const link = links.get(linkOf(slide, "id") ?? "");
    if (link) slides.push(await readSlide(zip, link.path, slides.length + 1));
  }
  // A deck of pictures has only slide numbers, which is no text to search.
  const hasText = slides.some((slide) => !/^# Slide \d+$/.test(slide));
  return hasText ? slides.join("\n\n") : "";
}

// E-books

const VOID_TAGS = /^(area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/i;

export async function readEpub(file: File): Promise<string> {
  const zip = await openZip(file);
  const container = await readXml(zip, "META-INF/container.xml");
  const packagePath = firstOf(container, "rootfile")?.getAttribute("full-path") ?? "";
  const book = await readXml(zip, packagePath);
  if (!book) throw new Error("This is not a readable .epub file.");

  const encryption = await readXml(zip, "META-INF/encryption.xml");
  const locked = new Set(
    (encryption ? allOf(encryption, "CipherReference") : []).map((reference) =>
      resolvePath("", reference.getAttribute("URI") ?? ""),
    ),
  );
  const items = new Map(allOf(book, "item").map((item) => [item.getAttribute("id"), item]));

  const chapters: string[] = [];
  for (const entry of allOf(book, "itemref")) {
    const item = items.get(entry.getAttribute("idref"));
    if (!item || item.getAttribute("properties")?.split(" ").includes("nav")) continue;
    const path = resolvePath(packagePath, item.getAttribute("href") ?? "");
    if (locked.has(path)) throw new Error("This e-book is copy protected and cannot be read.");
    const page = await zip.file(path)?.async("string");
    if (!page) continue;
    // E-books may write <a/>, which HTML reads as a tag that is never closed.
    const html = page.replace(/<([a-z][\w:-]*)([^<>]*)\/>/gi, (tag, name, attributes) =>
      VOID_TAGS.test(name) ? tag : `<${name}${attributes}></${name}>`,
    );
    chapters.push(htmlToMarkdown(html));
  }
  return chapters.filter(Boolean).join("\n\n");
}
