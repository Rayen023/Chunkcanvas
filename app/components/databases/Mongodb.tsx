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

const CREATED_LATER = "New. Created when you upload.";

const isNew = (name: string, list: { items: CatalogItem[]; loadedAt: number }) =>
  name !== "" && list.loadedAt > 0 && !list.items.some((item) => item.id === name);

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

  const databaseCatalog = catalogOf("databases", async () =>
    toItems((await readMongodb(uri, { ...settings, database: "" })).databases),
  );
  const collectionCatalog =
    database === ""
      ? null
      : catalogOf(`${database}/collections`, async () =>
          toItems((await readMongodb(uri, { ...settings, collection: "" })).collections),
        );
  const indexCatalog =
    database === "" || collection === ""
      ? null
      : catalogOf(`${database}/${collection}/indexes`, async () =>
          (await readMongodb(uri, settings)).indexes.map((index) => ({
            id: index.name,
            name: index.name,
            dimensions: vectorFieldOf(index)?.numDimensions,
            index,
          })),
        );

  const databases = useCatalog(databaseCatalog);
  const collections = useCatalog(collectionCatalog);
  const indexes = useCatalog(indexCatalog);
  const existing = indexes.items.find((item) => item.id === settings.indexName);
  const isNewIndex = isNew(settings.indexName, indexes);
  const field = existing && vectorFieldOf(existing.index);
  const vectorField = field?.path ?? settings.vectorField;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Database" hint={isNew(database, databases) && CREATED_LATER}>
          {(id) => (
            <Picker
              id={id}
              noun="database"
              creates
              picksOnly
              catalog={databaseCatalog}
              value={database}
              onChange={(value) =>
                value !== database &&
                change({ database: value, collection: "", indexName: "" })
              }
            />
          )}
        </Field>
        <Field label="Collection" hint={isNew(collection, collections) && CREATED_LATER}>
          {(id) => (
            <Picker
              id={id}
              noun="collection"
              creates
              picksOnly
              catalog={collectionCatalog}
              value={collection}
              onChange={(value) =>
                value !== collection && change({ collection: value, indexName: "" })
              }
            />
          )}
        </Field>
        <Field label="Search index" hint={isNewIndex && CREATED_LATER}>
          {(id) => (
            <Picker
              id={id}
              noun="index"
              creates
              picksOnly={!!indexes.items[0] && !!vectorFieldOf(indexes.items[0].index)}
              catalog={indexCatalog}
              value={settings.indexName}
              onChange={(indexName) => change({ indexName })}
            />
          )}
        </Field>
        {isNewIndex && (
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
          existing || isNewIndex ? `${database}.${collection}` : ""
        }
        blocked={
          existing && !field
            ? "This index does not hold vectors. Choose another one, or type a new name."
            : sizeMismatch(field?.numDimensions, records?.[0].vector.length)
        }
        upload={async (list, onProgress) => {
          await uploadToMongodb(uri, { ...settings, vectorField }, list, onProgress);
          if (existing) return;
          databases.reload();
          collections.reload();
          try {
            await createSearchIndex(uri, settings, list[0].vector.length);
          } catch (err) {
            throw new Error(
              `The chunks were uploaded, but the search index was not created: ${messageOf(err)}`,
            );
          }
          indexes.reload();
        }}
      />
    </div>
  );
}
