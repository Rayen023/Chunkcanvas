"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useAppStore } from "@/app/lib/store";
import { PINECONE_ENVIRONMENTS, PIPELINE } from "@/app/lib/constants";
import ActionRow from "@/app/components/downloads/ActionRow";
import {
  ProviderSelector,
  ConfigContainer,
  ConfigHeader,
  ProviderOption,
} from "@/app/components/shared/ConfigSection";
import StatusMessage from "@/app/components/shared/StatusMessage";
import Tooltip from "@/app/components/shared/Tooltip";
import FaissSection from "@/app/components/faiss/FaissSection";
import MongodbSection from "@/app/components/mongodb/MongodbSection";
import type { ScriptConfig } from "@/app/lib/script-generator";
import type { VectorDbProvider } from "@/app/lib/types";
import { useIsLocalMode, LOCAL_VECTOR_DB_IDS } from "@/app/lib/local-mode";

interface ChromaItem {
  name: string;
  id?: string;
}

const DB_OPTIONS: ProviderOption[] = [
  {
    id: "pinecone",
    label: "Pinecone",
    icon: "/tech-icons/Pinecone-Icon--Streamline-Svg-Logos.svg",
    badge: "Cloud",
    requiresApiKey: true,
  },
  {
    id: "chroma",
    label: "Chroma",
    icon: "/tech-icons/Chroma--Streamline-Svg-Logos.svg",
    badge: "Hybrid",
    requiresApiKey: false,
  },
  {
    id: "mongodb",
    label: "MongoDB",
    icon: "/tech-icons/MongoDB.svg",
    badge: "Cloud",
    requiresApiKey: true,
  },
  {
    id: "faiss",
    label: "FAISS",
    icon: "/tech-icons/meta-color.svg",
    badge: "Local",
    requiresApiKey: false,
  },
];

