import { useEffect, useState } from "react";
import { chunksWithoutVectors, filesToChunk } from "./actions";
import { wasRead } from "./files";
import { useAppStore } from "./store";

export const STEPS = [
  {
    title: "Upload files",
    short: "Drop files or a whole folder.",
    detail:
      "PDF, Word, PowerPoint, Excel, CSV, web pages, e-books, text, code, images, audio, and video.",
  },
  {
    title: "Configure and parse",
    short: "Choose how each type of file is read.",
    detail:
      "Then click Parse. Scans and media need OpenRouter, Ollama, vLLM, or Docling.",
  },
  {
    title: "Review parsed text",
    short: "Check and correct the text before it is split.",
    detail: "Changes here update the chunks. You can download the text as Markdown.",
  },
  {
    title: "Chunking",
    short: "Set the chunk size, overlap, and separators.",
    detail:
      "Click Create chunks. After that, they update as you change settings. You can edit or delete any chunk, or merge all documents into one.",
  },
  {
    title: "Embeddings",
    short: "Turn each chunk into a vector.",
    detail:
      "Use OpenRouter, Voyage AI, Cohere, Ollama, or vLLM. The dimensions must match your index.",
  },
  {
    title: "Vector database",
    short: "Upload the chunks and vectors.",
    detail: "Pinecone, Chroma, MongoDB Atlas, or FAISS, with your own field names.",
  },
];

export type StepState = "locked" | "open" | "done";

export const stepId = (index: number) => `step-${index + 1}`;

export function useStepStates(): StepState[] {
  const state = useAppStore();
  const { files, chunks, uploaded } = state;
  const hasFiles = files.length > 0;
  const hasText = files.some(wasRead);
  const hasChunks = chunks.length > 0;
  const isRead = hasFiles && files.every((file) => file.status === "done");
  const isChunked = isRead && hasChunks && filesToChunk(files).length === 0;
  const isEmbedded = hasChunks && chunksWithoutVectors(state).length === 0;

  const stateOf = (isOpen: boolean, isDone: boolean): StepState =>
    isDone ? "done" : isOpen ? "open" : "locked";
  return [
    stateOf(true, hasFiles),
    stateOf(hasFiles, isRead),
    stateOf(hasText, isChunked),
    stateOf(hasText, isChunked),
    stateOf(hasChunks, isEmbedded),
    stateOf(hasChunks, isEmbedded && uploaded === chunks),
  ];
}

/** The step at the top of the page while scrolling. */
export function useCurrentStep(): number {
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const update = () => {
      let last = 0;
      STEPS.forEach((_, index) => {
        const top = document.getElementById(stepId(index))?.getBoundingClientRect().top;
        if (top !== undefined && top < window.innerHeight * 0.3) last = index;
      });
      setCurrent(last);
    };
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      window.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  return current;
}
