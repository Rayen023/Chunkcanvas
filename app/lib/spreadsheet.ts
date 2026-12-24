import type { CellValue, Workbook } from "exceljs";
import { readText } from "./documents";
import { extensionOf } from "./files";

export interface Table {
  headers: string[];
  rows: string[][];
}

/** Parses CSV text, including quoted fields. Without a delimiter, it is detected. */
export function parseCsv(text: string, knownDelimiter?: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0];
  const detected = [",", ";", "\t"].reduce((best, candidate) =>
    firstLine.split(candidate).length > firstLine.split(best).length ? candidate : best,
  );
  const delimiter = knownDelimiter ?? detected;

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;

  const endField = () => {
    row.push(field);
    field = "";
  };
  const endRow = () => {
    endField();
    if (row.some((value) => value.trim())) rows.push(row);
    row = [];
  };

  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') field += char;
      else if (source[i + 1] === '"') {
        field += '"';
        i++;
      } else quoted = false;
    } else if (char === '"' && field === "") quoted = true;
    else if (char === delimiter) endField();
    else if (char === "\n") endRow();
    else if (char === "\r") {
      if (source[i + 1] !== "\n") endRow();
    } else field += char;
  }
  if (field || row.length > 0) endRow();
  return rows;
}

function cellText(value: CellValue): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) {
    const iso = value.toISOString();
    return iso.endsWith("T00:00:00.000Z") ? iso.slice(0, 10) : iso;
  }
  if (typeof value !== "object") return String(value);
  if ("richText" in value) return value.richText.map((run) => run.text).join("");
  if ("error" in value) return "";
  if ("text" in value) {
    return typeof value.text === "string" ? value.text : cellText(value.text);
  }
  if ("result" in value) return cellText(value.result as CellValue);
  return "";
}

function toTable(rows: string[][]): Table {
  const [first = [], ...body] = rows;
  const width = Math.max(0, ...rows.map((row) => row.length));
  const headers: string[] = [];
  for (let i = 0; i < width; i++) {
    const name = (first[i] ?? "").trim() || `Column ${i + 1}`;
    headers.push(headers.includes(name) ? `${name} (${i + 1})` : name);
  }
  return { headers, rows: body };
}

async function loadWorkbook(file: File): Promise<Workbook> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(await file.arrayBuffer());
  } catch {
    throw new Error("This is not a readable .xlsx file. Save it again as .xlsx or .csv.");
  }
  return workbook;
}

/** Reads one sheet. An empty or unknown sheet name reads the first one. */
export async function readTable(
  file: File,
  sheetName: string,
): Promise<{ sheets: string[]; sheet: string; table: Table }> {
  const extension = extensionOf(file.name);
  if (extension !== "xlsx") {
    const rows = parseCsv(await readText(file), extension === "tsv" ? "\t" : undefined);
    return { sheets: [], sheet: "", table: toTable(rows) };
  }

  const workbook = await loadWorkbook(file);
  const worksheet = workbook.getWorksheet(sheetName) ?? workbook.worksheets[0];
  if (!worksheet) throw new Error("This workbook has no sheets.");

  const rows: string[][] = [];
  worksheet.eachRow((row) => {
    const values: string[] = [];
    for (let column = 1; column <= worksheet.columnCount; column++) {
      values.push(cellText(row.getCell(column).value));
    }
    rows.push(values);
  });
  return {
    sheets: workbook.worksheets.map((sheet) => sheet.name),
    sheet: worksheet.name,
    table: toTable(rows),
  };
}

/** Writes each row as "Column: value" lines, with a blank line between rows. */
export function tableToText(table: Table, columns: string[] | null): string {
  return table.rows
    .map((row) =>
      table.headers
        .map((header, i) => ({ header, value: (row[i] ?? "").trim() }))
        .filter(({ header, value }) => value && (!columns || columns.includes(header)))
        .map(({ header, value }) => `${header}: ${value.replace(/\s*\n\s*/g, " ")}`)
        .join("\n"),
    )
    .filter(Boolean)
    .join("\n\n");
}
