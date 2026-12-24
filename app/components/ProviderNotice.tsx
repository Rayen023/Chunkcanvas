"use client";

import { useIsLocalMode } from "@/app/lib/local-mode";
import { openSettings, useProviderState, type Needs } from "@/app/lib/providers";
import { useAppStore } from "@/app/lib/store";
import { Button, LinkButton, Notice } from "./ui";

/** Says what the chosen provider still needs, with a way to add it. */
export default function ProviderNotice({
  label,
  needs,
  compact,
}: {
  label: string;
  needs: Needs;
  /** Only a button, for a row that already shows the provider and its state. */
  compact?: boolean;
}) {
  const servers = useAppStore((s) => s.servers);
  const isLocal = useIsLocalMode();
  const { ready, note } = useProviderState()(needs);
  if (!needs || ready || note === "Checking") return null;

  const openField = () => openSettings(needs);

  if ("server" in needs && !isLocal) {
    if (compact) return null;
    return (
      <Notice
        action={
          <a
            href="https://github.com/Rayen023/chunkcanvas"
            target="_blank"
            rel="noreferrer"
            className="font-medium text-accent-text underline underline-offset-2 hover:no-underline"
          >
            How to run it
          </a>
        }
      >
        {label} works when ChunkCanvas runs on your computer.
      </Notice>
    );
  }

  const isServer = "server" in needs;
  if (compact) {
    return (
      <Button look="primary" onClick={openField}>
        {"key" in needs ? "Add key" : "Set address"}
      </Button>
    );
  }
  const missing =
    "custom" in needs
      ? "a base URL"
      : "key" in needs && needs.key === "mongodb"
        ? "a connection string"
        : "an API key";
  return (
    <Notice
      action={
        <LinkButton onClick={openField}>
          {isServer ? "Change the address" : "Open Settings"}
        </LinkButton>
      }
    >
      {isServer
        ? `${label} is not running at ${servers[needs.server]}.`
        : `${label} needs ${missing}.`}
    </Notice>
  );
}
