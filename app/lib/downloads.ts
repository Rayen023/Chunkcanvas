import { SOURCE_SEPARATOR, stemOf } from "./files";
import { useAppStore } from "./store";
import type { VectorRecord } from "./types";

export async function downloadJson(data: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: "application/json",
  });
  const { saveAs } = await import("file-saver");
  saveAs(blob, filename);
}

/** Saves chunks in the same format that the generated scripts read and write. */
export function downloadChunks(
  chunks: (Omit<VectorRecord, "vector"> & Partial<VectorRecord>)[],
) {
  const { files, embedding } = useAppStore.getState();
  const vector = chunks[0]?.vector;
  const name = files.length === 1 ? stemOf(files[0].file.name) : "documents";
  void downloadJson(
    {
      metadata: {
        source_files: [
          ...new Set(chunks.flatMap((chunk) => chunk.filename.split(SOURCE_SEPARATOR))),
        ],
        num_chunks: chunks.length,
        ...(vector && {
          embedding_model: embedding.models[embedding.provider],
          embedding_dimensions: vector.length,
        }),
      },
      chunks: chunks.map((chunk, index) => ({
        index,
        source_file: chunk.filename,
        chunk_index: chunk.chunkIndex,
        text: chunk.text,
        ...(chunk.vector && { embedding: chunk.vector }),
      })),
    },
    `${name}_${vector ? "embeddings" : "chunks"}.json`,
  );
}

export async function downloadString(
  content: string,
  filename: string,
  mimeType = "text/plain",
) {
  const blob = new Blob([content], { type: mimeType });
  const { saveAs } = await import("file-saver");
  saveAs(blob, filename);
}

export async function downloadZip(files: Record<string, string>, zipFilename: string) {
  const JSZip = (await import("jszip")).default;
  const zip = new JSZip();

  for (const [name, content] of Object.entries(files)) {
    zip.file(name, content);
  }

  const blob = await zip.generateAsync({ type: "blob" });
  const { saveAs } = await import("file-saver");
  saveAs(blob, zipFilename);
}