export default function PineconeSection() {
  const editedChunks = useAppStore((s) => s.editedChunks);
  const chunkSourceFiles = useAppStore((s) => s.chunkSourceFiles);
  const parsedFilename = useAppStore((s) => s.parsedFilename);
  const embeddingsData = useAppStore((s) => s.embeddingsData);
  const chunksHash = useAppStore((s) => s.chunksHash);
  const embeddingsForChunksHash = useAppStore((s) => s.embeddingsForChunksHash);
  const pipeline = useAppStore((s) => s.pipeline);

  // Script dependencies
  const chunkingParams = useAppStore((s) => s.chunkingParams);
  const openrouterModel = useAppStore((s) => s.openrouterModel);
  const openrouterPrompt = useAppStore((s) => s.openrouterPrompt);
  const pdfEngine = useAppStore((s) => s.pdfEngine);
  const excelColumn = useAppStore((s) => s.excelColumn);
  const excelSheet = useAppStore((s) => s.excelSheet);
  const embeddingProvider = useAppStore((s) => s.embeddingProvider);
  const voyageModel = useAppStore((s) => s.voyageModel);
  const cohereModel = useAppStore((s) => s.cohereModel);
  const openrouterEmbeddingModel = useAppStore(
    (s) => s.openrouterEmbeddingModel,
  );
  const embeddingDimensions = useAppStore((s) => s.embeddingDimensions);

  const pineconeApiKey = useAppStore((s) => s.pineconeApiKey);
  const voyageApiKey = useAppStore((s) => s.voyageApiKey);
  const pineconeEnvKey = useAppStore((s) => s.pineconeEnvKey);
  const pineconeIndexName = useAppStore((s) => s.pineconeIndexName);
  const pineconeIndexes = useAppStore((s) => s.pineconeIndexes);
  const pineconeNamespace = useAppStore((s) => s.pineconeNamespace);
  const pineconeNamespaces = useAppStore((s) => s.pineconeNamespaces);
  const isUploading = useAppStore((s) => s.isUploadingPinecone);
  const pineconeError = useAppStore((s) => s.pineconeError);
  const pineconeSuccess = useAppStore((s) => s.pineconeSuccess);
  const envPineconeKey = useAppStore((s) => s.envKeys.pinecone);
  const pineconeFieldMapping = useAppStore((s) => s.pineconeFieldMapping);
  const setPineconeFieldMapping = useAppStore((s) => s.setPineconeFieldMapping);

  const chromaMode = useAppStore((s) => s.chromaMode);
  const chromaLocalUrl = useAppStore((s) => s.chromaLocalUrl);
  const chromaApiKey = useAppStore((s) => s.chromaApiKey);
  const chromaTenant = useAppStore((s) => s.chromaTenant);
  const chromaDatabase = useAppStore((s) => s.chromaDatabase);
  const chromaDatabases = useAppStore((s) => s.chromaDatabases);
  const chromaCollectionName = useAppStore((s) => s.chromaCollectionName);
  const chromaCollections = useAppStore((s) => s.chromaCollections);
  const isUploadingChroma = useAppStore((s) => s.isUploadingChroma);
  const chromaError = useAppStore((s) => s.chromaError);
  const chromaSuccess = useAppStore((s) => s.chromaSuccess);

  const setPineconeApiKey = useAppStore((s) => s.setPineconeApiKey);
  const setPineconeEnvKey = useAppStore((s) => s.setPineconeEnvKey);
  const setPineconeIndexName = useAppStore((s) => s.setPineconeIndexName);
  const setPineconeIndexes = useAppStore((s) => s.setPineconeIndexes);
  const setPineconeNamespace = useAppStore((s) => s.setPineconeNamespace);
  const setPineconeNamespaces = useAppStore((s) => s.setPineconeNamespaces);
  const setIsUploading = useAppStore((s) => s.setIsUploadingPinecone);
  const setPineconeError = useAppStore((s) => s.setPineconeError);
  const setPineconeSuccess = useAppStore((s) => s.setPineconeSuccess);

  const setChromaMode = useAppStore((s) => s.setChromaMode);
  const setChromaLocalUrl = useAppStore((s) => s.setChromaLocalUrl);
  const setChromaApiKey = useAppStore((s) => s.setChromaApiKey);
  const setChromaTenant = useAppStore((s) => s.setChromaTenant);
  const setChromaDatabase = useAppStore((s) => s.setChromaDatabase);
  const setChromaDatabases = useAppStore((s) => s.setChromaDatabases);
  const setChromaCollectionName = useAppStore((s) => s.setChromaCollectionName);
  const setChromaCollections = useAppStore((s) => s.setChromaCollections);
  const setIsUploadingChroma = useAppStore((s) => s.setIsUploadingChroma);
  const setChromaError = useAppStore((s) => s.setChromaError);
  const setChromaSuccess = useAppStore((s) => s.setChromaSuccess);
  const selectedDb = useAppStore((s) => s.selectedVectorDb);
  const setSelectedDb = useAppStore((s) => s.setSelectedVectorDb);
  const isLocal = useIsLocalMode();
  const disabledVectorDbIds = useMemo(
    () => (isLocal ? undefined : LOCAL_VECTOR_DB_IDS),
    [isLocal],
  );

  // Create index form state
  const [showCreate, setShowCreate] = useState(false);
  const [newIdxName, setNewIdxName] = useState("");
  const [newIdxDim, setNewIdxDim] = useState(1024);
  const [newIdxMetric, setNewIdxMetric] = useState<
    "cosine" | "euclidean" | "dotproduct"
  >("cosine");
  const [creating, setCreating] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Namespace creation state
  const [isCreatingNamespace, setIsCreatingNamespace] = useState(false);
  const [showCreateChromaCollection, setShowCreateChromaCollection] =
    useState(false);
  const [creatingChromaCollection, setCreatingChromaCollection] =
    useState(false);
  const [newChromaCollection, setNewChromaCollection] = useState("");
  const [showCreateChromaDatabase, setShowCreateChromaDatabase] =
    useState(false);
  const [creatingChromaDatabase, setCreatingChromaDatabase] = useState(false);
  const [newChromaDatabase, setNewChromaDatabase] = useState("");
  const [showExamples, setShowExamples] = useState(false);
  const [isListingChromaDatabases, setIsListingChromaDatabases] =
    useState(false);
  const [isListingChromaCollections, setIsListingChromaCollections] =
    useState(false);

  // Auto-fill env key
  useEffect(() => {
    if (!pineconeApiKey && envPineconeKey) setPineconeApiKey(envPineconeKey);
  }, [pineconeApiKey, envPineconeKey, setPineconeApiKey]);

  // Auto-switch away from local-only vector DBs and force chroma to cloud mode when remote
  useEffect(() => {
    if (isLocal) return;
    if (LOCAL_VECTOR_DB_IDS.has(selectedDb)) {
      setSelectedDb("pinecone");
    }
    if (selectedDb === "chroma" && chromaMode === "local") {
      setChromaMode("cloud");
    }
  }, [isLocal, selectedDb, chromaMode, setSelectedDb, setChromaMode]);

  // Check if we have valid pre-generated embeddings
  const hasEmbeddings =
    !!embeddingsData &&
    embeddingsData.length === editedChunks.length &&
    !!embeddingsForChunksHash &&
    embeddingsForChunksHash === chunksHash;

  // Fetch indexes when API key is set
  const fetchIndexes = useCallback(async () => {
    if (!pineconeApiKey) {
      setPineconeIndexes([]);
      return;
    }
    try {
      const { listIndexes } = await import("@/app/lib/pinecone-client");
      const indexes = await listIndexes(pineconeApiKey);
      setPineconeIndexes(indexes);
      if (indexes.length > 0 && !pineconeIndexName) {
        setPineconeIndexName(indexes[0]);
      }
    } catch {
      setPineconeIndexes([]);
    }
  }, [
    pineconeApiKey,
    pineconeIndexName,
    setPineconeIndexes,
    setPineconeIndexName,
  ]);

  useEffect(() => {
    fetchIndexes();
  }, [fetchIndexes]);

  const fetchChromaDatabases = useCallback(async () => {
    try {
      setIsListingChromaDatabases(true);
      setChromaError(null);

      if (chromaMode === "cloud") {
        if (!chromaApiKey || !chromaTenant) return;

        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url:
              "https://api.trychroma.com/api/v2/tenants/" +
              encodeURIComponent(chromaTenant) +
              "/databases",
            headers: { "x-chroma-token": chromaApiKey },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to list cloud databases");

        const names = (json.data || []).map((db: ChromaItem) => db.name);
        setChromaDatabases(names);
        if (names.length > 0 && !chromaDatabase) {
          setChromaDatabase(
            names.includes("default_database") ? "default_database" : names[0],
          );
        }
      } else {
        try {
          const base = chromaLocalUrl.trim() || "http://localhost:8000";
          const res = await fetch("/api/chroma/proxy", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              url: `${base.replace(/\/+$/, "")}/api/v2/tenants/default_tenant/databases`,
              method: "GET",
            }),
          });
          const json = await res.json();
          if (!res.ok || !json.success)
            throw new Error(json.message || "Failed to list local databases");

          const names = (json.data || []).map((db: ChromaItem) => db.name);
          setChromaDatabases(names.length > 0 ? names : ["default_database"]);
        } catch (err) {
          if (err instanceof TypeError && err.message === "Failed to fetch") {
            throw new Error("Failed to fetch. Ensure Local Chroma is running.");
          }
          setChromaDatabases(["default_database"]);
        }
        if (!chromaDatabase) setChromaDatabase("default_database");
      }
    } catch (err) {
      setChromaDatabases([]);
      setChromaError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsListingChromaDatabases(false);
    }
  }, [
    chromaMode,
    chromaApiKey,
    chromaTenant,
    chromaLocalUrl,
    chromaDatabase,
    setChromaDatabase,
    setChromaDatabases,
    setChromaError,
  ]);

  const fetchChromaCollections = useCallback(async () => {
    if (!chromaDatabase) return;
    try {
      setIsListingChromaCollections(true);
      setChromaError(null);

      if (chromaMode === "cloud") {
        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `https://api.trychroma.com/api/v2/tenants/${encodeURIComponent(chromaTenant)}/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            headers: { "x-chroma-token": chromaApiKey },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to list cloud collections");

        const names = (json.data || []).map((c: ChromaItem) => c.name);
        setChromaCollections(names);
        if (names.length > 0 && !chromaCollectionName) {
          setChromaCollectionName(names[0]);
        }
      } else {
        const base = chromaLocalUrl.trim() || "http://localhost:8000";
        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `${base.replace(/\/+$/, "")}/api/v2/tenants/default_tenant/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            method: "GET",
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to list local collections");

        const names = (json.data || []).map((c: ChromaItem) => c.name);
        setChromaCollections(names);
        if (names.length > 0 && !chromaCollectionName) {
          setChromaCollectionName(names[0]);
        }
      }
    } catch (err) {
      setChromaCollections([]);
      if (
        err instanceof TypeError &&
        err.message === "Failed to fetch" &&
        chromaMode === "local"
      ) {
        setChromaError(
          "CORS Error: Local Chroma is blocking the request. See Sidebar for help enabling CORS.",
        );
      } else {
        setChromaError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setIsListingChromaCollections(false);
    }
  }, [
    chromaMode,
    chromaTenant,
    chromaDatabase,
    chromaApiKey,
    chromaLocalUrl,
    chromaCollectionName,
    setChromaCollectionName,
    setChromaCollections,
    setChromaError,
  ]);

  useEffect(() => {
    if (selectedDb !== "chroma") return;
    const timer = setTimeout(() => {
      void fetchChromaDatabases();
    }, 0);
    return () => clearTimeout(timer);
  }, [
    selectedDb,
    chromaMode,
    chromaLocalUrl,
    chromaApiKey,
    chromaTenant,
    fetchChromaDatabases,
  ]);

  useEffect(() => {
    if (selectedDb !== "chroma" || !chromaDatabase) return;
    const timer = setTimeout(() => {
      void fetchChromaCollections();
    }, 0);
    return () => clearTimeout(timer);
  }, [selectedDb, chromaDatabase, fetchChromaCollections]);

  // Fetch namespaces when index is set
  useEffect(() => {
    if (!pineconeApiKey || !pineconeIndexName) {
      setPineconeNamespaces([]);
      return;
    }
    let active = true;
    (async () => {
      try {
        const { listNamespaces } = await import("@/app/lib/pinecone-client");
        const namespaces = await listNamespaces(
          pineconeApiKey,
          pineconeIndexName,
        );
        if (!active) return;
        setPineconeNamespaces(namespaces);
        // Default logic: if we have namespaces, pick first one (often just "")
        // Otherwise prompt to create.
        if (
          namespaces.length > 0 &&
          !pineconeNamespace &&
          !isCreatingNamespace
        ) {
          // If we have an empty string namespace (default), pick it
          if (namespaces.includes("")) setPineconeNamespace("");
          else setPineconeNamespace(namespaces[0]);
          setIsCreatingNamespace(false);
        } else if (namespaces.length === 0) {
          setIsCreatingNamespace(true);
          setPineconeNamespace("");
        }
      } catch (err) {
        console.error("Failed to list namespaces:", err);
      }
    })();
    return () => {
      active = false;
    };
  }, [
    pineconeApiKey,
    pineconeIndexName,
    setPineconeNamespaces,
    setPineconeNamespace,
    isCreatingNamespace,
    pineconeNamespace,
  ]);

  // Create new index
  const handleCreateIndex = useCallback(async () => {
    if (!newIdxName.trim() || !pineconeApiKey) return;
    setCreating(true);
    setPineconeError(null);
    try {
      const { createIndex } = await import("@/app/lib/pinecone-client");
      const env = PINECONE_ENVIRONMENTS.find((e) => e.key === pineconeEnvKey)!;
      await createIndex(
        pineconeApiKey,
        newIdxName.trim(),
        newIdxDim,
        newIdxMetric,
        env,
      );
      // Refresh list
      await fetchIndexes();
      setPineconeIndexName(newIdxName.trim());
      setShowCreate(false);
      setNewIdxName("");
    } catch (err) {
      setPineconeError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreating(false);
    }
  }, [
    newIdxName,
    newIdxDim,
    newIdxMetric,
    pineconeApiKey,
    pineconeEnvKey,
    fetchIndexes,
    setPineconeError,
    setPineconeIndexName,
  ]);

  // Upload chunks
  const handleUpload = useCallback(async () => {
    // If we have embeddings, we don't need voyageApiKey. If not, we do.
    const needsVoyageKey = !hasEmbeddings;
    if (!pineconeApiKey || !pineconeIndexName || editedChunks.length === 0)
      return;
    if (needsVoyageKey && !voyageApiKey) return;

    setIsUploading(true);
    setPineconeError(null);
    setPineconeSuccess(null);
    setUploadProgress(0);

    try {
      const { uploadChunks } = await import("@/app/lib/pinecone-client");
      await uploadChunks(
        pineconeApiKey,
        voyageApiKey,
        voyageModel,
        pineconeIndexName,
        editedChunks,
        parsedFilename,
        (pct) => setUploadProgress(pct),
        hasEmbeddings ? embeddingsData : null, // Pass existing embeddings if available
        pineconeNamespace, // Pass namespace
        chunkSourceFiles.length > 0 ? chunkSourceFiles : undefined,
        pineconeFieldMapping,
      );
      setPineconeSuccess(
        `Chunks successfully uploaded to index "${pineconeIndexName}" (namespace: "${pineconeNamespace || "default"}").`,
      );
    } catch (err) {
      setPineconeError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsUploading(false);
    }
  }, [
    pineconeApiKey,
    voyageApiKey,
    voyageModel,
    pineconeIndexName,
    editedChunks,
    parsedFilename,
    setIsUploading,
    setPineconeError,
    setPineconeSuccess,
    hasEmbeddings,
    embeddingsData,
    pineconeNamespace,
    chunkSourceFiles,
    pineconeFieldMapping,
  ]);

  const [generatingScript, setGeneratingScript] = useState(false);

  const handleCreateChromaCollection = useCallback(async () => {
    if (!newChromaCollection.trim()) return;
    setCreatingChromaCollection(true);
    setChromaError(null);
    setChromaSuccess(null);
    try {
      const name = newChromaCollection.trim();

      if (chromaMode === "cloud") {
        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `https://api.trychroma.com/api/v2/tenants/${encodeURIComponent(chromaTenant)}/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            method: "POST",
            headers: { "x-chroma-token": chromaApiKey },
            body: {
              name,
              metadata: { created_by: "chunkcanvas" },
              get_or_create: true,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to create cloud collection");
      } else {
        const base = chromaLocalUrl.trim() || "http://localhost:8000";
        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `${base.replace(/\/+$/, "")}/api/v2/tenants/default_tenant/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            method: "POST",
            body: {
              name,
              metadata: { created_by: "chunkcanvas" },
              get_or_create: true,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to create local collection");
      }

      setChromaCollectionName(name);
      setNewChromaCollection("");
      setChromaSuccess(`Collection "${name}" is ready.`);
      await fetchChromaCollections();
    } catch (err) {
      setChromaError(err instanceof Error ? err.message : String(err));
    } finally {
      setCreatingChromaCollection(false);
    }
  }, [
    newChromaCollection,
    chromaMode,
    chromaTenant,
    chromaDatabase,
    chromaApiKey,
    chromaLocalUrl,
    setChromaCollectionName,
    setChromaError,
    setChromaSuccess,
    fetchChromaCollections,
  ]);

  const handleUploadToChroma = useCallback(async () => {
    if (!chromaCollectionName || editedChunks.length === 0) return;
    if (!hasEmbeddings || !embeddingsData) return;
    setIsUploadingChroma(true);
    setChromaError(null);
    setChromaSuccess(null);
    try {
      const ids = editedChunks.map((_, index) => {
        const sourceFile = chunkSourceFiles[index] || parsedFilename || "chunk";
        return `${sourceFile}_chunk_${index}`;
      });
      const metadatas = editedChunks.map((_, index) => ({
        filename: chunkSourceFiles[index] || parsedFilename || "",
        chunk_index: index,
      }));

      if (chromaMode === "cloud") {
        // We need the collection ID for the cloud upsert URL
        const listRes = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `https://api.trychroma.com/api/v2/tenants/${encodeURIComponent(chromaTenant)}/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            headers: { "x-chroma-token": chromaApiKey },
          }),
        });
        const listJson = await listRes.json();
        const collectionId = (listJson.data || []).find(
          (c: ChromaItem) => c.name === chromaCollectionName,
        )?.id;
        if (!collectionId) throw new Error("Could not find collection ID");

        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `https://api.trychroma.com/api/v2/tenants/${encodeURIComponent(chromaTenant)}/databases/${encodeURIComponent(chromaDatabase)}/collections/${collectionId}/upsert`,
            method: "POST",
            headers: { "x-chroma-token": chromaApiKey },
            body: {
              ids,
              documents: editedChunks,
              metadatas,
              embeddings: embeddingsData,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to upload to cloud");
      } else {
        const base = chromaLocalUrl.trim() || "http://localhost:8000";
        const cleanBase = base.replace(/\/+$/, "");

        // 1. Get collection ID
        const listRes = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `${cleanBase}/api/v2/tenants/default_tenant/databases/${encodeURIComponent(chromaDatabase)}/collections`,
            method: "GET",
          }),
        });
        const listJson = await listRes.json();
        const collectionId = (listJson.data || []).find(
          (c: ChromaItem) => c.name === chromaCollectionName,
        )?.id;
        if (!collectionId)
          throw new Error("Could not find local collection ID");

        // 2. Upsert
        const res = await fetch("/api/chroma/proxy", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: `${cleanBase}/api/v2/tenants/default_tenant/databases/${encodeURIComponent(chromaDatabase)}/collections/${collectionId}/upsert`,
            method: "POST",
            body: {
              ids,
              documents: editedChunks,
              metadatas,
              embeddings: embeddingsData,
            },
          }),
        });
        const json = await res.json();
        if (!res.ok || !json.success)
          throw new Error(json.message || "Failed to upload to local Chroma");
      }

      setChromaSuccess(
        `Chunks successfully uploaded to Chroma collection "${chromaCollectionName}" (${chromaMode}).`,
      );
    } catch (err) {
      if (
        err instanceof TypeError &&
        err.message === "Failed to fetch" &&
        chromaMode === "local"
      ) {
        setChromaError(
          "CORS Error: Local Chroma is blocking the request. See Sidebar for help enabling CORS.",
        );
      } else {
        setChromaError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setIsUploadingChroma(false);
    }
  }, [
    chromaCollectionName,
    editedChunks,
    chunkSourceFiles,
    parsedFilename,
    chromaMode,
    chromaTenant,
    chromaDatabase,
    chromaApiKey,
    chromaLocalUrl,
    hasEmbeddings,
    embeddingsData,
    setIsUploadingChroma,
    setChromaError,
    setChromaSuccess,
  ]);

  const handleGenerateScript = useCallback(async () => {
    setGeneratingScript(true);
    try {
      const { generatePipelineScript } =
        await import("@/app/lib/script-generator");
      const { downloadZip } = await import("@/app/lib/downloads");
      const { PINECONE_ENVIRONMENTS } = await import("@/app/lib/constants");

      const env = PINECONE_ENVIRONMENTS.find((e) => e.key === pineconeEnvKey);
      const isSpreadsheet =
        pipeline === PIPELINE.EXCEL_SPREADSHEET ||
        pipeline === PIPELINE.CSV_SPREADSHEET;

      const config: ScriptConfig = {
        pipeline,
        chunkingParams,
        filename: parsedFilename,
        openrouterModel,
        openrouterPrompt,
        pdfEngine,
        excelColumn: isSpreadsheet ? excelColumn : undefined,
        excelSheet: isSpreadsheet ? excelSheet : undefined,
        embeddingProvider,
        voyageModel,
        cohereModel,
        openrouterEmbeddingModel,
        embeddingDimensions,
        pineconeIndexName,
        pineconeCloud: env?.cloud,
        pineconeRegion: env?.region,
      };

      const files = generatePipelineScript("pinecone", config);
      const stem = parsedFilename.replace(/\.[^.]+$/, "") || "document";
      await downloadZip(
        files as unknown as Record<string, string>,
        `${stem}_pinecone_pipeline.zip`,
      );
    } finally {
      setGeneratingScript(false);
    }
  }, [
    pipeline,
    chunkingParams,
    parsedFilename,
    openrouterModel,
    openrouterPrompt,
    pdfEngine,
    excelColumn,
    excelSheet,
    embeddingProvider,
    voyageModel,
    cohereModel,
    openrouterEmbeddingModel,
    embeddingDimensions,
    pineconeIndexName,
    pineconeEnvKey,
  ]);

  if (editedChunks.length === 0) return null;

  const activeDbOption = DB_OPTIONS.find((option) => option.id === selectedDb);

  return (
    <div className="bg-card rounded-xl shadow-sm border border-silver-light p-6 space-y-4">
      <h2 className="text-lg font-semibold text-gunmetal">
        <span className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-sandy text-white text-xs font-bold mr-2">
          6
        </span>
        Vector Databases
      </h2>

      {/* DB Selector */}
      <div>
        <label className="block text-sm font-medium text-gunmetal mb-2">
          Vector Database Provider
        </label>
        <ProviderSelector
          options={DB_OPTIONS}
          selectedId={selectedDb}
          onSelect={(id) => setSelectedDb(id as VectorDbProvider)}
          disabledIds={disabledVectorDbIds}
          disabledTooltip="Requires local setup — clone the repo and run locally to use FAISS"
        />
      </div>

      <ConfigContainer active>
        <ConfigHeader
          title={`${activeDbOption?.label || "Provider"} Configuration`}
          icon={activeDbOption?.icon}
          description={
            activeDbOption?.badge === "Cloud"
              ? "Cloud provider selected. API key is required."
              : activeDbOption?.badge === "Hybrid"
                ? "Hybrid provider selected. Cloud mode requires API key."
                : ""
          }
        />

        {selectedDb === "pinecone" && (
          <div className="space-y-4 animate-in fade-in slide-in-from-top-1 duration-300">
            {/* API Keys */}
            <div className="grid grid-cols-1 gap-4">
              <div>
                <label className="block text-sm font-medium text-gunmetal mb-1">
                  Pinecone API Key
                </label>
                <input
                  type="password"
                  value={pineconeApiKey}
                  onChange={(e) => setPineconeApiKey(e.target.value)}
                  placeholder="pcsk_..."
                  className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                />
              </div>
            </div>

            {!pineconeApiKey && (
              <p className="text-xs text-silver-dark">
                Enter a Pinecone API key to see available environments and
                indexes.
              </p>
            )}

            {pineconeApiKey && (
              <>
                {/* Environment */}
                <div>
                  <label className="block text-sm font-medium text-gunmetal mb-2">
                    Pinecone Environment
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {PINECONE_ENVIRONMENTS.map((env) => {
                      const isSelected = pineconeEnvKey === env.key;
                      return (
                        <Tooltip key={env.key} content={env.label}>
                          <button
                            type="button"
                            onClick={() => setPineconeEnvKey(env.key)}
                            className={`
                            w-auto text-left rounded-lg border px-3 py-1.5 transition-all duration-150 cursor-pointer flex items-center gap-2
                            ${
                              isSelected
                                ? "border-sandy bg-sandy/8 ring-2 ring-sandy/30"
                                : "border-silver-light bg-card hover:border-sandy/50 hover:bg-sandy/4"
                            }
                          `}
                          >
                            <span
                              className={`
                              flex-shrink-0 h-3 w-3 rounded-full border-2 flex items-center justify-center transition-colors
                              ${isSelected ? "border-sandy" : "border-silver"}
                            `}
                            >
                              {isSelected && (
                                <span className="h-1 w-1 rounded-full bg-sandy" />
                              )}
                            </span>
                            <span
                              className={`text-[11px] truncate max-w-[100px] ${isSelected ? "text-gunmetal font-medium" : "text-gunmetal-light"}`}
                            >
                              {env.label}
                            </span>
                          </button>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-4 pt-2">
                  {/* Index Selection & Creation */}
                  <div className="space-y-4">
                    {/* Select Index */}
                    <div>
                      <label className="block text-sm font-medium text-gunmetal mb-2">
                        Select Index
                      </label>

                      {/* Create Index — collapsible */}
                      <details
                        open={showCreate}
                        onToggle={(e) =>
                          setShowCreate((e.target as HTMLDetailsElement).open)
                        }
                        className="group rounded-lg border border-silver-light overflow-hidden mb-4"
                      >
                        <summary className="cursor-pointer  list-none flex items-center gap-2 bg-card px-4 py-3 hover:bg-sandy/4 transition-colors">
                          <svg
                            className="h-4 w-4 text-sandy flex-shrink-0 group-open:rotate-90 transition-transform"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                          <span className="text-sm font-medium text-gunmetal">
                            Create New Index
                          </span>
                          <svg
                            className="h-4 w-4 text-sandy ml-auto"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 4v16m8-8H4"
                            />
                          </svg>
                        </summary>
                        <div className="border-t border-silver-light bg-gray-50 dark:bg-white/5 px-4 py-4 space-y-3">
                          <input
                            type="text"
                            value={newIdxName}
                            onChange={(e) => setNewIdxName(e.target.value)}
                            placeholder="Index name"
                            className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                          />
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-xs font-medium text-gunmetal-light mb-1">
                                Dimensions
                              </label>
                              <input
                                type="number"
                                value={newIdxDim}
                                onChange={(e) =>
                                  setNewIdxDim(Number(e.target.value))
                                }
                                className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-medium text-gunmetal-light mb-1">
                                Metric
                              </label>
                              <div className="flex gap-1.5">
                                {(
                                  ["cosine", "euclidean", "dotproduct"] as const
                                ).map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setNewIdxMetric(m)}
                                    className={`
                                      flex-1 rounded-lg border px-2 py-2 text-xs font-medium transition-all cursor-pointer
                                      ${
                                        newIdxMetric === m
                                          ? "border-sandy bg-sandy/10 text-sandy-dark"
                                          : "border-silver-light bg-card text-gunmetal-light hover:border-sandy/50"
                                      }
                                    `}
                                  >
                                    {m}
                                  </button>
                                ))}
                              </div>
                            </div>
                          </div>
                          <button
                            onClick={handleCreateIndex}
                            disabled={!newIdxName.trim() || creating}
                            className="w-full rounded-lg bg-sandy px-3 py-2.5 text-sm font-medium text-white hover:bg-sandy-light active:bg-sandy-dark disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors flex items-center justify-center gap-2"
                          >
                            {creating ? (
                              <>
                                <svg
                                  className="h-4 w-4 animate-spin"
                                  viewBox="0 0 24 24"
                                  fill="none"
                                >
                                  <circle
                                    className="opacity-25"
                                    cx="12"
                                    cy="12"
                                    r="10"
                                    stroke="currentColor"
                                    strokeWidth="4"
                                  />
                                  <path
                                    className="opacity-75"
                                    fill="currentColor"
                                    d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                                  />
                                </svg>
                                Creating…
                              </>
                            ) : (
                              <>
                                <svg
                                  className="h-4 w-4"
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path
                                    strokeLinecap="round"
                                    strokeLinejoin="round"
                                    d="M12 4v16m8-8H4"
                                  />
                                </svg>
                                Create Index
                              </>
                            )}
                          </button>
                        </div>
                      </details>

                      {/* Index List */}
                      {pineconeIndexes.length === 0 ? (
                        <div className="rounded-lg border border-dashed border-silver p-4 text-center">
                          <p className="text-xs text-silver-dark">
                            No indexes found — create one below.
                          </p>
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {pineconeIndexes.map((idx) => {
                            const isSelected = pineconeIndexName === idx;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => setPineconeIndexName(idx)}
                                className={`
                                  w-auto text-left rounded-lg border px-3 py-1.5 transition-all duration-150 cursor-pointer flex items-center gap-2
                                  ${
                                    isSelected
                                      ? "border-sandy bg-sandy/8 ring-2 ring-sandy/30"
                                      : "border-silver-light bg-card hover:border-sandy/50 hover:bg-sandy/4"
                                  }
                                `}
                              >
                                <span
                                  className={`
                                    flex-shrink-0 h-3 w-3 rounded-full border-2 flex items-center justify-center transition-colors
                                    ${isSelected ? "border-sandy" : "border-silver"}
                                  `}
                                >
                                  {isSelected && (
                                    <span className="h-1 w-1 rounded-full bg-sandy" />
                                  )}
                                </span>
                                <span
                                  className={`text-[11px] font-medium font-mono ${isSelected ? "text-gunmetal" : "text-gunmetal-light"}`}
                                >
                                  {idx}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Namespace Selection */}
                {pineconeIndexName && (
                  <div>
                    <label className="block text-sm font-medium text-gunmetal mb-2">
                      Select Namespace
                    </label>

                    {/* Create Namespace — collapsible */}
                    <div className="mb-4">
                      <details
                        open={isCreatingNamespace}
                        onToggle={(e) =>
                          setIsCreatingNamespace(
                            (e.target as HTMLDetailsElement).open,
                          )
                        }
                        className="group rounded-lg border border-silver-light overflow-hidden"
                      >
                        <summary className="cursor-pointer  list-none flex items-center gap-2 bg-card px-4 py-3 hover:bg-sandy/4 transition-colors">
                          <svg
                            className="h-4 w-4 text-sandy flex-shrink-0 group-open:rotate-90 transition-transform"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                          <span className="text-sm font-medium text-gunmetal">
                            Create / Enter New Namespace
                          </span>
                          <svg
                            className="h-4 w-4 text-sandy ml-auto"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                            strokeWidth={2}
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              d="M12 4v16m8-8H4"
                            />
                          </svg>
                        </summary>
                        <div className="border-t border-silver-light bg-gray-50 dark:bg-white/5 px-4 py-4 space-y-3">
                          <input
                            type="text"
                            value={pineconeNamespace}
                            onChange={(e) =>
                              setPineconeNamespace(e.target.value)
                            }
                            placeholder="Namespace name (e.g., project-x)"
                            className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none font-mono"
                          />
                          <p className="text-[10px] text-silver-dark mt-1">
                            Data will be uploaded to this namespace. If it
                            doesn&apos;t exist, it will be created implicitly.
                          </p>
                        </div>
                      </details>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {pineconeNamespaces.map((ns) => {
                        const isSelected =
                          !isCreatingNamespace && pineconeNamespace === ns;
                        const displayNs = ns === "" ? "(Default)" : ns;
                        return (
                          <button
                            key={ns}
                            type="button"
                            onClick={() => {
                              setPineconeNamespace(ns);
                              setIsCreatingNamespace(false);
                            }}
                            className={`
                            w-auto text-left rounded-lg border px-3 py-1.5 transition-all duration-150 cursor-pointer flex items-center gap-2
                            ${
                              isSelected
                                ? "border-sandy bg-sandy/8 ring-2 ring-sandy/30"
                                : "border-silver-light bg-card hover:border-sandy/50 hover:bg-sandy/4"
                            }
                          `}
                          >
                            <span
                              className={`
                              flex-shrink-0 h-3 w-3 rounded-full border-2 flex items-center justify-center transition-colors
                              ${isSelected ? "border-sandy" : "border-silver"}
                            `}
                            >
                              {isSelected && (
                                <span className="h-1 w-1 rounded-full bg-sandy" />
                              )}
                            </span>
                            <span
                              className={`text-[11px] font-medium font-mono ${isSelected ? "text-gunmetal" : "text-gunmetal-light"}`}
                            >
                              {displayNs}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* ── Field Name Editor ── */}
                <div>
                  <label className="block text-sm font-medium text-gunmetal mb-2">
                    Upload Field Names
                  </label>
                  <details className="group rounded-lg border border-silver-light overflow-hidden">
                    <summary className="cursor-pointer  list-none flex items-center gap-2 bg-card px-4 py-3 hover:bg-sandy/4 transition-colors">
                      <svg
                        className="h-4 w-4 text-sandy flex-shrink-0 group-open:rotate-90 transition-transform"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                      <span className="text-sm font-medium text-gunmetal">
                        Configure Field Names
                      </span>
                      <span className="ml-auto text-[10px] text-silver-dark">
                        Customize vector field names
                      </span>
                    </summary>
                    <div className="border-t border-silver-light bg-gray-50 dark:bg-white/5 px-4 py-4 space-y-3">
                      <p className="text-[10px] text-silver-dark mb-2">
                        Edit the field names used when uploading vectors to
                        Pinecone.
                      </p>

                      {/* ID Prefix */}
                      <div>
                        <label className="block text-xs font-medium text-gunmetal-light mb-1">
                          Vector ID Prefix
                        </label>
                        <input
                          type="text"
                          value={pineconeFieldMapping.idPrefix}
                          onChange={(e) =>
                            setPineconeFieldMapping({
                              idPrefix: e.target.value,
                            })
                          }
                          placeholder={parsedFilename || "filename"}
                          className="w-full rounded-lg border border-silver px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                        />
                        <p className="text-[10px] text-silver-dark mt-0.5">
                          ID format:{" "}
                          <code className="font-mono text-gunmetal-light">{`{prefix}_chunk_{index}`}</code>
                          {" — "}leave empty to use source filename
                        </p>
                      </div>

                      {/* Text Field */}
                      <div>
                        <label className="block text-xs font-medium text-gunmetal-light mb-1">
                          Metadata: Text Field Name
                        </label>
                        <input
                          type="text"
                          value={pineconeFieldMapping.textField}
                          onChange={(e) =>
                            setPineconeFieldMapping({
                              textField: e.target.value,
                            })
                          }
                          placeholder="text"
                          className="w-full rounded-lg border border-silver px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                        />
                      </div>

                      {/* Filename Field */}
                      <div>
                        <label className="block text-xs font-medium text-gunmetal-light mb-1">
                          Metadata: Filename Field Name
                        </label>
                        <input
                          type="text"
                          value={pineconeFieldMapping.filenameField}
                          onChange={(e) =>
                            setPineconeFieldMapping({
                              filenameField: e.target.value,
                            })
                          }
                          placeholder="filename"
                          className="w-full rounded-lg border border-silver px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                        />
                      </div>

                      {/* Preview */}
                      <div className="rounded-lg bg-slate-900 p-3 text-[10px] font-mono text-slate-300 space-y-1">
                        <p className="text-slate-500">
                          {"// Upload preview per vector:"}
                        </p>
                        <p>{`{`}</p>
                        <p className="pl-3">{`id: "${pineconeFieldMapping.idPrefix || parsedFilename || "file"}_chunk_0",`}</p>
                        <p className="pl-3">{`values: [0.123, -0.456, ...],`}</p>
                        <p className="pl-3">{`metadata: {`}</p>
                        <p className="pl-6">{`${pineconeFieldMapping.filenameField || "filename"}: "example.pdf",`}</p>
                        <p className="pl-6">{`${pineconeFieldMapping.textField || "text"}: "chunk content..."`}</p>
                        <p className="pl-3">{`}`}</p>
                        <p>{`}`}</p>
                        <p className="text-slate-500">{`// namespace: "${pineconeNamespace || "(default)"}"`}</p>
                      </div>
                    </div>
                  </details>
                </div>

                {/* Embeddings Requirement Check */}
                {!hasEmbeddings && (
                  <StatusMessage type="warning" label="Note:">
                    You must generate embeddings in the Embeddings step above
                    before uploading.
                  </StatusMessage>
                )}

                {/* Action Buttons */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {/* Upload Button */}
                  <button
                    onClick={handleUpload}
                    disabled={
                      !pineconeIndexName || !hasEmbeddings || isUploading
                    }
                    className="flex items-center justify-center gap-2 rounded-lg bg-sandy px-4 py-3 text-sm font-medium text-white hover:bg-sandy-light active:bg-sandy-dark disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                  >
                    {isUploading ? (
                      <>
                        <svg
                          className="h-4 w-4 animate-spin"
                          viewBox="0 0 24 24"
                          fill="none"
                        >
                          <circle
                            className="opacity-25"
                            cx="12"
                            cy="12"
                            r="10"
                            stroke="currentColor"
                            strokeWidth="4"
                          />
                          <path
                            className="opacity-75"
                            fill="currentColor"
                            d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                          />
                        </svg>
                        Uploading… {uploadProgress}%
                      </>
                    ) : (
                      <>
                        <svg
                          className="h-4 w-4"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                          />
                        </svg>
                        Upload Chunks to Pinecone
                      </>
                    )}
                  </button>

                  {/* Script download */}
                  <ActionRow
                    onGenerateScript={handleGenerateScript}
                    scriptLabel="Generate Script"
                    isGeneratingScript={generatingScript}
                    scriptOnly={true}
                  />
                </div>
              </>
            )}

            {/* Status messages */}
            {pineconeError && (
              <StatusMessage type="error" label="Error:">
                {pineconeError}
              </StatusMessage>
            )}
            {pineconeSuccess && (
              <StatusMessage type="success" label="Success:">
                {pineconeSuccess}
              </StatusMessage>
            )}
          </div>
        )}

        {selectedDb === "chroma" && (
          <div className="space-y-4 animate-in fade-in slide-in-from-top-1 duration-300">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {(
                [
                  { key: "local", label: "Local Chroma" },
                  { key: "cloud", label: "Chroma Cloud" },
                ] as const
              ).map((mode) => {
                const selected = chromaMode === mode.key;
                const isLocalDisabled = mode.key === "local" && !isLocal;
                return (
                  <button
                    key={mode.key}
                    type="button"
                    onClick={() => {
                      if (!isLocalDisabled) setChromaMode(mode.key);
                    }}
                    disabled={isLocalDisabled}
                    className={`rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ${
                      isLocalDisabled
                        ? "opacity-40 cursor-not-allowed bg-card border-silver-light text-silver-dark grayscale"
                        : selected
                          ? "border-sandy bg-sandy/10 text-gunmetal cursor-pointer"
                          : "border-silver-light bg-card text-gunmetal-light hover:border-sandy/50 cursor-pointer"
                    }`}
                    title={
                      isLocalDisabled
                        ? "Requires local setup — clone the repo to use local Chroma"
                        : undefined
                    }
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>

            {chromaMode === "local" && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-sm font-medium text-gunmetal">
                    Local Chroma URL
                  </label>
                  <button
                    type="button"
                    onClick={() => fetchChromaDatabases()}
                    disabled={
                      isListingChromaDatabases || !chromaLocalUrl.trim()
                    }
                    className="text-xs text-sandy hover:text-sandy-dark cursor-pointer disabled:opacity-50 flex items-center gap-1"
                  >
                    {isListingChromaDatabases ? "Refreshing..." : "Refresh"}
                  </button>
                </div>
                <input
                  type="text"
                  value={chromaLocalUrl}
                  onChange={(e) => setChromaLocalUrl(e.target.value)}
                  placeholder="http://localhost:8030"
                  className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                />
                <div className="mt-1">
                  <button
                    type="button"
                    onClick={() => setShowExamples((v) => !v)}
                    className="text-[10px] text-sandy hover:underline cursor-pointer"
                  >
                    {showExamples
                      ? "Hide launch command"
                      : "Show launch command"}
                  </button>
                  {showExamples && (
                    <div className="mt-2 space-y-2">
                      <p className="text-[9px] text-gunmetal-light font-medium uppercase tracking-wider">
                        Docker Compose
                      </p>
                      <div className="p-2 bg-slate-900 rounded text-[10px] font-mono text-slate-300 break-all select-auto whitespace-pre-wrap">
                        docker compose up chroma -d
                      </div>
                      <p className="text-[9px] text-gunmetal-light font-medium uppercase tracking-wider">
                        Standalone
                      </p>
                      <div className="p-2 bg-slate-900 rounded text-[10px] font-mono text-slate-300 break-all select-auto whitespace-pre-wrap">
                        chroma run --host localhost --port 8030 --path
                        ./backend/my_chroma_data
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {chromaMode === "cloud" && (
              <div className="space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-gunmetal mb-1">
                      Chroma API Key
                    </label>
                    <input
                      type="password"
                      value={chromaApiKey}
                      onChange={(e) => setChromaApiKey(e.target.value)}
                      placeholder="ck_..."
                      className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-gunmetal mb-1">
                      Tenant ID
                    </label>
                    <input
                      type="text"
                      value={chromaTenant}
                      onChange={(e) => setChromaTenant(e.target.value)}
                      placeholder="tenant-id"
                      className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                    />
                    <p className="text-[10px] text-silver-dark mt-0.5">
                      Required by Chroma Cloud to scope your data. Found in your
                      Chroma Cloud dashboard.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {(chromaMode === "local" && chromaLocalUrl) ||
            (chromaMode === "cloud" && chromaApiKey) ? (
              <>
                {/* Database Selection & Creation */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-medium text-gunmetal">
                      Select Database
                    </label>
                    <button
                      type="button"
                      onClick={() => fetchChromaDatabases()}
                      disabled={isListingChromaDatabases}
                      className="text-xs text-sandy hover:text-sandy-dark cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      {isListingChromaDatabases ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>

                  {/* Create Database — collapsible (local only; Chroma Cloud manages databases via dashboard) */}
                  {chromaMode === "local" ? (
                    <details
                      open={showCreateChromaDatabase}
                      onToggle={(e) =>
                        setShowCreateChromaDatabase(
                          (e.target as HTMLDetailsElement).open,
                        )
                      }
                      className="group rounded-lg border border-silver-light overflow-hidden mb-4"
                    >
                      <summary className="cursor-pointer list-none flex items-center gap-2 bg-card px-4 py-3 hover:bg-sandy/4 transition-colors">
                        <svg
                          className="h-4 w-4 text-sandy flex-shrink-0 group-open:rotate-90 transition-transform"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M9 5l7 7-7 7"
                          />
                        </svg>
                        <span className="text-sm font-medium text-gunmetal">
                          Create New Database
                        </span>
                        <svg
                          className="h-4 w-4 text-sandy ml-auto"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M12 4v16m8-8H4"
                          />
                        </svg>
                      </summary>
                      <div className="border-t border-silver-light bg-gray-50 dark:bg-white/5 px-4 py-4 space-y-3">
                        <input
                          type="text"
                          value={newChromaDatabase}
                          onChange={(e) => setNewChromaDatabase(e.target.value)}
                          placeholder="my_database"
                          className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            if (!newChromaDatabase.trim()) return;
                            setCreatingChromaDatabase(true);
                            setChromaError(null);
                            setChromaSuccess(null);
                            try {
                              const base =
                                chromaLocalUrl.trim() ||
                                "http://localhost:8000";
                              const res = await fetch("/api/chroma/proxy", {
                                method: "POST",
                                headers: { "Content-Type": "application/json" },
                                body: JSON.stringify({
                                  url: `${base.replace(/\/+$/, "")}/api/v2/tenants/default_tenant/databases`,
                                  method: "POST",
                                  body: { name: newChromaDatabase.trim() },
                                }),
                              });
                              const json = await res.json();
                              if (!res.ok || !json.success) {
                                throw new Error(
                                  json.message || "Failed to create database",
                                );
                              }
                              setChromaDatabase(newChromaDatabase.trim());
                              setNewChromaDatabase("");
                              setShowCreateChromaDatabase(false);
                              setChromaSuccess(
                                `Database "${newChromaDatabase.trim()}" created.`,
                              );
                              await fetchChromaDatabases();
                            } catch (err) {
                              setChromaError(
                                err instanceof Error
                                  ? err.message
                                  : String(err),
                              );
                            } finally {
                              setCreatingChromaDatabase(false);
                            }
                          }}
                          disabled={
                            !newChromaDatabase.trim() || creatingChromaDatabase
                          }
                          className="w-full rounded-lg bg-sandy px-3 py-2.5 text-sm font-medium text-white hover:bg-sandy-light active:bg-sandy-dark disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                        >
                          {creatingChromaDatabase
                            ? "Creating…"
                            : "Create Database"}
                        </button>
                      </div>
                    </details>
                  ) : (
                    <p className="text-[10px] text-silver-dark mb-4">
                      Chroma Cloud databases are managed via the{" "}
                      <a
                        href="https://www.trychroma.com/login"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sandy hover:underline"
                      >
                        Chroma Cloud dashboard
                      </a>
                      . The API key does not have permission to create
                      databases.
                    </p>
                  )}

                  {chromaDatabases.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-silver p-4 text-center">
                      <p className="text-xs text-silver-dark">
                        No databases found
                        {chromaMode === "local" ? " — create one below." : "."}
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {chromaDatabases.map((dbName) => {
                        const isSelected = chromaDatabase === dbName;
                        return (
                          <button
                            key={dbName}
                            type="button"
                            onClick={() => {
                              setChromaDatabase(dbName);
                              // Reset collection when database changes
                              setChromaCollectionName("");
                              setChromaCollections([]);
                            }}
                            className={`
                        w-auto text-left rounded-lg border px-3 py-1.5 transition-all duration-150 cursor-pointer flex items-center gap-2
                        ${
                          isSelected
                            ? "border-sandy bg-sandy/8 ring-2 ring-sandy/30"
                            : "border-silver-light bg-card hover:border-sandy/50 hover:bg-sandy/4"
                        }
                      `}
                          >
                            <span
                              className={`
                          flex-shrink-0 h-3 w-3 rounded-full border-2 flex items-center justify-center transition-colors
                          ${isSelected ? "border-sandy" : "border-silver"}
                        `}
                            >
                              {isSelected && (
                                <span className="h-1 w-1 rounded-full bg-sandy" />
                              )}
                            </span>
                            <span
                              className={`text-[11px] font-medium font-mono ${isSelected ? "text-gunmetal" : "text-gunmetal-light"}`}
                            >
                              {dbName}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Collection Selection */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="block text-sm font-medium text-gunmetal">
                      Select Collection
                    </label>
                    <button
                      type="button"
                      onClick={() => fetchChromaCollections()}
                      disabled={isListingChromaCollections || !chromaDatabase}
                      className="text-xs text-sandy hover:text-sandy-dark cursor-pointer disabled:opacity-50 flex items-center gap-1"
                    >
                      {isListingChromaCollections ? "Refreshing..." : "Refresh"}
                    </button>
                  </div>

                  <details
                    open={showCreateChromaCollection}
                    onToggle={(e) =>
                      setShowCreateChromaCollection(
                        (e.target as HTMLDetailsElement).open,
                      )
                    }
                    className="group rounded-lg border border-silver-light overflow-hidden mb-4"
                  >
                    <summary className="cursor-pointer list-none flex items-center gap-2 bg-card px-4 py-3 hover:bg-sandy/4 transition-colors">
                      <svg
                        className="h-4 w-4 text-sandy flex-shrink-0 group-open:rotate-90 transition-transform"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 5l7 7-7 7"
                        />
                      </svg>
                      <span className="text-sm font-medium text-gunmetal">
                        Create New Collection
                      </span>
                      <svg
                        className="h-4 w-4 text-sandy ml-auto"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M12 4v16m8-8H4"
                        />
                      </svg>
                    </summary>
                    <div className="border-t border-silver-light bg-gray-50 dark:bg-white/5 px-4 py-4 space-y-3">
                      <input
                        type="text"
                        value={newChromaCollection}
                        onChange={(e) => setNewChromaCollection(e.target.value)}
                        placeholder="my_collection"
                        className="w-full rounded-lg border border-silver px-3 py-2 text-sm focus:ring-2 focus:ring-sandy/50 focus:border-sandy outline-none"
                      />
                      <p className="text-[11px] text-silver-dark">
                        Name must be 3-512 chars, lowercase alphanumeric with
                        dots, dashes, or underscores.
                      </p>
                      <button
                        type="button"
                        onClick={handleCreateChromaCollection}
                        disabled={
                          !newChromaCollection.trim() ||
                          creatingChromaCollection
                        }
                        className="w-full rounded-lg bg-sandy px-3 py-2.5 text-sm font-medium text-white hover:bg-sandy-light active:bg-sandy-dark disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                      >
                        {creatingChromaCollection
                          ? "Creating…"
                          : "Create Collection"}
                      </button>
                    </div>
                  </details>

                  {chromaCollections.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-silver p-4 text-center">
                      <p className="text-xs text-silver-dark">
                        No collections found — create one below.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {chromaCollections.map((name) => {
                        const isSelected = chromaCollectionName === name;
                        return (
                          <button
                            key={name}
                            type="button"
                            onClick={() => setChromaCollectionName(name)}
                            className={`
                        w-auto text-left rounded-lg border px-3 py-1.5 transition-all duration-150 cursor-pointer flex items-center gap-2
                        ${
                          isSelected
                            ? "border-sandy bg-sandy/8 ring-2 ring-sandy/30"
                            : "border-silver-light bg-card hover:border-sandy/50 hover:bg-sandy/4"
                        }
                      `}
                          >
                            <span
                              className={`
                          flex-shrink-0 h-3 w-3 rounded-full border-2 flex items-center justify-center transition-colors
                          ${isSelected ? "border-sandy" : "border-silver"}
                        `}
                            >
                              {isSelected && (
                                <span className="h-1 w-1 rounded-full bg-sandy" />
                              )}
                            </span>
                            <span
                              className={`text-[11px] font-medium font-mono ${isSelected ? "text-gunmetal" : "text-gunmetal-light"}`}
                            >
                              {name}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {!hasEmbeddings && (
                  <StatusMessage type="warning" label="Note:">
                    You must generate embeddings in the Embeddings step above
                    before uploading.
                  </StatusMessage>
                )}

                <button
                  onClick={handleUploadToChroma}
                  disabled={
                    !chromaCollectionName ||
                    !hasEmbeddings ||
                    isUploadingChroma ||
                    editedChunks.length === 0
                  }
                  className="w-full flex items-center justify-center gap-2 rounded-lg bg-sandy px-4 py-3 text-sm font-medium text-white hover:bg-sandy-light active:bg-sandy-dark disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors"
                >
                  {isUploadingChroma ? (
                    <>
                      <svg
                        className="h-4 w-4 animate-spin"
                        viewBox="0 0 24 24"
                        fill="none"
                      >
                        <circle
                          className="opacity-25"
                          cx="12"
                          cy="12"
                          r="10"
                          stroke="currentColor"
                          strokeWidth="4"
                        />
                        <path
                          className="opacity-75"
                          fill="currentColor"
                          d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                        />
                      </svg>
                      Uploading…
                    </>
                  ) : (
                    <>
                      <svg
                        className="h-4 w-4"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
                        />
                      </svg>
                      Upload Chunks to Chroma
                    </>
                  )}
                </button>

                {chromaError && (
                  <StatusMessage type="error" label="Error:">
                    {chromaError}
                  </StatusMessage>
                )}
                {chromaSuccess && (
                  <StatusMessage type="success" label="Success:">
                    {chromaSuccess}
                  </StatusMessage>
                )}

                <p className="text-[11px] text-silver-dark">
                  Upload uses upsert and will reuse existing chunk IDs when they
                  already exist.
                </p>
              </>
            ) : (
              <p className="text-xs text-silver-dark">
                {chromaMode === "local"
                  ? "Enter a Local Chroma URL"
                  : "Enter a Chroma API Key"}{" "}
                to see available databases and collections.
              </p>
            )}
          </div>
        )}

        {selectedDb === "mongodb" && <MongodbSection />}

        {selectedDb === "faiss" && <FaissSection />}
      </ConfigContainer>
    </div>
  );
}
