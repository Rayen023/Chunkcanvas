"use client";

import { useVectorRecords } from "@/app/lib/actions";
import { plural } from "@/app/lib/format";
import { useIsLocalMode } from "@/app/lib/local-mode";
import { databaseNeeds, useProviderState } from "@/app/lib/providers";
import { useAppStore } from "@/app/lib/store";
import type { VectorDb, VectorRecord } from "@/app/lib/types";
import Chroma from "../databases/Chroma";
import Faiss from "../databases/Faiss";
import Mongodb from "../databases/Mongodb";
import Pinecone from "../databases/Pinecone";
import ProviderNotice from "../ProviderNotice";
import { Segmented } from "../ui";
import Step from "./Step";

const DATABASES: {
  value: VectorDb;
  label: string;
  Panel: (props: { records: VectorRecord[] | null }) => React.ReactNode;
}[] = [
  { value: "pinecone", label: "Pinecone", Panel: Pinecone },
  { value: "chroma", label: "Chroma", Panel: Chroma },
  { value: "mongodb", label: "MongoDB Atlas", Panel: Mongodb },
  { value: "faiss", label: "FAISS", Panel: Faiss },
];

export default function VectorDatabase() {
  const records = useVectorRecords();
  const isUploaded = useAppStore((s) => s.uploaded === s.chunks);
  const database = useAppStore((s) => s.database);
  const savedMode = useAppStore((s) => s.chroma.mode);
  const stateOf = useProviderState();
  const isLocal = useIsLocalMode();
  const chromaMode = isLocal ? savedMode : "cloud";
  const { Panel, label } =
    DATABASES.find(({ value }) => value === database) ?? DATABASES[0];

  return (
    <Step
      index={5}
      script="upload"
      status={
        records
          ? `${plural(records.length, "chunk")} ${isUploaded ? "uploaded" : "ready to upload"}`
          : "Embed the chunks first, then upload them."
      }
    >
      <div className="space-y-5">
        <Segmented
          label="Database"
          value={database}
          options={DATABASES.map(({ value, label }) => ({
            value,
            label,
            note: stateOf(databaseNeeds(value, chromaMode)).note,
          }))}
          onChange={(value) => useAppStore.setState({ database: value })}
        />
        <ProviderNotice label={label} needs={databaseNeeds(database, chromaMode)} />
        <Panel records={records} />
      </div>
    </Step>
  );
}
