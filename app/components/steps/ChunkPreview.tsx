"use client";

import { memo, useEffect, useRef, useState } from "react";
import { deleteChunk, editChunk } from "@/app/lib/actions";
import { plural } from "@/app/lib/format";
import { useAppStore } from "@/app/lib/store";
import { countTokens } from "@/app/lib/tokenizer";
import type { Chunk, FileKind } from "@/app/lib/types";
import Icon from "../icons";
import KindIcon from "../KindIcon";
import Preview, { PREVIEW_TEXT, PreviewItem } from "../Preview";
import { IconButton, LinkButton } from "../ui";

const PAGE_SIZE = 100;

interface Document {
  id: string;
  name: string;
  /** Not set for the merged document. */
  kind?: FileKind;
  chunks: Chunk[];
}

/** The documents, with the chunks of the open one under it, and one chunk to read or edit. */
export default function ChunkPreview() {
  const files = useAppStore((s) => s.files);
  const chunks = useAppStore((s) => s.chunks);
  const size = useAppStore((s) => s.chunking.size);
  const merge = useAppStore((s) => s.chunking.merge);
  // A position, because new settings replace the chunks while this one is open.
  const [picked, setPicked] = useState({ documentId: "", index: 0 });

  const chunked = files.filter((file) => file.isChunked);
  if (chunked.length === 0) return null;
  const documents: Document[] = merge
    ? [{ id: "merged", name: "Merged document", chunks }]
    : chunked.map(({ id, file, kind }) => ({
        id,
        kind,
        name: file.name,
        chunks: chunks.filter(({ fileIds }) => fileIds[0] === id),
      }));

  const open = documents.find(({ id }) => id === picked.documentId) ?? documents[0];
  const shown = open.chunks;
  const index = Math.max(0, Math.min(picked.index, shown.length - 1));
  const chunk: Chunk | undefined = shown[index];
  const tokens = chunk ? countTokens(chunk.text) : 0;
  const go = (to: number) => setPicked({ documentId: open.id, index: to });

  // The arrows carry on into the next or previous document that has chunks.
  const position = documents.indexOf(open);
  const next = documents.slice(position + 1).find((item) => item.chunks.length > 0);
  const previous = documents
    .slice(0, position)
    .findLast((item) => item.chunks.length > 0);
  const hasNext = index < shown.length - 1 || !!next;
  const hasPrevious = index > 0 || !!previous;
  const goNext = () => {
    if (index < shown.length - 1) go(index + 1);
    else if (next) setPicked({ documentId: next.id, index: 0 });
  };
  const goPrevious = () => {
    if (index > 0) go(index - 1);
    else if (previous) {
      setPicked({ documentId: previous.id, index: previous.chunks.length - 1 });
    }
  };
  const sources = merge
    ? chunked.filter(({ id }) => chunk?.fileIds.includes(id)).map(({ file }) => file.name)
    : [];

  return (
    <Preview
      list={
        <ul className="space-y-0.5">
          {documents.map((item) => (
            <li key={item.id}>
              <button
                type="button"
                aria-expanded={item === open}
                title={item.name}
                onClick={() => setPicked({ documentId: item.id, index: 0 })}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-sm transition-colors hover:bg-line/50 aria-expanded:font-medium"
              >
                {item.kind && <KindIcon kind={item.kind} />}
                <span className="min-w-0 flex-1 truncate">{item.name}</span>
                <span className="shrink-0 rounded-full bg-accent/25 px-2 py-0.5 text-xs font-semibold text-accent-text tabular-nums">
                  {plural(item.chunks.length, "chunk")}
                </span>
                <Icon
                  name="chevron"
                  className={`size-3.5 text-muted ${item === open ? "" : "-rotate-90"}`}
                />
              </button>
              {item === open && (
                <ChunkRows key={open.id} chunks={shown} current={index} onPick={go} />
              )}
            </li>
          ))}
        </ul>
      }
      title={
        chunk ? (
          <>
            Chunk {index + 1}
            <span className="font-normal text-muted">
              {" "}
              of {shown.length}
              {sources.length > 0 && `, from ${sources.join(" and ")}`}
            </span>
          </>
        ) : (
          open.name
        )
      }
      tools={
        chunk && (
          <>
            <span className="shrink-0 text-muted tabular-nums">
              {chunk.edited && "Edited, "}
              <span className={tokens > size ? "text-danger" : ""}>
                {plural(tokens, "token")}
              </span>
            </span>
            <div className="-mr-2 flex shrink-0">
              <IconButton
                icon="chevron"
                label="Previous chunk"
                className="rotate-90"
                disabled={!hasPrevious}
                onClick={goPrevious}
              />
              <IconButton
                icon="chevron"
                label="Next chunk"
                className="-rotate-90"
                disabled={!hasNext}
                onClick={goNext}
              />
              <IconButton
                icon="trash"
                label={`Delete chunk ${index + 1}`}
                onClick={() => deleteChunk(chunk.id)}
              />
            </div>
          </>
        )
      }
    >
      {chunk ? (
        <textarea
          key={chunk.id}
          aria-label={`Chunk ${index + 1} of ${open.name}`}
          value={chunk.text}
          onChange={(event) => editChunk(chunk.id, event.target.value)}
          className={PREVIEW_TEXT}
        />
      ) : (
        <p className="px-4 py-10 text-center text-sm text-muted">
          This document has no chunks. Check its text in step 3.
        </p>
      )}
    </Preview>
  );
}

function ChunkRows({
  chunks,
  current,
  onPick,
}: {
  chunks: Chunk[];
  current: number;
  onPick: (index: number) => void;
}) {
  const [limit, setLimit] = useState(PAGE_SIZE);
  const listRef = useRef<HTMLOListElement>(null);
  const count = Math.max(limit, current + 1);

  // Keeps the open chunk visible in the list, without scrolling the page.
  useEffect(() => {
    const row = listRef.current?.children[current]?.getBoundingClientRect();
    const box = listRef.current?.closest("[data-preview-list]");
    if (!row || !box) return;
    const { top, bottom } = box.getBoundingClientRect();
    if (row.top < top) box.scrollTop -= top - row.top + 8;
    else if (row.bottom > bottom) box.scrollTop += row.bottom - bottom + 8;
  }, [current]);

  return (
    <>
      <ol ref={listRef} className="mt-0.5 mb-1.5 ml-5 border-l border-line pl-1.5">
        {chunks.slice(0, count).map((chunk, index) => (
          <li key={chunk.id}>
            <PreviewItem isCurrent={index === current} onClick={() => onPick(index)}>
              <ChunkLabel text={chunk.text} number={index + 1} />
            </PreviewItem>
          </li>
        ))}
      </ol>
      {chunks.length > count && (
        <LinkButton
          className="mb-2 ml-8 text-xs"
          onClick={() => setLimit(count + PAGE_SIZE)}
        >
          Show {Math.min(PAGE_SIZE, chunks.length - count)} more
        </LinkButton>
      )}
    </>
  );
}

const ChunkLabel = memo(function ChunkLabel({
  text,
  number,
}: {
  text: string;
  number: number;
}) {
  return (
    <>
      <span className="min-w-4 text-xs text-muted tabular-nums">{number}</span>
      <span className="min-w-0 flex-1 truncate">{text.slice(0, 80)}</span>
      <span className="text-xs font-normal text-muted tabular-nums">
        {countTokens(text)}
      </span>
    </>
  );
});
