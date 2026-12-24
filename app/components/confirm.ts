import { hasManualChanges } from "@/app/lib/actions";
import type { DocFile } from "@/app/lib/types";

/** Asks before an action that would replace chunks the user changed by hand. */
export function confirmNewChunks(files: DocFile[]): boolean {
  if (!hasManualChanges(files)) return true;
  return window.confirm(
    "You changed some of these chunks by hand. This makes new chunks and drops those changes. Continue?",
  );
}
