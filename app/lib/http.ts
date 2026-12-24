const RETRIES = 3;
const RETRY_DELAY_MS = 2000;
const TIMEOUT_MS = 10 * 60_000;

export function abortError(): DOMException {
  return new DOMException("Aborted", "AbortError");
}

export function isAbort(err: unknown): boolean {
  return err instanceof Error && err.name === "AbortError";
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(abortError());
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

/** Finds the human-readable message in a provider's error response. */
export async function errorFrom(res: Response, label: string): Promise<Error> {
  const body = await res.text().catch(() => "");
  let detail = body.slice(0, 300);
  try {
    const json = JSON.parse(body);
    const found = json.error?.message ?? json.message ?? json.detail ?? json.error;
    if (typeof found === "string") detail = found;
  } catch {
    // The body was not JSON, so show it as it is.
  }
  if (res.status === 401 || res.status === 403) {
    return new Error(`${label} rejected the API key. ${detail}`.trim());
  }
  return new Error(`${label} error ${res.status}: ${detail || res.statusText}`);
}

/** POSTs JSON. Retries when the service is busy, failing, or unreachable. */
export async function postJson<T>(
  url: string,
  body: unknown,
  opts: { label: string; headers?: HeadersInit; signal?: AbortSignal },
): Promise<T> {
  let lastError: Error = new Error(`${opts.label} did not respond`);

  for (let attempt = 0; attempt < RETRIES; attempt++) {
    if (attempt > 0) await sleep(RETRY_DELAY_MS * 2 ** (attempt - 1), opts.signal);

    let res: Response;
    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...opts.headers },
        body: JSON.stringify(body),
        signal: opts.signal ? AbortSignal.any([opts.signal, timeout]) : timeout,
      });
    } catch (err) {
      if (opts.signal?.aborted) throw abortError();
      // The service may still be working, and sending it again could bill it twice.
      if (timeout.aborted) throw new Error(`${opts.label} took longer than 10 minutes.`);
      lastError = new Error(`Could not reach ${opts.label}: ${messageOf(err)}`);
      continue;
    }

    if (res.ok) return (await res.json()) as T;
    lastError = await errorFrom(res, opts.label);
    if (res.status !== 429 && res.status < 500) throw lastError;
  }

  throw lastError;
}

/** Runs `worker` over `items`, at most `limit` at a time. */
export async function runPool<T>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<void>,
): Promise<void> {
  const queue = [...items];
  await Promise.all(
    Array.from({ length: Math.min(limit, queue.length) }, async () => {
      for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
        await worker(item);
      }
    }),
  );
}
