"use client";

import { parseFiles, setParser } from "@/app/lib/actions";
import { parsingCatalog } from "@/app/lib/catalog";
import { DEFAULT_PROMPTS, PDF_ENGINES } from "@/app/lib/constants";
import {
  isMediaKind,
  isModelParser,
  isSpeechModel,
  KIND_LABELS,
  needsParsing,
  parsersFor,
  readsPdfFiles,
  takesPrompt,
} from "@/app/lib/files";
import { missingSetup } from "@/app/lib/parsers";
import {
  ADD_SERVICE,
  ADD_SERVICE_OPTION,
  openNewService,
  parserNeeds,
  providerOption,
  useProviderState,
} from "@/app/lib/providers";
import {
  apiKeyOf,
  providerLabel,
  defaultParsingModel,
  endpointOf,
  parserServer,
  parsingModelFor,
  promptFor,
  useAppStore,
} from "@/app/lib/store";
import type { DocFile, MediaKind, ParserId, PdfEngine } from "@/app/lib/types";
import { confirmNewChunks } from "../confirm";
import KindIcon from "../KindIcon";
import ParserLogo from "../ParserLogo";
import Picker from "../Picker";
import ProviderNotice from "../ProviderNotice";
import { Collapsible, Field, IconButton, LinkButton, NumberInput, Select } from "../ui";
import FileRow from "./FileRow";

/** OpenRouter can turn a PDF into text before a model reads it. */
const hasPdfEngines = (parser: ParserId, kind: MediaKind) =>
  parser === "openrouter" && kind === "pdf";

/** Files of one kind that are read the same way, with what reads them on top. */
export default function FileGroup({
  files,
  isOnly,
}: {
  files: DocFile[];
  /** The step's own Parse button already covers a single group. */
  isOnly: boolean;
}) {
  const { kind, parser } = files[0];
  const contents =
    isMediaKind(kind) &&
    [
      takesPrompt(parser, kind) &&
        (isSpeechModel(parser, kind) ? "Names and words to expect" : "Prompt"),
      hasPdfEngines(parser, kind) && "PDF engine",
      kind === "pdf" && readsPdfFiles(parser) && "Pages per request",
    ].filter(Boolean);

  return (
    <section aria-label={KIND_LABELS[kind]} className="rounded-xl border border-line">
      <div className="flex flex-wrap items-center gap-2 rounded-t-xl border-b border-line bg-surface px-3 py-1.5">
        <h3 className="flex h-10 min-w-36 flex-1 items-center gap-2.5 font-semibold sm:flex-none">
          <KindIcon kind={kind} />
          {KIND_LABELS[kind]}
          <span className="text-sm font-normal text-muted tabular-nums">
            {files.length}
          </span>
        </h3>
        {isMediaKind(kind) ? (
          <Reader kind={kind} parser={parser} files={files} />
        ) : (
          <span className="flex items-center gap-2 text-sm text-muted sm:ml-auto">
            <ParserLogo parser={parser} />
            Built-in
          </span>
        )}
        <ParseButton files={files} isOnly={isOnly} />
      </div>
      {isMediaKind(kind) && contents && contents.length > 0 && (
        <div className="px-2 pt-2">
          <Collapsible
            title="Provider configuration"
            note={contents.join(", ")}
            icon="settings"
            isHighlighted
          >
            <Options kind={kind} parser={parser} />
          </Collapsible>
        </div>
      )}
      <ul className="grid max-h-80 grid-cols-1 gap-1.5 overflow-y-auto p-2 sm:grid-cols-2">
        {files.map((file) => (
          <FileRow key={file.id} file={file} />
        ))}
      </ul>
    </section>
  );
}

