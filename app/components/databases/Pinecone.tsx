"use client";

import {
  pineconeRegions,
  useCatalog,
  type Catalog,
  type CatalogItem,
} from "@/app/lib/catalog";
import { updateGroup, useAppStore } from "@/app/lib/store";
import type { PineconeSettings, VectorRecord } from "@/app/lib/types";
import {
  createIndex,
  listIndexes,
  listNamespaces,
  uploadToPinecone,
  type PineconeIndex,
} from "@/app/lib/vectordb/pinecone";
import Picker from "../Picker";
import { Collapsible, Field, Select, TextInput } from "../ui";
import UploadButton, { sizeMismatch } from "./UploadButton";

type IndexItem = CatalogItem & { index: PineconeIndex };

const indexCatalog = (apiKey: string): Catalog<IndexItem> => ({
  id: `pinecone:${apiKey}`,
  load: async () =>
    (await listIndexes(apiKey)).map((index) => ({
      id: index.name,
      name: index.name,
      dimensions: index.dimension,
      index,
    })),
});

const namespaceCatalog = (
  apiKey: string,
  index: PineconeIndex,
): Catalog<CatalogItem> => ({
  id: `pinecone-namespaces:${apiKey}:${index.name}`,
  load: async () =>
    (await listNamespaces(apiKey, index))
      .filter(Boolean)
      .map((name) => ({ id: name, name })),
});

const METRICS = [
  { value: "cosine", label: "Cosine" },
  { value: "dotproduct", label: "Dot product" },
  { value: "euclidean", label: "Euclidean" },
];

export default function Pinecone({ records }: { records: VectorRecord[] | null }) {
  const apiKey = useAppStore((s) => s.keys.pinecone);
  const settings = useAppStore((s) => s.pinecone);
  const catalog = apiKey ? indexCatalog(apiKey) : null;
  const { items, loadedAt, reload } = useCatalog(catalog);
  const regions = useCatalog(pineconeRegions).items;

  const existing = items.find((item) => item.id === settings.index)?.index;
  const isNew = settings.index !== "" && loadedAt > 0 && !existing;
  const change = (value: Partial<PineconeSettings>) => updateGroup("pinecone", value);

  const regionOptions = regions.map(({ cloud, region, place }) => ({
    value: `${cloud}/${region}`,
    label: `${cloud.toUpperCase()} ${region}${place && ` (${place})`}`,
  }));
  if (!regionOptions.some(({ value }) => value === settings.region)) {
    regionOptions.unshift({ value: settings.region, label: settings.region });
  }

  return (
    <div className="space-y-5">
      <Field label="Index" hint={isNew && "New. Created when you upload."}>
        {(id) => (
          <Picker
            id={id}
            noun="index"
            creates
            picksOnly
            catalog={catalog}
            value={settings.index}
            onChange={(index) => change({ index, namespace: "" })}
          />
        )}
      </Field>
      {isNew && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Region" hint="Free accounts can only use AWS us-east-1.">
            {(id) => (
              <Select
                id={id}
                value={settings.region}
                options={regionOptions}
                onChange={(region) => change({ region })}
              />
            )}
          </Field>
          <Field label="Similarity">
            {(id) => (
              <Select
                id={id}
                value={settings.metric}
                options={METRICS}
                onChange={(metric) =>
                  change({ metric: metric as PineconeSettings["metric"] })
                }
              />
            )}
          </Field>
        </div>
      )}
      <Collapsible title="Advanced settings" icon="settings">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Namespace">
            {(id) =>
              existing ? (
                <Picker
                  id={id}
                  noun="namespace"
                  creates
                  catalog={namespaceCatalog(apiKey, existing)}
                  value={settings.namespace}
                  onChange={(namespace) => change({ namespace })}
                />
              ) : (
                <TextInput
                  id={id}
                  value={settings.namespace}
                  onChange={(event) => change({ namespace: event.target.value })}
                />
              )
            }
          </Field>
          <Field label="ID prefix">
            {(id) => (
              <TextInput
                id={id}
                value={settings.idPrefix}
                onChange={(event) => change({ idPrefix: event.target.value })}
              />
            )}
          </Field>
          <Field label="Text field">
            {(id) => (
              <TextInput
                id={id}
                value={settings.textField}
                onChange={(event) => change({ textField: event.target.value })}
              />
            )}
          </Field>
          <Field label="Filename field">
            {(id) => (
              <TextInput
                id={id}
                value={settings.filenameField}
                onChange={(event) => change({ filenameField: event.target.value })}
              />
            )}
          </Field>
        </div>
      </Collapsible>
      <UploadButton
        key={settings.index}
        records={records}
        target={existing || isNew ? settings.index : ""}
        blocked={sizeMismatch(existing?.dimension, records?.[0].vector.length)}
        upload={async (list, onProgress) => {
          let index = existing;
          if (!index) {
            const size = list[0].vector.length;
            try {
              index = await createIndex(apiKey, settings.index, size, settings);
            } finally {
              reload();
            }
          }
          await uploadToPinecone(apiKey, index, settings, list, onProgress);
        }}
      />
    </div>
  );
}
