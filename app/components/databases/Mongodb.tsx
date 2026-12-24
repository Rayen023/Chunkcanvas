"use client";

import { useCatalog, type Catalog, type CatalogItem } from "@/app/lib/catalog";
import { messageOf } from "@/app/lib/http";
import { updateGroup, useAppStore } from "@/app/lib/store";
import type { MongodbIndex, MongodbSettings, VectorRecord } from "@/app/lib/types";
import {
  createSearchIndex,
  readMongodb,
  uploadToMongodb,
} from "@/app/lib/vectordb/mongodb";
import Picker from "../Picker";
import { Collapsible, Field, Select, TextInput } from "../ui";
import UploadButton, { sizeMismatch } from "./UploadButton";

const SIMILARITIES = [
  { value: "cosine", label: "Cosine" },
  { value: "dotProduct", label: "Dot product" },
  { value: "euclidean", label: "Euclidean" },
];

const toItems = (names: string[]) => names.map((name) => ({ id: name, name }));

const vectorFieldOf = (index: MongodbIndex) =>
  index.latestDefinition?.fields?.find((field) => field.type === "vector");

export default function Mongodb({ records }: { records: VectorRecord[] | null }) {
  const uri = useAppStore((s) => s.keys.mongodb);
  const settings = useAppStore((s) => s.mongodb);
  const { database, collection } = settings;
  const change = (value: Partial<MongodbSettings>) => updateGroup("mongodb", value);

  const catalogOf = <T extends CatalogItem>(
    id: string,
    load: () => Promise<T[]>,
  ): Catalog<T> | null => (uri ? { id: `mongodb:${uri}:${id}`, load } : null);

  const databases = catalogOf("databases", async () =>
    toItems((await readMongodb(uri, { ...settings, database: "" })).databases),
  );
  const collections = catalogOf(`${database}/collections`, async () =>
    toItems((await readMongodb(uri, { ...settings, collection: "" })).collections),
  );
  const indexes = catalogOf(`${database}/${collection}/indexes`, async () =>
    (await readMongodb(uri, settings)).indexes.map((index) => ({
      id: index.name,
      name: index.name,
      dimensions: vectorFieldOf(index)?.numDimensions,
      index,
    })),
  );

  const { items, loadedAt, reload } = useCatalog(indexes);
  const existing = items.find((item) => item.id === settings.indexName);
  const field = existing && vectorFieldOf(existing.index);
  const vectorField = field?.path ?? settings.vectorField;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Database">
          {(id) => (
            <Picker
              id={id}
              noun="database"
              creates
              catalog={databases}
              value={database}
              onChange={(value) => change({ database: value })}
            />
          )}
        </Field>
        <Field label="Collection">
          {(id) => (
            <Picker
              id={id}
              noun="collection"
              creates
              catalog={collections}
              value={collection}
              onChange={(value) => change({ collection: value })}
            />
          )}
        </Field>
        <Field
          label="Search index"
          hint={loadedAt > 0 && !existing && "Created when you upload."}
        >
          {(id) => (
            <Picker
              id={id}
              noun="index"
              creates
              catalog={indexes}
              value={settings.indexName}
              onChange={(indexName) => change({ indexName })}
            />
          )}
        </Field>
        {loadedAt > 0 && !existing && (
          <Field label="Similarity">
            {(id) => (
              <Select
                id={id}
                value={settings.similarity}
                options={SIMILARITIES}
                onChange={(similarity) =>
                  change({ similarity: similarity as MongodbSettings["similarity"] })
                }
              />
            )}
          </Field>
        )}
      </div>
      <p className="text-sm text-muted">
        Uploading the same chunks again adds a second copy of them.
      </p>
      <Collapsible title="Advanced settings" icon="settings">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Vector field" hint={field && "Set by the index."}>
            {(id) => (
              <TextInput
                id={id}
                disabled={!!field}
                value={vectorField}
                onChange={(event) => change({ vectorField: event.target.value })}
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
          <Field label="Metadata field">
            {(id) => (
              <TextInput
                id={id}
                value={settings.metadataField}
                onChange={(event) => change({ metadataField: event.target.value })}
              />
            )}
          </Field>
        </div>
      </Collapsible>
      <UploadButton
        key={`${database}/${collection}`}
        records={records}
        target={
          uri && loadedAt > 0 && settings.indexName ? `${database}.${collection}` : ""
        }
        blocked={sizeMismatch(field?.numDimensions, records?.[0].vector.length)}
        upload={async (list, onProgress) => {
          await uploadToMongodb(uri, { ...settings, vectorField }, list, onProgress);
          if (existing) return;
          try {
            await createSearchIndex(uri, settings, list[0].vector.length);
          } catch (err) {
            throw new Error(
              `The chunks were uploaded, but the search index was not created: ${messageOf(err)}`,
            );
          }
          reload();
        }}
      />
    </div>
  );
}
