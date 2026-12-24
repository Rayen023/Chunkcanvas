"use client";

import { useRef, useState } from "react";
import { addFiles, type Upload } from "@/app/lib/actions";
import { ACCEPTED_EXTENSIONS } from "@/app/lib/files";
import { plural } from "@/app/lib/format";
import { useAppStore } from "@/app/lib/store";
import Icon from "../icons";
import { Button, IconButton, Notice } from "../ui";
import Step from "./Step";

/** Folders with installed or generated files, which nobody means to add. */
const isIgnoredFolder = (name: string) =>
  name.startsWith(".") || ["node_modules", "__pycache__", "venv"].includes(name);

async function filesIn(entry: FileSystemEntry): Promise<Upload[]> {
  if (entry.isFile) {
    return new Promise((resolve, reject) =>
      (entry as FileSystemFileEntry).file(
        (file) => resolve([{ file, path: entry.fullPath.slice(1) }]),
        reject,
      ),
    );
  }
  if (isIgnoredFolder(entry.name)) return [];
  const reader = (entry as FileSystemDirectoryEntry).createReader();
  const found: Upload[] = [];
  // A folder is read in batches of up to 100 entries, until an empty batch.
  for (;;) {
    const batch = await new Promise<FileSystemEntry[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (batch.length === 0) return found;
    for (const child of batch) found.push(...(await filesIn(child)));
  }
}

async function droppedFiles(data: DataTransfer): Promise<Upload[]> {
  // The entries must be read before the first await, or the browser clears them.
  const entries = [...data.items].map((item) => item.webkitGetAsEntry());
  const files = [...data.files].map((file) => ({ file, path: file.name }));
  if (!entries.some((entry) => entry?.isDirectory)) return files;
  const nested = await Promise.all(
    entries.filter((entry) => entry !== null).map(filesIn),
  );
  return nested.flat();
}

function skippedMessage({ duplicates, unsupported }: ReturnType<typeof addFiles>) {
  const messages: string[] = [];
  if (duplicates.length > 0) {
    messages.push(`Already added: ${duplicates.join(", ")}.`);
  }
  if (unsupported.length > 0) {
    messages.push(`Not supported: ${unsupported.join(", ")}.`);
    for (const old of [".doc", ".xls", ".ppt"]) {
      if (unsupported.some((name) => name.toLowerCase().endsWith(old))) {
        messages.push(`Save ${old} files as ${old}x first.`);
      }
    }
  }
  return messages.join(" ");
}

export default function UploadFiles() {
  const count = useAppStore((s) => s.files.length);
  const compact = count > 0;
  const [dragging, setDragging] = useState(false);
  const [skipped, setSkipped] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  const add = (files: Upload[]) => setSkipped(skippedMessage(addFiles(files)));
  const onPick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const picked = [...(event.target.files ?? [])].map((file) => ({
      file,
      path: file.webkitRelativePath || file.name,
    }));
    add(picked.filter(({ path }) => !path.split("/").slice(0, -1).some(isIgnoredFolder)));
    event.target.value = "";
  };

  const buttons = (
    <>
      <Button
        look={compact ? "secondary" : "primary"}
        onClick={() => fileInput.current?.click()}
      >
        {compact ? "Add files" : "Choose files"}
      </Button>
      <Button icon="folder" onClick={() => folderInput.current?.click()}>
        {compact ? "Add a folder" : "Choose a folder"}
      </Button>
    </>
  );

  return (
    <Step index={0} action={compact && buttons}>
      <div className="space-y-3">
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
              setDragging(false);
            }
          }}
          onDrop={async (event) => {
            event.preventDefault();
            setDragging(false);
            add(await droppedFiles(event.dataTransfer));
          }}
          className={`flex rounded-2xl border-2 border-dashed transition-colors ${
            dragging ? "border-accent bg-accent-soft" : "border-line"
          } ${
            compact
              ? "items-center px-4 py-3"
              : "flex-col items-center gap-5 px-6 py-16 text-center sm:py-24"
          }`}
        >
          {!compact && <Icon name="upload" className="size-9 text-muted" />}
          <div className="min-w-0">
            <p className={compact ? "text-sm font-medium" : "text-lg font-semibold"}>
              {compact ? `${plural(count, "file")} added` : "Drop files or a folder here"}
              {compact && (
                <span className="ml-2 font-normal text-muted">Drop more here</span>
              )}
            </p>
            {!compact && (
              <p className="mt-1.5 text-sm text-muted">
                PDF, Word, PowerPoint, Excel, CSV, web pages, e-books, text, code, images,
                audio, and video
              </p>
            )}
          </div>
          {!compact && (
            <div className="flex flex-wrap justify-center gap-2">{buttons}</div>
          )}
        </div>

        <input
          ref={fileInput}
          type="file"
          multiple
          hidden
          accept={ACCEPTED_EXTENSIONS.join(",")}
          onChange={onPick}
        />
        <input
          ref={(input) => {
            folderInput.current = input;
            input?.setAttribute("webkitdirectory", "");
          }}
          type="file"
          multiple
          hidden
          onChange={onPick}
        />

        {skipped && (
          <Notice
            action={
              <IconButton icon="close" label="Dismiss" onClick={() => setSkipped("")} />
            }
          >
            {skipped}
          </Notice>
        )}
      </div>
    </Step>
  );
}
