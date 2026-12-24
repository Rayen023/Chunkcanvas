"use client";

import { DEFAULT_EMBEDDING_MODELS } from "@/app/lib/constants";
import {
  cancelEmbedding,
  chunksWithoutVectors,
  embedChunks,
  useVectorRecords,
} from "@/app/lib/actions";
import { embeddingCatalog } from "@/app/lib/catalog";
import { downloadChunks } from "@/app/lib/downloads";
import { isCustom } from "@/app/lib/files";
import { plural } from "@/app/lib/format";
import {
  ADD_SERVICE,
  ADD_SERVICE_OPTION,
  EMBEDDING_PROVIDERS,
  embeddingNeeds,
  openNewService,
  providerOption,
  useProviderState,
} from "@/app/lib/providers";
import {
  apiKeyOf,
  providerLabel,
  embeddingServer,
  endpointOf,
  updateGroup,
  useAppStore,
} from "@/app/lib/store";
import type { EmbeddingProvider } from "@/app/lib/types";
import Picker from "../Picker";
import ProviderNotice from "../ProviderNotice";
import { Button, Field, Notice, Progress, Select, TextInput } from "../ui";
import Step from "./Step";

export default function Embeddings() {
  const state = useAppStore();
  const records = useVectorRecords();
  const { embedding, embedJob } = state;
  const { provider } = embedding;
  const stateOf = useProviderState();
  const waiting = chunksWithoutVectors(state).length;

  const server = embeddingServer(provider);
  const model = embedding.models[provider] ?? "";
  const apiKey = apiKeyOf(state, provider);
  const endpoint = endpointOf(state, provider, server);
  const isIncomplete = isCustom(provider) ? !endpoint : !server && !apiKey;
  const providers = [
    ...[...EMBEDDING_PROVIDERS, ...state.customServices.map(({ id }) => id)].map((id) =>
      providerOption(id, providerLabel(state, id), embeddingNeeds(id), stateOf),
    ),
    ADD_SERVICE_OPTION,
  ];

  const action = embedJob.running ? (
    <Button onClick={cancelEmbedding}>Stop</Button>
  ) : waiting > 0 ? (
    <Button
      look="primary"
      disabled={isIncomplete || !model}
      onClick={() => void embedChunks()}
    >
      Embed {plural(waiting, "chunk")}
    </Button>
  ) : (
    <Button icon="check" disabled>
      Embedded
    </Button>
  );

  return (
    <Step
      index={4}
      action={action}
      script="embed"
      status={
        embedJob.running
          ? `Embedding, ${Math.round((embedJob.done / embedJob.total) * 100)}%`
          : records
            ? `${plural(records.length, "chunk")} embedded, ${records[0].vector.length} dimensions`
            : `${plural(waiting, "chunk")} without an embedding`
      }
      downloads={
        <Button
          icon="download"
          disabled={!records}
          onClick={() => records && downloadChunks(records)}
        >
          Embeddings (JSON)
        </Button>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[17rem_1fr_8rem]">
          <Field label="Provider">
            {(id) => (
              <Select
                id={id}
                value={provider}
                options={providers}
                disabled={embedJob.running}
                onChange={(value) => {
                  if (value === ADD_SERVICE) return openNewService();
                  updateGroup("embedding", {
                    provider: value as EmbeddingProvider,
                    dimensions: null,
                  });
                }}
              />
            )}
          </Field>
          <Field label="Model">
            {(id) => (
              <Picker
                id={id}
                catalog={embeddingCatalog(provider, apiKey, endpoint)}
                defaultId={DEFAULT_EMBEDDING_MODELS[provider]}
                value={model}
                onChange={(value) =>
                  updateGroup("embedding", {
                    models: { ...embedding.models, [provider]: value },
                  })
                }
              />
            )}
          </Field>
          <Field label="Dimensions">
            {(id) => (
              <TextInput
                id={id}
                type="number"
                title="Leave empty for the model's own size. Not every model can change it."
                min={1}
                placeholder="Automatic"
                value={embedding.dimensions ?? ""}
                onChange={(event) =>
                  updateGroup("embedding", {
                    dimensions: Math.floor(Number(event.target.value)) || null,
                  })
                }
              />
            )}
          </Field>
        </div>

        <ProviderNotice
          label={providerLabel(state, provider)}
          needs={embeddingNeeds(provider)}
        />

        {embedJob.running && (
          <Progress value={embedJob.done / embedJob.total} label="Embedding chunks" />
        )}
        {embedJob.error && <Notice tone="error">{embedJob.error}</Notice>}
      </div>
    </Step>
  );
}
