// script-generator.ts has the same converter in Python. Change both together.

const SKIPPED = new Set(
  "audio button canvas iframe nav noscript object script select style svg template textarea video".split(
    " ",
  ),
);
const BLOCKS = new Set(
  "address article aside blockquote body caption center dd details dialog div dl dt fieldset figcaption figure footer form header hr legend main p section summary table tbody td tfoot th thead tr".split(
    " ",
  ),
);

const isSkipped = (element: Element) =>
  SKIPPED.has(element.localName) || element.hasAttribute("hidden");

/** Collapses spaces the way a browser does. Line breaks come only from <br>. */
function tidy(text: string): string {
  return text
    .replace(/[\u00ad\u200b\ufeff]/g, "")
    .replace(/ +/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^[ \n]+|[ \n]+$/g, "");
}

/** The text inside an element, as one Markdown block per paragraph, list, or table. */
function blocksOf(parent: Element): string[] {
  const blocks: string[] = [];
  let line = "";

  const add = (text: string) => {
    if (text) blocks.push(text);
  };
  const endLine = () => {
    add(tidy(line));
    line = "";
  };
  const walk = (node: Element) => {
    for (const child of node.childNodes) {
      if (child.nodeType === 3) {
        line += (child.nodeValue ?? "").replace(/[ \t\r\n\f\u00a0]+/g, " ");
      } else if (child.nodeType === 1) {
        visit(child as Element);
      }
    }
  };
  const visit = (element: Element) => {
    const tag = element.localName;
    if (isSkipped(element)) return;
    if (tag === "br") {
      line += "\n";
    } else if (tag === "img") {
      const label = tidy((element.getAttribute("alt") ?? "").replace(/\s+/g, " "));
      if (label) line += ` [Image: ${label}] `;
    } else if (tag === "input") {
      if (element.getAttribute("type") !== "checkbox") return;
      line += element.hasAttribute("checked") ? "[x] " : "[ ] ";
    } else if (/^h[1-6]$/.test(tag)) {
      endLine();
      const title = blocksOf(element).join(" ").replaceAll("\n", " ");
      add(title && `${"#".repeat(Number(tag[1]))} ${title}`);
    } else if (tag === "pre") {
      endLine();
      const code = (element.textContent ?? "").replace(/^\n+|[ \n]+$/g, "");
      add(code && `\`\`\`\n${code}\n\`\`\``);
    } else if (tag === "ul" || tag === "ol") {
      endLine();
      add(listText(element));
    } else if (tag === "table" && isDataTable(element)) {
      endLine();
      const caption = [...element.children].find((child) => child.localName === "caption");
      add(caption ? blocksOf(caption).join("\n") : "");
      add(tableToMarkdown(gridOf(element)));
    } else if (BLOCKS.has(tag)) {
      endLine();
      walk(element);
      endLine();
    } else {
      walk(element);
    }
  };

  walk(parent);
  endLine();
  return blocks;
}

function listText(list: Element): string {
  const items: string[] = [];
  let number = Number.parseInt(list.getAttribute("start") ?? "", 10) || 1;
  for (const child of list.children) {
    if (isSkipped(child)) continue;
    if (child.localName === "ul" || child.localName === "ol") {
      const nested = listText(child);
      if (nested) items.push(`  ${nested.replaceAll("\n", "\n  ")}`);
      continue;
    }
    const text = blocksOf(child).join("\n");
    if (!text) continue;
    const marker = list.localName === "ol" ? `${number++}. ` : "- ";
    items.push(marker + text.replaceAll("\n", `\n${" ".repeat(marker.length)}`));
  }
  return items.join("\n");
}

const rowsOf = (table: Element) =>
  [...table.querySelectorAll("tr")].filter((row) => row.closest("table") === table);

const cellsOf = (row: Element) =>
  [...row.children].filter(({ localName }) => localName === "td" || localName === "th");

/** Tables with one column, or with tables inside, are there for layout. */
function isDataTable(table: Element): boolean {
  if (table.querySelector("table")) return false;
  return rowsOf(table).some((row) => cellsOf(row).length > 1);
}

function spanOf(cell: Element, name: string): number {
  const span = Number.parseInt(cell.getAttribute(name) ?? "", 10) || 1;
  return Math.min(Math.max(span, 1), 100);
}

/** Lays out the cells. A merged cell is repeated, so every row makes sense alone. */
function gridOf(table: Element): string[][] {
  const rows = rowsOf(table);
  const grid: string[][] = rows.map(() => []);
  rows.forEach((row, top) => {
    let left = 0;
    for (const cell of cellsOf(row)) {
      while (grid[top][left] !== undefined) left++;
      const text = blocksOf(cell).join(" ");
      const bottom = Math.min(top + spanOf(cell, "rowspan"), rows.length);
      const right = left + spanOf(cell, "colspan");
      for (let y = top; y < bottom; y++) {
        for (let x = left; x < right; x++) grid[y][x] = text;
      }
      left = right;
    }
  });
  return grid;
}

export function tableToMarkdown(rows: string[][]): string {
  const width = Math.max(0, ...rows.map((row) => row.length));
  const lines = rows
    .map((row) =>
      Array.from({ length: width }, (_, i) =>
        (row[i] ?? "").replaceAll("\n", " ").replaceAll("|", "\\|"),
      ),
    )
    .filter((cells) => cells.some(Boolean))
    .map((cells) => `| ${cells.join(" | ")} |`);
  if (lines.length > 0) lines.splice(1, 0, `|${" --- |".repeat(width)}`);
  return lines.join("\n");
}

/** Converts a web page, keeping headings, lists, and tables. Menus are left out. */
export function htmlToMarkdown(html: string, { addTitle = false } = {}): string {
  const page = new DOMParser().parseFromString(html, "text/html");
  const main = page.querySelector("main");
  let blocks = main ? blocksOf(main) : [];
  if (blocks.length === 0) blocks = blocksOf(page.body);

  const title = tidy((page.querySelector("title")?.textContent ?? "").replace(/\s+/g, " "));
  const hasTitle = blocks.some((block) => block.startsWith("# "));
  if (addTitle && title && !hasTitle) blocks.unshift(`# ${title}`);
  return blocks.join("\n\n");
}
