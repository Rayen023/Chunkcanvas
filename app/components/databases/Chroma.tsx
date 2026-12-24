"use client";

import type { Catalog, CatalogItem } from "@/app/lib/catalog";
import { useIsLocalMode } from "@/app/lib/local-mode";
import { updateGroup, useAppStore } from "@/app/lib/store";
import type { ChromaSettings, VectorRecord } from "@/app/lib/types";
import {
  listCollections,
  listDatabases,
  uploadToChroma,
  type ChromaConnection,
} from "@/app/lib/vectordb/chroma";
import Picker from "../Picker";
import { Field, Segmented, TextInput } from "../ui";
import UploadButton from "./UploadButton";

const toItems = (names: string[]) => names.map((name) => ({ id: name, name }));

export default function Chroma({ records }: { records: VectorRecord[] | null }) {
  const isLocal = useIsLocalMode();
  const settings = useAppStore((s) => s.chroma);
  const apiKey = useAppStore((s) => s.keys.chroma);
  const server = useAppStore((s) => s.servers.chroma);

  const mode = isLocal ? settings.mode : "cloud";
  const change = (value: Partial<ChromaSettings>) => updateGroup("chroma", value);
  const connection: ChromaConnection =
    mode === "cloud" ? { mode, apiKey } : { mode, server };
  const ready = mode === "local" || (apiKey !== "" && settings.tenant !== "");
  const scope = `${mode}:${mode === "cloud" ? `${apiKey}:${settings.tenant}` : server}`;

  const catalogOf = (
    kind: string,
    load: () => Promise<string[]>,
  ): Catalog<CatalogItem> | null =>
    ready
      ? {
          id: `chroma-${kind}:${scope}`,
          load: async () => toItems(await load()),
        }
      : null;

  return (
    <div className="space-y-5">
      {isLocal && (
        <Segmented
          label="Where Chroma runs"
          value={mode}
          onChange={(value) => change({ mode: value, collection: "" })}
          options={[
            { value: "local", label: "Local" },
            { value: "cloud", label: "Chroma Cloud" },
          ]}
        />
      )}
      {mode === "cloud" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Tenant ID">
            {(id) => (
              <TextInput
                id={id}
                value={settings.tenant}
                onChange={(event) => change({ tenant: event.target.value.trim() })}
              />
            )}
          </Field>
          <Field label="Database">
            {(id) => (
              <Picker
                id={id}
                noun="database"
                catalog={catalogOf("databases", () =>
                  listDatabases(connection, settings),
                )}
                value={settings.database}
                onChange={(database) => change({ database, collection: "" })}
              />
            )}
          </Field>
        </div>
      )}
      <Field label="Collection">
        {(id) => (
          <Picker
            id={id}
            noun="collection"
            creates
            catalog={catalogOf(`collections:${settings.database}`, () =>
              listCollections(connection, settings),
            )}
            value={settings.collection}
            onChange={(collection) => change({ collection })}
          />
        )}
      </Field>
      <UploadButton
        key={`${mode}:${settings.collection}`}
        records={records}
        target={ready ? settings.collection : ""}
        upload={(list, onProgress) =>
          uploadToChroma(connection, settings, list, onProgress)
        }
      />
    </div>
  );
}
