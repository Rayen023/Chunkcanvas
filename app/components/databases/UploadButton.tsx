"use client";

import { useState } from "react";
import { plural } from "@/app/lib/format";
import { messageOf } from "@/app/lib/http";
import { useAppStore } from "@/app/lib/store";
import type { VectorRecord } from "@/app/lib/types";
import { StepAction } from "../steps/Step";
import { Button, Notice, Progress } from "../ui";

/** Shows the upload action in the title row of the step, and its result here. */
export default function UploadButton({
  records,
  target,
  blocked,
  upload,
}: {
  records: VectorRecord[] | null;
  /** Where the chunks go, such as "my-index". Empty until one is chosen. */
  target: string;
  /** A problem that would make the upload fail. */
  blocked?: string | false | null;
  upload: (records: VectorRecord[], onProgress: (done: number) => void) => Promise<void>;
}) {
  const [done, setDone] = useState<number | null>(null);
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);

  const start = async () => {
    if (!records) return;
    const { chunks } = useAppStore.getState();
    setDone(0);
    setResult(null);
    try {
      await upload(records, setDone);
      useAppStore.setState({ uploaded: chunks });
      setResult({
        ok: true,
        message: `Uploaded ${plural(records.length, "chunk")} to ${target}.`,
      });
    } catch (err) {
      setResult({ ok: false, message: messageOf(err) });
    }
    setDone(null);
  };

  const button = (
    <Button
      look="primary"
      disabled={!records || !target || !!blocked || done !== null}
      onClick={() => void start()}
    >
      {done === null
        ? records
          ? `Upload ${plural(records.length, "chunk")}`
          : "Upload"
        : "Uploading"}
    </Button>
  );

  return (
    <div className="space-y-3 empty:hidden">
      <StepAction>{button}</StepAction>
      {blocked && <Notice tone="error">{blocked}</Notice>}
      {done !== null && records && (
        <Progress value={done / records.length} label="Uploading chunks" />
      )}
      {result && <Notice tone={result.ok ? "success" : "error"}>{result.message}</Notice>}
    </div>
  );
}

export function sizeMismatch(existing: number | null | undefined, vector?: number) {
  return (
    !!existing &&
    !!vector &&
    existing !== vector &&
    `This index holds vectors with ${existing} dimensions, but yours have ${vector}. Choose another index, or embed with ${existing} dimensions.`
  );
}
