"use client";

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import {
  addCustomService,
  closeSettings,
  removeCustomService,
  updateCustomService,
} from "@/app/lib/actions";
import { DEFAULT_SERVERS } from "@/app/lib/constants";
import { useIsLocalMode } from "@/app/lib/local-mode";
import { checkServers } from "@/app/lib/local-servers";
import {
  fieldOf,
  KEY_URLS,
  useProviderGroups,
  useProviderState,
  type ProviderItem,
} from "@/app/lib/providers";
import { updateGroup, useAppStore } from "@/app/lib/store";
import type { CustomId, KeyName, ServerName } from "@/app/lib/types";
import Icon from "./icons";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  LinkButton,
  SecretInput,
  TextInput,
} from "./ui";

export default function Settings() {
  const open = useAppStore((s) => s.settingsOpen);
  const dialogRef = useRef<HTMLDialogElement>(null);

  // This runs before the content puts the focus on a field.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (open && !dialog?.open) dialog?.showModal();
    if (!open && dialog?.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="settings-title"
      onClose={closeSettings}
      onClick={(event) => {
        if (event.target === event.currentTarget) closeSettings();
      }}
      className="m-auto max-h-[min(46rem,calc(100dvh-2rem))] w-[calc(100vw-2rem)] max-w-xl rounded-2xl border border-line bg-page text-ink shadow-xl"
    >
      {open && <Content />}
    </dialog>
  );
}

