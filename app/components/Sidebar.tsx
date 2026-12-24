"use client";

import Image from "next/image";
import { useEffect, useId, useState } from "react";
import { startOver } from "@/app/lib/actions";
import {
  fieldOf,
  openSettings,
  useProviderGroups,
  useProviderState,
  type ProviderItem,
} from "@/app/lib/providers";
import {
  STEPS,
  stepId,
  useCurrentStep,
  useStepStates,
  type StepState,
} from "@/app/lib/steps";
import { updateGroup, useAppStore } from "@/app/lib/store";
import Icon from "./icons";
import ThemeToggle from "./ThemeToggle";
import { IconButton } from "./ui";

const MIN_WIDTH = 220;
const MAX_WIDTH = 480;

/**
 * On a wide screen this can be resized, or collapsed to step numbers. On a small
 * one it stays closed until the menu button opens it over the page.
 */
export default function Sidebar() {
  const { collapsed, width } = useAppStore((s) => s.sidebar);
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  const wide = collapsed ? "lg:hidden" : "";

  return (
    <>
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-surface px-3 lg:hidden">
        <div className="flex items-center gap-1.5">
          <IconButton
            icon="menu"
            label="Open the menu"
            aria-expanded={drawerOpen}
            onClick={() => setDrawerOpen(true)}
          />
          <Brand />
        </div>
        <SettingsButton />
      </header>

      {drawerOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={() => setDrawerOpen(false)}
        />
      )}

      <aside
        aria-label="Steps and providers"
        style={{ "--width": `${width}px` } as React.CSSProperties}
        className={`fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-line bg-surface transition-[translate,visibility] duration-200 lg:visible lg:sticky lg:top-0 lg:z-20 lg:h-dvh lg:max-w-none lg:translate-x-0 lg:transition-none ${
          drawerOpen ? "" : "invisible -translate-x-full"
        } ${collapsed ? "lg:w-15" : "lg:w-(--width)"}`}
      >
        <div
          className={`flex shrink-0 items-center justify-between px-3 pt-3 pb-2 ${
            collapsed ? "lg:flex-col lg:gap-2" : ""
          }`}
        >
          <div className="min-w-0 px-1">
            <Brand nameClass={wide} />
          </div>
          <IconButton
            icon="close"
            label="Close the menu"
            className="lg:hidden"
            onClick={() => setDrawerOpen(false)}
          />
          <IconButton
            icon="sidebar"
            label={collapsed ? "Expand the sidebar" : "Collapse the sidebar"}
            aria-expanded={!collapsed}
            className="max-lg:hidden hover:bg-line/50"
            onClick={() => updateGroup("sidebar", { collapsed: !collapsed })}
          />
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 pt-2 pb-5">
          <StartOver textClass={wide} />
          <StepList textClass={wide} onPick={() => setDrawerOpen(false)} />
          <div className={wide}>
            <Providers />
          </div>
        </div>

        <div
          className={`flex shrink-0 items-center justify-between border-t border-line px-3 py-2 ${
            collapsed ? "lg:flex-col" : ""
          }`}
        >
          <SettingsButton textClass={wide} />
          <div className="flex items-center">
            <a
              href="https://github.com/Rayen023/chunkcanvas"
              target="_blank"
              rel="noreferrer"
              className={`rounded-lg px-2 py-2 text-sm text-muted transition-colors hover:text-ink ${wide}`}
            >
              GitHub
            </a>
            <ThemeToggle />
          </div>
        </div>

        {!collapsed && <ResizeHandle width={width} />}
      </aside>
    </>
  );
}

function Brand({ nameClass = "" }: { nameClass?: string }) {
  return (
    <div className="flex items-center gap-2.5 font-semibold">
      <Image src="/icon.svg" alt="" width={26} height={26} unoptimized />
      <span className={`truncate ${nameClass}`}>ChunkCanvas</span>
    </div>
  );
}

function SettingsButton({ textClass = "" }: { textClass?: string }) {
  return (
    <button
      type="button"
      title="Settings"
      onClick={() => openSettings()}
      className="inline-flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted transition-colors hover:bg-line/50 hover:text-ink"
    >
      <Icon name="settings" className="size-[1.125rem]" />
      <span className={textClass || undefined}>Settings</span>
    </button>
  );
}

const BADGES: Record<StepState, string> = {
  done: "bg-accent text-on-accent",
  open: "bg-line text-ink",
  locked: "border border-line text-muted",
};

