"use client";

import { retryFailedPages } from "@/app/lib/actions";
import { plural } from "@/app/lib/format";
import type { DocFile } from "@/app/lib/types";
import { confirmNewChunks } from "../confirm";
import { Button, Notice } from "../ui";

/** Says which PDF pages are missing from the text, and offers to read them again. */
export default function FailedPages({ file }: { file: DocFile }) {
  const failed = file.parts.filter((part) => part.error);
  if (failed.length === 0) return null;

  const count = failed.reduce((sum, { from, to }) => sum + to - from + 1, 0);
  const isReading = file.status === "parsing";

  return (
    <Notice
      tone="error"
      action={
        <Button
          disabled={isReading}
          onClick={() => {
            if (confirmNewChunks([file])) void retryFailedPages(file.id);
          }}
        >
          {isReading ? "Reading" : "Retry failed pages"}
        </Button>
      }
    >
      {plural(count, "page")} could not be read and {count === 1 ? "is" : "are"} left out:{" "}
      {failed[0].error}
    </Notice>
  );
}