function Content() {
  const startField = useAppStore((s) => s.settingsField);
  const rememberKeys = useAppStore((s) => s.rememberKeys);
  const servers = useAppStore((s) => s.servers);
  const groups = useProviderGroups();
  const stateOf = useProviderState();
  const isLocal = useIsLocalMode();
  const [expanded, setExpanded] = useState(startField ? [startField] : []);
  const [focused, setFocused] = useState(startField);

  const isShown = ({ needs }: ProviderItem) =>
    "custom" in needs ||
    expanded.includes(fieldOf(needs)) ||
    stateOf(needs).ready ||
    ("server" in needs && servers[needs.server] !== DEFAULT_SERVERS[needs.server]);

  const [isAdding, setIsAdding] = useState(
    () => !startField && !groups.some(({ items }) => items.some(isShown)),
  );

  useEffect(() => {
    if (!focused) return;
    const row = document.querySelector<HTMLElement>(`[data-provider="${focused}"]`);
    row?.querySelector("input")?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "center" });
  }, [focused]);

  const show = (field: string) => {
    setExpanded((fields) => [...fields, field]);
    setFocused(field);
    setIsAdding(false);
  };
  const hide = (field: string) =>
    setExpanded((fields) => fields.filter((other) => other !== field));

  return (
    <div className="px-5 pb-6 sm:px-7">
      <header className="sticky top-0 z-10 flex items-center gap-2 bg-page py-5">
        <h2 id="settings-title" className="flex-1 text-xl font-semibold">
          Settings
        </h2>
        <Button
          look="primary"
          icon="plus"
          aria-expanded={isAdding}
          onClick={() => setIsAdding(!isAdding)}
        >
          Add provider
        </Button>
        <IconButton icon="close" label="Close settings" onClick={closeSettings} />
      </header>

      {isAdding && (
        <section
          aria-label="Add a provider"
          className="mb-7 space-y-4 rounded-xl border border-accent bg-accent-soft/50 p-4"
        >
          {groups.map(({ id, title, items }) => {
            const choices = items.filter((item) => !isShown(item));
            if (id === "servers" && !isLocal) return null;
            if (id !== "models" && choices.length === 0) return null;
            return (
              <div key={id}>
                <h3 className="mb-2 text-sm font-medium">{title}</h3>
                <div className="flex flex-wrap gap-2">
                  {choices.map(({ label, needs }) => (
                    <Choice key={fieldOf(needs)} onClick={() => show(fieldOf(needs))}>
                      {label}
                    </Choice>
                  ))}
                  {id === "models" && (
                    <Choice onClick={() => show(addCustomService())}>
                      OpenAI-compatible service
                    </Choice>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      <div className="space-y-7">
        {groups.map(({ id, title, items }) => {
          const shown = items.filter(isShown);
          const isServers = id === "servers";
          if (shown.length === 0 && !isServers) return null;
          return (
            <section key={id} aria-label={title}>
              <div className="mb-2.5 flex min-h-10 items-center justify-between gap-4">
                <h3 className="font-semibold">{title}</h3>
                {isServers && isLocal && (
                  <Button icon="refresh" onClick={() => void checkServers()}>
                    Check again
                  </Button>
                )}
              </div>
              {isServers && shown.length === 0 && (
                <p className="text-sm text-muted">
                  {isLocal
                    ? "No servers detected. Running servers are added here automatically."
                    : "These work when you run ChunkCanvas on your computer."}
                </p>
              )}
              <ul className="space-y-2">
                {shown.map((item) => {
                  const field = fieldOf(item.needs);
                  return (
                    <ProviderRow
                      key={field}
                      item={item}
                      isOpen={expanded.includes(field)}
                      onToggle={() =>
                        expanded.includes(field)
                          ? hide(field)
                          : setExpanded([...expanded, field])
                      }
                      onRemoved={() => hide(field)}
                    />
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <div className="mt-7 space-y-3 border-t border-line pt-6">
        <Checkbox
          label="Remember keys in this browser. Leave this off on a shared computer."
          checked={rememberKeys}
          onChange={(event) =>
            useAppStore.setState({ rememberKeys: event.target.checked })
          }
        />
        <p className="text-sm text-muted">
          Keys go to the service they belong to and are never stored on a ChunkCanvas
          server.
        </p>
      </div>
    </div>
  );
}

function Choice({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-9 items-center gap-1.5 rounded-lg border border-field/60 bg-page px-3 text-sm transition-colors hover:border-accent hover:bg-accent-soft"
    >
      <Icon name="plus" className="size-4 text-muted" />
      {children}
    </button>
  );
}

/** One provider and its state. It opens to show what can be changed. */
function ProviderRow({
  item: { label, needs },
  isOpen,
  onToggle,
  onRemoved,
}: {
  item: ProviderItem;
  isOpen: boolean;
  onToggle: () => void;
  onRemoved: () => void;
}) {
  const { ready, note } = useProviderState()(needs);
  const field = fieldOf(needs);
  return (
    <li data-provider={field} className="rounded-lg border border-line">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex h-11 w-full items-center gap-3 rounded-lg px-3.5 text-left text-sm transition-colors hover:bg-surface"
      >
        <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
        <span
          className={`flex shrink-0 items-center gap-1.5 ${ready ? "text-success" : "text-muted"}`}
        >
          <span
            aria-hidden
            className={`size-1.5 rounded-full ${ready ? "bg-success" : "bg-field"}`}
          />
          {note}
        </span>
        <Icon
          name="chevron"
          className={`size-4 text-muted ${isOpen ? "rotate-180" : ""}`}
        />
      </button>
      {isOpen && (
        <div className="space-y-4 border-t border-line p-4">
          {"key" in needs ? (
            <KeyFields name={needs.key} label={label} onRemoved={onRemoved} />
          ) : "server" in needs ? (
            <ServerFields name={needs.server} />
          ) : (
            <ServiceFields id={needs.custom} label={label} onRemoved={onRemoved} />
          )}
        </div>
      )}
    </li>
  );
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button icon="trash" aria-label={`Remove ${label}`} onClick={onClick}>
      Remove
    </Button>
  );
}

function KeyFields({
  name,
  label,
  onRemoved,
}: {
  name: KeyName;
  label: string;
  onRemoved: () => void;
}) {
  const value = useAppStore((s) => s.keys[name]);
  const url = KEY_URLS[name];
  return (
    <>
      <Field
        label={name === "mongodb" ? "Connection string" : "API key"}
        hint={
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            className="underline underline-offset-2 hover:text-ink"
          >
            Get it at {new URL(url).host.replace("www.", "")}
          </a>
        }
      >
        {(id) => (
          <SecretInput
            id={id}
            value={value}
            onChange={(event) =>
              updateGroup("keys", { [name]: event.target.value.trim() })
            }
          />
        )}
      </Field>
      <RemoveButton
        label={label}
        onClick={() => {
          updateGroup("keys", { [name]: "" });
          onRemoved();
        }}
      />
    </>
  );
}

function ServerFields({ name }: { name: ServerName }) {
  const value = useAppStore((s) => s.servers[name]);
  const change = (url: string) => updateGroup("servers", { [name]: url });
  return (
    <Field
      label="Address"
      hint={
        value !== DEFAULT_SERVERS[name] && (
          <LinkButton onClick={() => change(DEFAULT_SERVERS[name])}>
            Use the original address
          </LinkButton>
        )
      }
    >
      {(id) => (
        <TextInput
          id={id}
          type="url"
          value={value}
          onChange={(event) => change(event.target.value.trim())}
          // Paths are added to the address, so it cannot end with a slash.
          onBlur={() => change(value.replace(/\/+$/, ""))}
        />
      )}
    </Field>
  );
}

function ServiceFields({
  id,
  label,
  onRemoved,
}: {
  id: CustomId;
  label: string;
  onRemoved: () => void;
}) {
  const service = useAppStore((s) => s.customServices.find((other) => other.id === id));
  const isUsed = useAppStore((s) => s.files.some(({ parser }) => parser === id));
  if (!service) return null;
  return (
    <>
      <p className="text-sm text-muted">
        Any service that is OpenAI compatible, on your computer or online. It has to
        accept requests from a browser.
      </p>
      <Field label="Base URL" hint="It usually ends in /v1.">
        {(inputId) => (
          <TextInput
            id={inputId}
            type="url"
            placeholder="https://api.example.com/v1"
            value={service.url}
            onChange={(event) =>
              updateCustomService(id, { url: event.target.value.trim() })
            }
          />
        )}
      </Field>
      <Field label="API key" hint="Leave this empty if the service needs none.">
        {(inputId) => (
          <SecretInput
            id={inputId}
            value={service.key}
            onChange={(event) =>
              updateCustomService(id, { key: event.target.value.trim() })
            }
          />
        )}
      </Field>
      <Field label="Name" hint="Shown in the lists of providers.">
        {(inputId) => (
          <TextInput
            id={inputId}
            placeholder={label}
            value={service.name}
            onChange={(event) => updateCustomService(id, { name: event.target.value })}
          />
        )}
      </Field>
      <RemoveButton
        label={label}
        onClick={() => {
          const question = `Remove ${label}? The parsed text and chunks of files it reads are removed too.`;
          if (isUsed && !window.confirm(question)) return;
          removeCustomService(id);
          onRemoved();
        }}
      />
    </>
  );
}
