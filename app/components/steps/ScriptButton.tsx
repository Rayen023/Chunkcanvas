"use client";

import { downloadZip } from "@/app/lib/downloads";
import { useIsLocalMode } from "@/app/lib/local-mode";
import { generateScript, type ScriptScope } from "@/app/lib/script-generator";
import { useAppStore } from "@/app/lib/store";
import { Button } from "../ui";

const LABELS: Record<ScriptScope, string> = {
  read: "Generate a script for parsing",
  chunk: "Generate a script for chunking",
  embed: "Generate a script for embeddings",
  upload: "Generate a script for the upload",
  all: "Generate full script",
};

/** Downloads Python that repeats one step, or all of them, with the current settings. */
export default function ScriptButton({ scope }: { scope: ScriptScope }) {
  const isLocal = useIsLocalMode();
  const isAll = scope === "all";
  return (
    <Button
      icon="code"
      look="script"
      className="h-9"
      aria-label={LABELS[scope]}
      title={isAll ? undefined : "Python that repeats only this step on other files"}
      onClick={() => {
        const state = useAppStore.getState();
        const mode = isLocal ? state.chroma.mode : "cloud";
        const script = generateScript(
          { ...state, chroma: { ...state.chroma, mode } },
          scope,
        );
        void downloadZip(script, `chunkcanvas_${isAll ? "pipeline" : scope}.zip`);
      }}
    >
      {isAll ? LABELS.all : "Generate script"}
    </Button>
  );
}
