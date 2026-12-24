"use client";

import { Fragment, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import type { Catalog, CatalogItem } from "@/app/lib/catalog";
import { useCatalog } from "@/app/lib/catalog";
import { formatPrice, formatTokens } from "@/app/lib/format";
import Icon from "./icons";
import { IconButton } from "./ui";

const SUGGESTED_COUNT = 5;

function details(model: CatalogItem): string {
  return [
    model.dimensions && `${model.dimensions} dimensions`,
    model.contextLength && `${formatTokens(model.contextLength)} context`,
    formatPrice(model.price),
  ]
    .filter(Boolean)
    .join(", ");
}

function ListTitle({ children }: { children: ReactNode }) {
  return (
    <li
      role="presentation"
      className="sticky top-0 bg-page px-2.5 pt-2.5 pb-1.5 text-xs font-semibold text-muted"
    >
      {children}
    </li>
  );
}

const isSame = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/** Picks an item from a live list, with search. A name that is not listed can also be typed in. */
export default function Picker({
  id,
  noun = "model",
  creates = false,
  picksOnly = false,
  catalog,
  value,
  onChange,
  defaultId,
  label,
}: {
  id?: string;
  /** Names the control when there is no visible label. */
  label?: string;
  /** What the list holds, such as "index". */
  noun?: string;
  /** Typing a new name creates the item, instead of using an unlisted one. */
  creates?: boolean;
  /** Chooses the item when the list holds just one and nothing is chosen yet. */
  picksOnly?: boolean;
  /** Null when the list cannot be loaded yet. */
  catalog: Catalog<CatalogItem> | null;
  value: string;
  onChange: (id: string) => void;
  /** The model this app starts with. It comes first when the live list still has it. */
  defaultId?: string;
}) {
  const { items, loading, error, loadedAt, reload } = useCatalog(catalog);
  // Short lists are easy to scan without groups.
  const suggests = items.length > SUGGESTED_COUNT + 3 ? catalog?.suggests : undefined;
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listId = useId();

  const search = query.trim().toLowerCase();
  const { matches, suggestedCount } = useMemo(() => {
    if (search) {
      const words = search.split(/\s+/);
      const found = items.filter((model) => {
        const text = `${model.name} ${model.id}`.toLowerCase();
        return words.every((word) => text.includes(word));
      });
      return { matches: found, suggestedCount: 0 };
    }
    const sorted = [
      ...items.filter((model) => model.id === defaultId),
      ...items.filter((model) => model.id !== defaultId),
    ];
    if (!suggests) return { matches: sorted, suggestedCount: 0 };
    const suggested = sorted.slice(0, SUGGESTED_COUNT + 1);
    const others = sorted
      .slice(SUGGESTED_COUNT + 1)
      .sort((a, b) => a.name.localeCompare(b.name));
    return { matches: [...suggested, ...others], suggestedCount: suggested.length };
  }, [items, search, suggests, defaultId]);

  const typed = query.trim();
  // A new item whose name only differs by case is a mistake, and some databases refuse it.
  const isListed = (name: string) =>
    creates
      ? items.find((item) => isSame(item.id, name) || isSame(item.name, name))
      : items.find((item) => item.id === name);
  const canUseTyped = typed !== "" && !isListed(typed);
  const choices = [...matches.map((model) => model.id), ...(canUseTyped ? [typed] : [])];
  const selected = items.find((model) => model.id === value);

  const only = picksOnly && items.length === 1 ? items[0] : undefined;
  const correctId = selected ? undefined : (value ? isListed(value) : only)?.id;
  useEffect(() => {
    if (loadedAt > 0 && correctId) onChange(correctId);
    // It only has to run when the list or the choice changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadedAt, correctId]);

  const close = (refocus: boolean) => {
    setOpen(false);
    setQuery("");
    setActive(0);
    if (refocus) buttonRef.current?.focus();
  };
  const choose = (model: string) => {
    onChange(model);
    close(true);
  };
  const emptyText = creates
    ? `Nothing here yet. Type a name to create the ${noun}.`
    : `No ${noun} found. Type a name to use it anyway.`;
  const optionId = (index: number) => `${listId}-${index}`;

  const moveTo = (index: number) => {
    const next = (index + choices.length) % Math.max(choices.length, 1);
    setActive(next);
    document.getElementById(optionId(next))?.scrollIntoView({ block: "nearest" });
  };

  const optionClass = (index: number) =>
    `flex w-full scroll-my-9 cursor-pointer items-center gap-3 rounded-md px-2.5 py-2 text-sm ${
      index === active ? "bg-surface" : ""
    }`;

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(event) => {
        if (open && !rootRef.current?.contains(event.relatedTarget)) close(false);
      }}
    >
      <button
        ref={buttonRef}
        id={id}
        type="button"
        aria-label={label && `${label}: ${selected?.name ?? (value || "none")}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => (open ? close(false) : setOpen(true))}
        className="flex h-10 w-full items-center gap-2 rounded-lg border border-field/60 bg-page px-3 text-left text-sm transition-colors hover:border-field"
      >
        <span className={`min-w-0 flex-1 truncate ${value ? "" : "text-muted"}`}>
          {selected?.name ??
            (value || (creates ? `Choose or name a new ${noun}` : `Choose a ${noun}`))}
        </span>
        <Icon name="chevron" className="size-4 text-muted" />
      </button>

      {open && (
        <div className="absolute top-full right-0 left-0 z-20 mt-1.5 min-w-72 rounded-xl border border-line bg-page p-1.5 shadow-lg">
          <div className="flex items-center gap-1 border-b border-line pb-1.5">
            <Icon name="search" className="ml-2.5 size-4 text-muted" />
            <input
              autoFocus
              role="combobox"
              aria-label={`Search by ${noun} name`}
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={choices.length ? optionId(active) : undefined}
              placeholder={
                creates ? "Search or type a new name" : "Search or type a name"
              }
              spellCheck={false}
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.key === "ArrowDown") moveTo(active + 1);
                else if (event.key === "ArrowUp") moveTo(active - 1);
                else if (event.key === "Enter" && choices[active])
                  choose(choices[active]);
                else if (event.key === "Escape") close(true);
                else return;
                event.preventDefault();
              }}
              className="h-9 min-w-0 flex-1 bg-transparent px-1.5 text-sm outline-none placeholder:text-muted"
            />
            <IconButton
              icon="refresh"
              label="Reload the list"
              disabled={loading || !catalog}
              className={loading ? "animate-spin" : ""}
              onMouseDown={(event) => event.preventDefault()}
              onClick={reload}
            />
          </div>

          <ul
            id={listId}
            role="listbox"
            className="max-h-80 overflow-y-auto overscroll-contain pb-1"
          >
            {matches.map((model, index) => (
              <Fragment key={model.id}>
                {suggestedCount > 0 && index === 0 && (
                  <ListTitle>Suggested, {suggests}</ListTitle>
                )}
                {suggestedCount > 0 && index === suggestedCount && (
                  <ListTitle>
                    All other compatible models ({matches.length - suggestedCount})
                  </ListTitle>
                )}
                <li
                  id={optionId(index)}
                  role="option"
                  aria-selected={model.id === value}
                  className={optionClass(index)}
                  onPointerMove={() => setActive(index)}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(model.id)}
                >
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate">{model.name}</span>
                      {model.id === defaultId && (
                        <span className="rounded bg-accent-soft px-1.5 text-xs font-medium text-accent-text">
                          Default
                        </span>
                      )}
                    </span>
                    <span className="block truncate text-muted">{details(model)}</span>
                  </span>
                  {model.id === value && (
                    <Icon name="check" className="size-4 text-accent-text" />
                  )}
                </li>
              </Fragment>
            ))}
            {canUseTyped && (
              <li
                id={optionId(matches.length)}
                role="option"
                aria-selected={false}
                className={optionClass(matches.length)}
                onPointerMove={() => setActive(matches.length)}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => choose(typed)}
              >
                <span className="truncate">
                  {creates ? "Create" : "Use"} &ldquo;{typed}&rdquo;
                </span>
              </li>
            )}
          </ul>
          {items.length === 0 && !error && (
            <p className="px-2.5 pb-2 text-sm text-muted">
              {loading
                ? "Loading"
                : catalog
                  ? emptyText
                  : "Finish the setup in Settings first."}
            </p>
          )}
          {error && (
            <p className="px-2.5 pt-1 pb-2 text-sm text-danger">
              {error}. {items.length > 0 ? "This list may be out of date." : ""}
            </p>
          )}
        </div>
      )}
      {!creates && value && items.length > 0 && !selected && !loading && !error && (
        <p className="mt-1.5 text-sm text-muted">
          This {noun} is not in the current list and may no longer work.
        </p>
      )}
    </div>
  );
}
