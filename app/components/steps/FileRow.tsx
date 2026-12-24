"use client";

import { useState } from "react";
import {
  cancelParsing,
  parseFiles,
  removeFile,
  setParser,
  setTable,
} from "@/app/lib/actions";
import { formatBytes, plural } from "@/app/lib/format";
import { useAppStore } from "@/app/lib/store";
import type { DocFile } from "@/app/lib/types";
import { confirmNewChunks } from "../confirm";
import Icon from "../icons";
import FailedPages from "./FailedPages";
import FileState, { fileState, tileClass } from "./FileState";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  LinkButton,
  Notice,
  Progress,
  Select,
} from "../ui";

function pageList(pages: number[]): string {
  const shown = pages.slice(0, 8).join(", ");
  return pages.length > 8 ? `${shown} and ${pages.length - 8} more` : shown;
}

export default function FileRow({ file }: { file: DocFile }) {
  const [showsTable, setShowsTable] = useState(false);
  const isScan = file.pageCount > 0 && file.emptyPages.length === file.pageCount;

  const hasEmptyPages = file.status === "done" && file.emptyPages.length > 0;
  const hasDetails =
    hasEmptyPages || !!file.error || showsTable || file.parts.some((part) => part.error);
  const state = fileState(file);

  const useVisionModel = () => {
    const usual = useAppStore.getState().parserByKind.pdf;
    setParser([file.id], usual && usual !== "builtin" ? usual : "openrouter");
  };

  return (
    <li
      className={`space-y-2 rounded-lg border p-1 ${tileClass(state)} ${hasDetails ? "sm:col-span-2" : ""}`}
    >
      <div className="flex items-center gap-2 pl-2 text-sm">
        <span
          className="min-w-0 flex-1 truncate"
          title={`${file.file.name}, ${formatBytes(file.file.size)}`}
        >
          {file.file.name}
        </span>
        <FileState state={state} />
        {file.kind === "spreadsheet" && file.headers.length > 0 && (
          <Button
            className="h-7! px-2!"
            aria-expanded={showsTable}
            onClick={() => setShowsTable(!showsTable)}
          >
            {(file.columns ?? file.headers).length} of{" "}
            {plural(file.headers.length, "column")}
            <Icon
              name="chevron"
              className={`size-4 text-muted ${showsTable ? "rotate-180" : ""}`}
            />
          </Button>
        )}
        {file.status === "parsing" ? (
          <IconButton
            icon="close"
            label={`Stop reading ${file.file.name}`}
            className="size-7! hover:bg-line/60"
            onClick={() => cancelParsing(file.id)}
          />
        ) : (
          <IconButton
            icon="trash"
            label={`Remove ${file.file.name}`}
            className="size-7! hover:bg-line/60"
            onClick={() => {
              // Merged files are split again without this one.
              const { merge } = useAppStore.getState().chunking;
              if (!merge || confirmNewChunks([file])) removeFile(file.id);
            }}
          />
        )}
      </div>

      {file.status === "parsing" && file.parser !== "builtin" && (
        <Progress value={file.progress} label={`Reading ${file.file.name}`} />
      )}

      {file.error && (
        <Notice
          tone="error"
          action={<Button onClick={() => void parseFiles([file.id])}>Try again</Button>}
        >
          {file.error}
        </Notice>
      )}

      <FailedPages file={file} />

      {hasEmptyPages && (
        <Notice
          action={<LinkButton onClick={useVisionModel}>Use a vision model</LinkButton>}
        >
          {isScan
            ? "This PDF has no text in it, so it is probably a scan."
            : `No text found on page ${pageList(file.emptyPages)}.`}{" "}
          A vision model can read it from the page images.
        </Notice>
      )}

      {showsTable && <TableOptions file={file} />}
    </li>
  );
}

function TableOptions({ file }: { file: DocFile }) {
  const kept = file.columns ?? file.headers;

  const toggle = (header: string, checked: boolean) => {
    const next = file.headers.filter((name) =>
      name === header ? checked : kept.includes(name),
    );
    if (next.length === 0 || !confirmNewChunks([file])) return;
    setTable(file.id, { columns: next.length === file.headers.length ? null : next });
  };

  return (
    <div className="space-y-4 p-2">
      {file.sheets.length > 1 && (
        <Field label="Sheet" className="max-w-xs">
          {(id) => (
            <Select
              id={id}
              value={file.sheet}
              options={file.sheets.map((name) => ({ value: name, label: name }))}
              onChange={(sheet) => {
                if (confirmNewChunks([file])) setTable(file.id, { sheet, columns: null });
              }}
            />
          )}
        </Field>
      )}
      <div className="grid max-h-64 gap-x-6 gap-y-2.5 overflow-y-auto sm:grid-cols-2">
        {file.headers.map((header) => (
          <Checkbox
            key={header}
            label={header}
            checked={kept.includes(header)}
            onChange={(event) => toggle(header, event.target.checked)}
          />
        ))}
      </div>
    </div>
  );
}
