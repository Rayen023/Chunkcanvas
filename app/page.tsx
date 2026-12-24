"use client";

import Settings from "./components/Settings";
import Sidebar from "./components/Sidebar";
import Chunking from "./components/steps/Chunking";
import Embeddings from "./components/steps/Embeddings";
import ParseFiles from "./components/steps/ParseFiles";
import ReviewText from "./components/steps/ReviewText";
import ScriptButton from "./components/steps/ScriptButton";
import UploadFiles from "./components/steps/UploadFiles";
import VectorDatabase from "./components/steps/VectorDatabase";
import { useServerDetection } from "./lib/local-servers";
import { useStepStates } from "./lib/steps";

const PANELS = [
  UploadFiles,
  ParseFiles,
  ReviewText,
  Chunking,
  Embeddings,
  VectorDatabase,
];

export default function Home() {
  useServerDetection();
  const lastOpen = useStepStates().findLastIndex((state) => state !== "locked");

  return (
    <div className="min-h-dvh lg:flex">
      <Sidebar />
      {/* The space at the end lets the last step scroll to the top. */}
      <main className="min-w-0 flex-1 px-4 pb-[45dvh] sm:px-8 lg:px-12">
        <div className="mx-auto max-w-4xl">
          <h1 className="sr-only">ChunkCanvas</h1>
          {PANELS.slice(0, lastOpen + 1).map((Panel, index) => (
            <Panel key={index} />
          ))}
          {lastOpen === PANELS.length - 1 && (
            <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl bg-surface p-5">
              <div className="min-w-0 flex-1 basis-72">
                <h2 className="font-semibold">Run all steps on other files</h2>
                <p className="mt-1 text-sm text-muted">
                  One Python script that reads, splits, embeds, and uploads with the
                  settings on this page. API keys are not included.
                </p>
              </div>
              <ScriptButton scope="all" />
            </section>
          )}
        </div>
      </main>
      <Settings />
    </div>
  );
}
