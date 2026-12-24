"use client";

import { useState } from "react";
import { useCatalog, type Catalog, type CatalogItem } from "@/app/lib/catalog";
import { plural } from "@/app/lib/format";
import { updateGroup, useAppStore } from "@/app/lib/store";
import type { FaissSettings, VectorRecord } from "@/app/lib/types";
import {
  createFaissIndex,
  listFaissIndexes,
  readFaissContent,
  readFaissInfo,
  uploadToFaiss,
  type FaissContent,
} from "@/app/lib/vectordb/faiss";
import Picker from "../Picker";
import { Button, Collapsible, Field, Select, TextInput } from "../ui";
import UploadButton, { sizeMismatch } from "./UploadButton";

const PAGE = 25;

const METRICS = [
  { value: "cosine", label: "Cosine" },
  { value: "ip", label: "Dot product" },
  { value: "l2", label: "Euclidean" },
];

export default function Faiss({ records }: { records: VectorRecord[] | null }) {
  const server = useAppStore((s) => s.servers.faiss);
  const settings = useAppStore((s) => s.faiss);
  const change = (value: Partial<FaissSettings>) => updateGroup("faiss", value);

  const catalog: Catalog<CatalogItem & { total: number }> = {
    id: `faiss:${server}:${settings.directory}`,
    load: async () => {
      const indexes = await listFaissIndexes(server, settings.directory);
      return Promise.all(
        indexes.map(async ({ name, db_path }) => {
          const info = await readFaissInfo(server, db_path);
          return { id: db_path, name, dimensions: info.dimension, total: info.total };
        }),
      );
    },
  };
  const { items, loadedAt, reload } = useCatalog(catalog);
  const existing = items.find((item) => item.id === settings.path);
  const isUnknown = settings.path !== "" && loadedAt > 0 && !existing;
  // A full path was an index once, so it is not a name for a new one.
  const isGone = isUnknown && settings.path.includes("/");
  const isNew = isUnknown && !isGone;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Index"
          hint={
            existing
              ? `Holds ${plural(existing.total, "chunk")}.`
              : isNew && "New. Created when you upload."
          }
        >
          {(id) => (
            <Picker
              id={id}
              noun="index"
              creates
              picksOnly
              catalog={catalog}
              value={settings.path}
              onChange={(path) => change({ path })}
            />
          )}
        </Field>
        {isNew && (
          <Field label="Similarity">
            {(id) => (
              <Select
                id={id}
                value={settings.metric}
                options={METRICS}
                onChange={(metric) =>
                  change({ metric: metric as FaissSettings["metric"] })
                }
              />
            )}
          </Field>
        )}
      </div>
      <Collapsible title="Advanced settings" icon="settings">
        <Field label="Folder on the FAISS server" className="sm:max-w-sm">
          {(id) => (
            <TextInput
              id={id}
              className="font-mono"
              value={settings.directory}
              onChange={(event) => change({ directory: event.target.value, path: "" })}
            />
          )}
        </Field>
      </Collapsible>
      <UploadButton
        records={records}
        target={existing?.name ?? (isNew ? settings.path : "")}
        blocked={
          isGone
            ? "This index is no longer on the server. Choose another one."
            : sizeMismatch(existing?.dimensions, records?.[0].vector.length)
        }
        upload={async (list, onProgress) => {
          let path = settings.path;
          if (!existing) {
            const size = list[0].vector.length;
            path = (await createFaissIndex(server, path, size, settings)).db_path;
            change({ path });
          }
          try {
            await uploadToFaiss(server, path, list, onProgress);
          } finally {
            reload();
          }
        }}
      />
      {existing && existing.total > 0 && (
        <Contents
          key={`${existing.id}:${existing.total}`}
          server={server}
          path={existing.id}
        />
      )}
    </div>
  );
}

function Contents({ server, path }: { server: string; path: string }) {
  const [page, setPage] = useState<FaissContent["items"]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [error, setError] = useState("");

  const load = async (from: number) => {
    try {
      const content = await readFaissContent(server, path, from, PAGE);
      setPage(content.items);
      setTotal(content.total);
      setOffset(from);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <Collapsible
      title="See what is stored"
      onOpen={() => {
        if (page.length === 0) void load(0);
      }}
    >
      {error && <p className="text-sm text-danger">{error}</p>}
      <ul className="divide-y divide-line text-sm">
        {page.map((item) => (
          <li key={item.id} className="py-3">
            <p className="line-clamp-3 break-words">{item.text}</p>
            <p className="mt-1 truncate text-muted">{item.metadata.filename}</p>
          </li>
        ))}
      </ul>
      {total > PAGE && (
        <div className="flex items-center gap-3 pt-3 text-sm text-muted tabular-nums">
          <Button disabled={offset === 0} onClick={() => void load(offset - PAGE)}>
            Previous
          </Button>
          <Button
            disabled={offset + PAGE >= total}
            onClick={() => void load(offset + PAGE)}
          >
            Next
          </Button>
          {offset + 1} to {Math.min(offset + PAGE, total)} of{" "}
          {total.toLocaleString("en-US")}
        </div>
      )}
    </Collapsible>
  );
}
