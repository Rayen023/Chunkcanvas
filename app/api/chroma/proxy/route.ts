import { NextRequest, NextResponse } from "next/server";
import { isPrivateHostname, servesLocalUser } from "@/app/lib/hosts";

const CLOUD_URL = "https://api.trychroma.com";
const DOCKER_URL = "http://chroma:8000";
const LOCAL_NAMES = ["chroma", "host.docker.internal"];

class Refused extends Error {}

/** Extra self-hosted Chroma hosts, as a comma-separated list. */
const extraHosts = () =>
  (process.env.CHROMA_ALLOWED_HOSTS ?? "")
    .split(",")
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean);

function checkedPath(path: unknown): string {
  const url = typeof path === "string" ? new URL(path, CLOUD_URL) : null;
  // Reading it back from the parsed URL resolves "..", so the check cannot be dodged.
  if (!url || url.origin !== CLOUD_URL || !url.pathname.startsWith("/api/v2/")) {
    throw new Refused("Only Chroma API paths are allowed.");
  }
  return url.pathname + url.search;
}

async function localUrl(request: NextRequest, server: unknown): Promise<string> {
  const url = typeof server === "string" && URL.canParse(server) ? new URL(server) : null;
  if (!url || !/^https?:$/.test(url.protocol)) {
    throw new Refused("The Chroma address in Settings is not a valid URL.");
  }
  if (!extraHosts().includes(url.hostname)) {
    if (!servesLocalUser(request)) {
      throw new Refused("Local Chroma works only when ChunkCanvas runs on your computer.");
    }
    if (!isPrivateHostname(url.hostname) && !LOCAL_NAMES.includes(url.hostname)) {
      throw new Refused(
        `${url.hostname} is not allowed. Add it to CHROMA_ALLOWED_HOSTS to use it.`,
      );
    }
  }

  // Inside Docker, "localhost" is this container. The bundled Chroma is on port 8030.
  if (url.hostname === "localhost" || url.hostname === "127.0.0.1") {
    const found = await fetch(`${DOCKER_URL}/api/v2/heartbeat`, {
      signal: AbortSignal.timeout(1000),
    }).catch(() => null);
    if (found?.ok && url.port === "8030") return DOCKER_URL;
    if (found?.ok) url.hostname = "host.docker.internal";
  }
  return url.origin;
}

/** Forwards requests to Chroma, which does not accept them from a browser. */
export async function POST(request: NextRequest) {
  try {
    const { mode, server, apiKey, path, body } = await request.json();
    const target = checkedPath(path);
    const base = mode === "cloud" ? CLOUD_URL : await localUrl(request, server);

    const res = await fetch(base + target, {
      method: body ? "POST" : "GET",
      headers: {
        "Content-Type": "application/json",
        ...(mode === "cloud" && apiKey ? { "x-chroma-token": String(apiKey) } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });

    const data = await res.json().catch(() => null);
    if (!res.ok) {
      const message = data?.message ?? data?.error ?? `Chroma error ${res.status}`;
      return NextResponse.json({ message }, { status: res.status });
    }
    return NextResponse.json({ data });
  } catch (err) {
    if (err instanceof Refused) {
      return NextResponse.json({ message: err.message }, { status: 403 });
    }
    return NextResponse.json({ message: "Could not reach Chroma." }, { status: 502 });
  }
}
