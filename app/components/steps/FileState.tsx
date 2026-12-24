import type { DocFile } from "@/app/lib/types";
import Icon, { type IconName } from "../icons";
import { Tooltip } from "../ui";

const STATES = {
  parsed: {
    label: "Parsed",
    help: "The text was extracted. You can read it in step 3.",
    icon: "check",
    color: "text-success",
    tile: "border-success/25 bg-success/5",
  },
  waiting: {
    label: "Not parsed",
    help: "Added, but its text is not extracted yet. Click Parse to do that.",
    icon: null,
    color: "text-muted",
    tile: "border-dashed border-field/70",
  },
  parsing: {
    label: "Parsing",
    help: "The text is being extracted now.",
    icon: null,
    color: "text-accent-text",
    tile: "border-accent bg-accent-soft",
  },
  empty: {
    label: "No text",
    help: "Parsed, but no text was found in it.",
    icon: "alert",
    color: "text-muted",
    tile: "border-line bg-surface",
  },
  failed: {
    label: "Failed",
    help: "This file could not be parsed. The reason is shown with the file.",
    icon: "alert",
    color: "text-danger",
    tile: "border-danger/25",
  },
} satisfies Record<
  string,
  { label: string; help: string; icon: IconName | null; color: string; tile: string }
>;

export type FileStateName = keyof typeof STATES;

export const FILE_STATES = Object.keys(STATES) as FileStateName[];

export function fileState(file: DocFile): FileStateName {
  if (file.status === "waiting" || file.status === "parsing") return file.status;
  if (file.status === "error") return "failed";
  return file.content.trim() ? "parsed" : "empty";
}

export const tileClass = (state: FileStateName) => STATES[state].tile;

/** The icon and name of a state, with an explanation on hover. */
export default function FileState({
  state,
  count,
}: {
  state: FileStateName;
  /** Shown before the name when this describes several files. */
  count?: number;
}) {
  const { label, help, icon, color } = STATES[state];
  return (
    <Tooltip
      text={help}
      className={`inline-flex shrink-0 cursor-help items-center gap-1.5 text-xs font-medium ${color}`}
    >
      {icon ? (
        <Icon name={icon} />
      ) : (
        <span
          className={`m-0.5 size-3 rounded-full border-2 border-current ${
            state === "parsing" ? "animate-spin border-t-transparent" : ""
          }`}
        />
      )}
      {count !== undefined && <span className="tabular-nums">{count}</span>}
      {label}
    </Tooltip>
  );
}