function StepList({ textClass, onPick }: { textClass: string; onPick: () => void }) {
  const states = useStepStates();
  const current = useCurrentStep();

  return (
    <nav aria-label="Steps">
      <ol className="space-y-2">
        {STEPS.map(({ title, short, detail }, index) => {
          const state = states[index];
          const isCurrent = index === current;
          return (
            <li key={title}>
              <button
                type="button"
                title={textClass ? title : undefined}
                aria-label={title}
                disabled={state === "locked"}
                aria-current={isCurrent ? "step" : undefined}
                onClick={() => {
                  onPick();
                  document.getElementById(stepId(index))?.scrollIntoView();
                }}
                className="w-full rounded-lg px-1.5 py-2.5 text-left text-sm text-ink transition-colors enabled:hover:bg-line/50 disabled:cursor-not-allowed disabled:text-muted aria-[current=step]:bg-accent-soft"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold tabular-nums ${BADGES[state]}`}
                  >
                    {state === "done" ? (
                      <Icon name="check" className="size-3.5" />
                    ) : (
                      index + 1
                    )}
                  </span>
                  <span
                    className={`min-w-0 truncate ${isCurrent ? "font-medium" : ""} ${textClass}`}
                  >
                    {title}
                  </span>
                </span>
                {isCurrent && (
                  <span className={`mt-1.5 ml-8.5 block space-y-1 text-xs ${textClass}`}>
                    <span className="block text-ink">{short}</span>
                    <span className="block text-muted">{detail}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}

function StartOver({ textClass }: { textClass: string }) {
  const hasFiles = useAppStore((s) => s.files.length > 0);
  return (
    <button
      type="button"
      aria-label="Start over"
      title="Remove all files and chunks"
      disabled={!hasFiles}
      onClick={() => {
        if (window.confirm("Remove all files and chunks?")) {
          startOver();
          window.scrollTo({ top: 0 });
        }
      }}
      className="mb-5 flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-accent bg-page text-sm font-medium text-accent-text transition-colors enabled:hover:bg-accent-soft disabled:cursor-not-allowed disabled:border-line disabled:text-muted"
    >
      <Icon name="refresh" />
      <span className={textClass || undefined}>Start over</span>
    </button>
  );
}

function Providers() {
  const { openGroups } = useAppStore((s) => s.sidebar);
  return (
    <div className="mt-6 space-y-2">
      {useProviderGroups().map(({ id, title, items }) => (
        <ProviderList
          key={id}
          title={title}
          items={items}
          isOpen={openGroups.includes(id)}
          onToggle={(isOpen) =>
            updateGroup("sidebar", {
              openGroups: isOpen
                ? [...openGroups, id]
                : openGroups.filter((group) => group !== id),
            })
          }
        />
      ))}
    </div>
  );
}

function ProviderList({
  title,
  items,
  isOpen,
  onToggle,
}: {
  title: string;
  items: ProviderItem[];
  isOpen: boolean;
  onToggle: (isOpen: boolean) => void;
}) {
  const stateOf = useProviderState();
  const listId = useId();
  const readyCount = items.filter(({ needs }) => stateOf(needs).ready).length;

  return (
    <section className="rounded-lg border border-line bg-page">
      <h2>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => onToggle(!isOpen)}
          className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm font-medium transition-colors hover:bg-line/40"
        >
          <span className="min-w-0 flex-1 truncate text-left">{title}</span>
          <span
            className={`text-xs font-normal tabular-nums ${
              readyCount > 0 ? "text-success" : "text-muted"
            }`}
          >
            {readyCount} of {items.length} ready
          </span>
          <Icon
            name="chevron"
            className={`size-4 text-muted ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      </h2>
      <ul id={listId} hidden={!isOpen} className="px-1 pb-1.5">
        {items.map(({ label, needs }) => {
          const { ready, note } = stateOf(needs);
          return (
            <li key={fieldOf(needs)}>
              <button
                type="button"
                onClick={() => openSettings(needs)}
                className="flex w-full items-center justify-between gap-3 rounded-md px-2 py-1.5 text-left text-sm transition-colors hover:bg-line/50"
              >
                <span className="min-w-0 truncate">{label}</span>
                <span
                  className={`flex shrink-0 items-center gap-1.5 text-xs ${
                    ready ? "text-success" : "text-muted"
                  }`}
                >
                  <span
                    aria-hidden
                    className={`size-1.5 rounded-full ${ready ? "bg-success" : "bg-field"}`}
                  />
                  {note}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ResizeHandle({ width }: { width: number }) {
  const resize = (next: number) =>
    updateGroup("sidebar", { width: Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, next)) });

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the sidebar"
      aria-valuenow={width}
      aria-valuemin={MIN_WIDTH}
      aria-valuemax={MAX_WIDTH}
      tabIndex={0}
      onPointerDown={(event) => {
        event.preventDefault();
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          resize(Math.round(event.clientX));
        }
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") resize(width - 16);
        else if (event.key === "ArrowRight") resize(width + 16);
        else return;
        event.preventDefault();
      }}
      className="absolute inset-y-0 -right-1 w-2 cursor-col-resize touch-none transition-colors hover:bg-accent/50 active:bg-accent max-lg:hidden"
    />
  );
}
