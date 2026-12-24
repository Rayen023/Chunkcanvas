"use client";

import {
  createChunks,
  filesToChunk,
  numberedChunks,
  setChunking,
} from "@/app/lib/actions";
import { DEFAULT_CHUNKING } from "@/app/lib/constants";
import { downloadChunks } from "@/app/lib/downloads";
import { plural } from "@/app/lib/format";
import { useAppStore } from "@/app/lib/store";
import { confirmNewChunks } from "../confirm";
import { Button, Field, LinkButton, Notice, NumberInput, Switch } from "../ui";
import ChunkPreview from "./ChunkPreview";
import Separators from "./Separators";
import Step from "./Step";

export default function Chunking() {
  const files = useAppStore((s) => s.files);
  const chunkCount = useAppStore((s) => s.chunks.length);
  const chunkedCount = files.filter((file) => file.isChunked).length;
  const waiting = filesToChunk(files).length;
  const merge = useAppStore((s) => s.chunking.merge);

  const create = () => {
    // Merged files are all split again when one is added.
    if (!merge || confirmNewChunks(files)) createChunks();
  };

  return (
    <Step
      index={3}
      action={
        waiting > 0 || chunkedCount === 0 ? (
          <Button look="primary" disabled={waiting === 0} onClick={create}>
            Create chunks
          </Button>
        ) : (
          <p className="flex items-center gap-2 text-sm font-medium text-success">
            <span className="size-2 rounded-full bg-success" />
            Changes appear live
          </p>
        )
      }
      script="chunk"
      status={
        <>
          {chunkedCount > 0 && (
            <>
              <strong className="text-base font-semibold text-ink">
                {plural(chunkCount, "chunk")}
              </strong>{" "}
              from {plural(chunkedCount, merge ? "merged document" : "document")}
            </>
          )}
          {chunkedCount > 0 && waiting > 0 && ", "}
          {waiting > 0 && `${plural(waiting, "document")} without chunks`}
        </>
      }
      downloads={
        <Button
          icon="download"
          disabled={chunkCount === 0}
          onClick={() => downloadChunks(numberedChunks(useAppStore.getState()))}
        >
          Chunks (JSON)
        </Button>
      }
    >
      <div className="space-y-5">
        <ChunkSettings />
        {chunkedCount > 0 && <ChunkPreview />}
      </div>
    </Step>
  );
}

function ChunkSettings() {
  const chunking = useAppStore((s) => s.chunking);
  const hasChanges = useAppStore((s) => s.files.some((file) => file.chunksChanged));
  const isDefault = JSON.stringify(chunking) === JSON.stringify(DEFAULT_CHUNKING);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid w-full max-w-md grid-cols-2 gap-4">
          <Field label="Chunk size (tokens)">
            {(id) => (
              <NumberInput
                id={id}
                min={20}
                max={32000}
                step={32}
                value={chunking.size}
                onChange={(size) => setChunking({ size })}
              />
            )}
          </Field>
          <Field label="Overlap (tokens)">
            {(id) => (
              <NumberInput
                id={id}
                min={0}
                max={Math.floor(chunking.size / 2)}
                step={10}
                value={Math.min(chunking.overlap, Math.floor(chunking.size / 2))}
                onChange={(overlap) => setChunking({ overlap })}
              />
            )}
          </Field>
        </div>
        {!isDefault && (
          <LinkButton
            className="ml-auto text-sm"
            onClick={() => setChunking(DEFAULT_CHUNKING)}
          >
            Use the original settings
          </LinkButton>
        )}
      </div>
      <Separators />
      <Switch
        label="Merge all documents into one"
        hint="The end of one document and the start of the next can be in the same chunk."
        checked={chunking.merge}
        onChange={(merge) => {
          if (confirmNewChunks(useAppStore.getState().files)) setChunking({ merge });
        }}
      />
      {hasChanges && (
        <Notice>
          You changed some chunks by hand. Changing these settings makes new chunks and
          drops those changes.
        </Notice>
      )}
    </div>
  );
}
