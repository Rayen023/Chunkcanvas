"use client";

import { parseFiles } from "@/app/lib/actions";
import { isMediaKind, needsParsing } from "@/app/lib/files";
import { plural } from "@/app/lib/format";
import { missingSetup } from "@/app/lib/parsers";
import { parserNeeds, useProviderState } from "@/app/lib/providers";
import { useAppStore } from "@/app/lib/store";
import type { DocFile } from "@/app/lib/types";
import { Button } from "../ui";
import FileGroup from "./FileGroup";
import FileState, { FILE_STATES, fileState } from "./FileState";
import Step from "./Step";

export default function ParseFiles() {
  const state = useAppStore();
  const stateOf = useProviderState();
  const { files } = state;

  const groups = new Map<string, DocFile[]>();
  for (const file of files) {
    const key = `${file.kind}:${file.parser}`;
    groups.set(key, [...(groups.get(key) ?? []), file]);
  }

  const waiting = files.filter(needsParsing);
  const ready = waiting.filter((file) => {
    const needs = isMediaKind(file.kind) ? parserNeeds(file.parser, file.kind) : null;
    return stateOf(needs).ready && !missingSetup(file, state);
  });
  const blocked = waiting.length - ready.length;
  const isParsing = files.some((file) => file.status === "parsing");

  return (
    <Step
      index={1}
      action={
        isParsing || waiting.length > 0 ? (
          <Button
            look="primary"
            disabled={isParsing || ready.length === 0}
            onClick={() => void parseFiles(ready.map(({ id }) => id))}
          >
            {isParsing
              ? "Parsing"
              : `Parse ${plural(ready.length || waiting.length, "file")}`}
          </Button>
        ) : (
          <Button icon="check" disabled>
            Parsed
          </Button>
        )
      }
      script="read"
      status={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          {FILE_STATES.map((name) => {
            const count = files.filter((file) => fileState(file) === name).length;
            return count > 0 && <FileState key={name} state={name} count={count} />;
          })}
          {blocked > 0 && (
            <span className="text-xs">
              {plural(blocked, "file")} below {blocked === 1 ? "needs" : "need"} a
              provider or a model
            </span>
          )}
        </div>
      }
    >
      <div className="space-y-3">
        {[...groups].map(([key, group]) => (
          <FileGroup key={key} files={group} isOnly={groups.size === 1} />
        ))}
      </div>
    </Step>
  );
}
