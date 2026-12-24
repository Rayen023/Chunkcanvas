import type { FileKind } from "@/app/lib/types";
import Icon, { type IconName } from "./icons";

/** Quiet tints of the colors people know from each type of file. */
const KINDS: Record<FileKind, { icon: IconName; color: string }> = {
  text: {
    icon: "text",
    color:
      "bg-slate-900/10 text-slate-900/75 dark:bg-slate-200/10 dark:text-slate-200/80",
  },
  docx: {
    icon: "document",
    color: "bg-blue-900/10 text-blue-900/75 dark:bg-blue-200/10 dark:text-blue-200/80",
  },
  slides: {
    icon: "slides",
    color:
      "bg-orange-900/10 text-orange-900/75 dark:bg-orange-200/10 dark:text-orange-200/80",
  },
  web: {
    icon: "globe",
    color: "bg-teal-900/10 text-teal-900/75 dark:bg-teal-200/10 dark:text-teal-200/80",
  },
  ebook: {
    icon: "book",
    color:
      "bg-amber-900/10 text-amber-900/75 dark:bg-amber-200/10 dark:text-amber-200/80",
  },
  spreadsheet: {
    icon: "table",
    color:
      "bg-emerald-900/10 text-emerald-900/75 dark:bg-emerald-200/10 dark:text-emerald-200/80",
  },
  pdf: {
    icon: "document",
    color: "bg-rose-900/10 text-rose-900/75 dark:bg-rose-200/10 dark:text-rose-200/80",
  },
  image: {
    icon: "image",
    color:
      "bg-violet-900/10 text-violet-900/75 dark:bg-violet-200/10 dark:text-violet-200/80",
  },
  audio: {
    icon: "audio",
    color:
      "bg-fuchsia-900/10 text-fuchsia-900/75 dark:bg-fuchsia-200/10 dark:text-fuchsia-200/80",
  },
  video: {
    icon: "video",
    color:
      "bg-indigo-900/10 text-indigo-900/75 dark:bg-indigo-200/10 dark:text-indigo-200/80",
  },
};

export default function KindIcon({ kind }: { kind: FileKind }) {
  const { icon, color } = KINDS[kind];
  return (
    <span
      className={`flex size-7 shrink-0 items-center justify-center rounded-md ${color}`}
    >
      <Icon name={icon} />
    </span>
  );
}
