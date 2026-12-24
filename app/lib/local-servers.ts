import { useEffect } from "react";
import { create } from "zustand";
import { useIsLocalMode } from "./local-mode";
import { useAppStore } from "./store";
import type { ServerName } from "./types";
import { chromaRequest } from "./vectordb/chroma";

export type ServerStatus = "unknown" | "up" | "down";

/** A path that only the right server answers. */
const HEALTH_PATHS: Record<Exclude<ServerName, "chroma">, string> = {
  ollama: "/api/tags",
  vllm: "/v1/models",
  vllmAudio: "/v1/models",
  vllmEmbeddings: "/v1/models",
  docling: "/health",
  faiss: "/health",
};

const RECHECK_MS = 30_000;

export const useServerStatus = create<Record<ServerName, ServerStatus>>(() => ({
  ollama: "unknown",
  vllm: "unknown",
  vllmAudio: "unknown",
  vllmEmbeddings: "unknown",
  docling: "unknown",
  chroma: "unknown",
  faiss: "unknown",
}));

async function isUp(server: ServerName, url: string): Promise<boolean> {
  if (!url) return false;
  try {
    if (server === "chroma") {
      await chromaRequest({ mode: "local", server: url }, "/api/v2/heartbeat");
      return true;
    }
    const res = await fetch(url + HEALTH_PATHS[server], {
      signal: AbortSignal.timeout(4000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function checkServers(): Promise<void> {
  const { servers } = useAppStore.getState();
  await Promise.all(
    (Object.keys(servers) as ServerName[]).map(async (server) => {
      const up = await isUp(server, servers[server]);
      if (useAppStore.getState().servers[server] !== servers[server]) return;
      useServerStatus.setState({ [server]: up ? "up" : "down" });
    }),
  );
}

/** Looks for local servers on load, when an address changes, and when the tab regains focus. */
export function useServerDetection(): void {
  const isLocal = useIsLocalMode();
  const servers = useAppStore((s) => s.servers);

  useEffect(() => {
    if (!isLocal) return;
    let checkedAt = 0;
    const check = () => {
      checkedAt = Date.now();
      void checkServers();
    };
    const timer = setTimeout(check, 500);
    const onFocus = () => {
      if (Date.now() - checkedAt > RECHECK_MS) check();
    };
    window.addEventListener("focus", onFocus);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("focus", onFocus);
    };
  }, [isLocal, servers]);
}
