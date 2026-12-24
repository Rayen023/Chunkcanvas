"use client";

import { useRef, useState } from "react";
import { setChunking } from "@/app/lib/actions";
import { useAppStore } from "@/app/lib/store";
import type { Separator, SeparatorId } from "@/app/lib/types";
import Icon from "../icons";
import { Button, TextInput } from "../ui";
import { useReorder } from "./useReorder";

/** What each separator looks for in the text, and its name. */
const SEPARATORS: Record<SeparatorId, { symbol: string; name: string }> = {
  heading1: { symbol: "#", name: "Heading 1" },
  heading2: { symbol: "##", name: "Heading 2" },
  heading3: { symbol: "###", name: "Heading 3 to 6" },
  paragraph: { symbol: "\\n\\n", name: "Paragraph" },
  rule: { symbol: "---", name: "Horizontal rule" },
  line: { symbol: "\\n", name: "Line break" },
  sentence: { symbol: ". ! ?", name: "Sentence end" },
};

const describe = (separator: Separator) =>
  separator.startsWith("text:")
    ? { symbol: separator.slice(5).replaceAll(" ", "\u2423"), name: "Custom" }
    : SEPARATORS[separator as SeparatorId];

function Label({ separator }: { separator: Separator }) {
  const { symbol, name } = describe(separator);
  return (
    <>
      <code className="text-[0.9375rem] font-semibold whitespace-pre">{symbol}</code>
      <span className="text-xs whitespace-nowrap opacity-85">({name})</span>
    </>
  );
}

const PILL = "flex h-9 items-center gap-1.5 rounded-lg pl-3 select-none";

/** An ordered list of places to split. Every change makes new chunks right away. */
export default function Separators() {
  const active = useAppStore((s) => s.chunking.separators);
  const [custom, setCustom] = useState("");
  const listRef = useRef<HTMLOListElement>(null);
  const save = (separators: Separator[]) => setChunking({ separators });
  const { drag, order, start, remember } = useReorder(listRef, active, save);

  const change = (separators: Separator[]) => {
    remember();
    save(separators);
  };
  const addCustom = () => {
    const separator: Separator = `text:${custom}`;
    // Custom text comes first, because it is usually made for this document.
    if (custom && !active.includes(separator)) change([separator, ...active]);
    setCustom("");
  };
  const unused = (Object.keys(SEPARATORS) as SeparatorId[]).filter(
    (id) => !active.includes(id),
  );

  return (
    <fieldset>
      <legend className="text-sm font-medium">Separators</legend>
      <p className="mt-0.5 mb-2 text-sm text-muted">
        Tried in this order. Drag to change it. A part that is still too long is cut
        between words.
      </p>
      <ol ref={listRef} className="relative flex flex-wrap gap-2">
        {order.map((separator) => (
          <li
            key={separator}
            data-id={separator}
            onPointerDown={(event) => start(separator, event)}
            className={`${PILL} cursor-grab touch-none text-accent-text ${
              drag?.item === separator
                ? "bg-accent/15 outline-2 -outline-offset-2 outline-accent outline-dashed"
                : "bg-accent-soft"
            }`}
          >
            <Label separator={separator} />
            <button
              type="button"
              aria-label={`Remove ${describe(separator).name}`}
              title="Remove"
              onClick={() => change(active.filter((item) => item !== separator))}
              className="flex h-full items-center rounded-r-lg pr-2.5 pl-1 hover:bg-accent/20"
            >
              <Icon name="close" className="size-3.5" />
            </button>
          </li>
        ))}
        {unused.map((separator) => (
          <li key={separator} data-id={separator}>
            <button
              type="button"
              onClick={() => change([...active, separator])}
              className="flex h-9 items-center gap-1.5 rounded-lg border border-dashed border-field/60 px-2.5 text-sm text-muted transition-colors hover:border-field hover:text-ink"
            >
              <Icon name="plus" className="size-3.5" />
              <Label separator={separator} />
            </button>
          </li>
        ))}
        <li data-id="custom">
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              addCustom();
            }}
          >
            <TextInput
              aria-label="Custom separator"
              className="h-9! w-48! font-mono placeholder:font-sans"
              placeholder="Your own, such as |"
              value={custom}
              onChange={(event) => setCustom(event.target.value)}
            />
            <Button type="submit" className="h-9!" disabled={!custom}>
              Add
            </Button>
          </form>
        </li>
      </ol>
      {drag && (
        <div
          aria-hidden
          style={drag.box}
          className={`${PILL} pointer-events-none fixed z-50 cursor-grabbing bg-accent text-on-accent shadow-lg`}
        >
          <Label separator={drag.item} />
          <Icon name="close" className="ml-1 size-3.5" />
        </div>
      )}
    </fieldset>
  );
}
