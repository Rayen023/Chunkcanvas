"use client";

import { useState } from "react";
import { hasManualChanges, setContent } from "@/app/lib/actions";
import { downloadString, downloadZip } from "@/app/lib/downloads";
import { textName, wasRead } from "@/app/lib/files";
import { plural } from "@/app/lib/format";
import { useAppStore } from "@/app/lib/store";
import KindIcon from "../KindIcon";
import Preview, { PREVIEW_TEXT, PreviewItem } from "../Preview";
import { Button, Notice } from "../ui";
import FailedPages from "./FailedPages";
import Step from "./Step";

export default function ReviewText() {
  const files = useAppStore((s) => s.files);
  const [picked, setPicked] = useState("");
  const readFiles = files.filter(wasRead);
  const file = readFiles.find(({ id }) => id === picked) ?? readFiles[0];
  if (!file) return null;

  const download = () => {
    const texts = readFiles
      .filter(({ content }) => content.trim())
      .map(({ file, content }) => [textName(file.name), content] as const);
    if (texts.length === 1)
      void downloadString(texts[0][1], texts[0][0], "text/markdown");
    else void downloadZip(Object.fromEntries(texts), "documents.zip");
  };

  return (
    <Step
      index={2}
      status={
        readFiles.length > 1
          ? `${plural(readFiles.length, "parsed file")}. Click one to see its text.`
          : "1 parsed file"
      }
      downloads={
        <Button icon="download" onClick={download}>
          Text (Markdown)
        </Button>
      }
    >
      <div className="space-y-3">
        {hasManualChanges([file]) && (
          <Notice>
            You changed some chunks by hand. Changing the text here makes new chunks and
            drops those changes.
          </Notice>
        )}
        <FailedPages file={file} />
        <Preview
          list={
            <ul className="space-y-0.5">
              {readFiles.map((item) => (
                <li key={item.id}>
                  <PreviewItem
                    isCurrent={item === file}
                    title={item.file.name}
                    onClick={() => setPicked(item.id)}
                  >
                    <KindIcon kind={item.kind} />
                    <span className="min-w-0 flex-1 truncate">{item.file.name}</span>
                  </PreviewItem>
                </li>
              ))}
            </ul>
          }
          title={file.file.name}
        >
          <textarea
            key={file.id}
            aria-label={`Text of ${file.file.name}`}
            placeholder="No text was found in this file. You can type it here."
            value={file.content}
            onChange={(event) => setContent(file.id, event.target.value)}
            className={PREVIEW_TEXT}
          />
        </Preview>
      </div>
    </Step>
  );
}