function Reader({
  kind,
  parser,
  files,
}: {
  kind: MediaKind;
  parser: ParserId;
  files: DocFile[];
}) {
  const state = useAppStore();
  const stateOf = useProviderState();

  const server = parserServer(parser, kind);

  const changeParser = (value: string) => {
    if (value === ADD_SERVICE) return openNewService();
    if (!confirmNewChunks(files)) return;
    const next = value as ParserId;
    useAppStore.setState((s) => ({ parserByKind: { ...s.parserByKind, [kind]: next } }));
    setParser(
      files.map(({ id }) => id),
      next,
    );
  };

  return (
    <>
      <Select
        aria-label={`Read ${KIND_LABELS[kind]} with`}
        logo={<ParserLogo parser={parser} />}
        className={`w-full ${parser === "builtin" ? "sm:ml-auto sm:w-60" : "sm:w-72"}`}
        value={parser}
        options={[
          ...parsersFor(kind, state.customServices).map((option) =>
            providerOption(
              option,
              providerLabel(state, option),
              parserNeeds(option, kind),
              stateOf,
            ),
          ),
          ...(kind === "video" ? [] : [ADD_SERVICE_OPTION]),
        ]}
        onChange={changeParser}
      />
      {isModelParser(parser) && (
        <div className="min-w-44 flex-1">
          <Picker
            label="Model"
            catalog={parsingCatalog(
              parser,
              kind,
              endpointOf(state, parser, server),
              apiKeyOf(state, parser),
            )}
            defaultId={defaultParsingModel(parser, kind)}
            value={parsingModelFor(state, parser, kind)}
            onChange={(model) =>
              useAppStore.setState((s) => ({
                parsingModels: { ...s.parsingModels, [`${parser}:${kind}`]: model },
              }))
            }
          />
        </div>
      )}
    </>
  );
}

function ParseButton({ files, isOnly }: { files: DocFile[]; isOnly: boolean }) {
  const state = useAppStore();
  const { kind, parser } = files[0];
  const needs = isMediaKind(kind) ? parserNeeds(parser, kind) : null;
  const { ready, note } = useProviderState()(needs);
  const waiting = files.filter(needsParsing);
  const isParsing = files.some((file) => file.status === "parsing");

  if (!ready && !isParsing && note !== "Checking") {
    return <ProviderNotice label={providerLabel(state, parser)} needs={needs} compact />;
  }
  // The built-in reader always gives the same text, so there is no reason to repeat it.
  if (waiting.length === 0 ? parser === "builtin" : isOnly) return null;
  const label =
    waiting.length > 0
      ? `Parse only this type: ${KIND_LABELS[kind]}`
      : `Parse again: ${KIND_LABELS[kind]}`;
  return (
    <IconButton
      icon={waiting.length > 0 ? "play" : "refresh"}
      label={label}
      className="size-10! border border-field/60 bg-page"
      disabled={!ready || missingSetup(files[0], state) !== null || isParsing}
      onClick={() => {
        const targets = waiting.length > 0 ? waiting : files;
        if (confirmNewChunks(targets)) void parseFiles(targets.map(({ id }) => id));
      }}
    />
  );
}

function Options({ kind, parser }: { kind: MediaKind; parser: ParserId }) {
  const state = useAppStore();
  const isSpeech = isSpeechModel(parser, kind);
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {hasPdfEngines(parser, kind) && (
        <Field label="PDF engine">
          {(id) => (
            <Select
              id={id}
              value={state.pdfEngine}
              options={PDF_ENGINES}
              onChange={(value) =>
                useAppStore.setState({ pdfEngine: value as PdfEngine })
              }
            />
          )}
        </Field>
      )}
      {kind === "pdf" && readsPdfFiles(parser) && (
        <Field label="Pages per request">
          {(id) => (
            <NumberInput
              id={id}
              min={1}
              max={50}
              value={state.pagesPerRequest}
              onChange={(pagesPerRequest) => useAppStore.setState({ pagesPerRequest })}
            />
          )}
        </Field>
      )}
      {takesPrompt(parser, kind) && (
        <Field
          label={isSpeech ? "Names and words to expect" : "Prompt"}
          className="sm:col-span-2"
          hint={
            state.prompts[kind] !== undefined && (
              <LinkButton
                onClick={() =>
                  useAppStore.setState((s) => {
                    const prompts = { ...s.prompts };
                    delete prompts[kind];
                    return { prompts };
                  })
                }
              >
                {isSpeech ? "Clear" : "Use the original prompt"}
              </LinkButton>
            )
          }
        >
          {(id) => (
            <textarea
              id={id}
              rows={6}
              value={isSpeech ? (state.prompts[kind] ?? "") : promptFor(state, kind)}
              placeholder={isSpeech ? "Optional" : DEFAULT_PROMPTS[kind]}
              onChange={(event) =>
                useAppStore.setState((s) => ({
                  prompts: { ...s.prompts, [kind]: event.target.value },
                }))
              }
              className="w-full resize-y rounded-lg border border-field/60 bg-page px-3 py-2.5 text-sm leading-relaxed transition-colors hover:border-field"
            />
          )}
        </Field>
      )}
    </div>
  );
}
