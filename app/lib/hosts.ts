const PRIVATE_HOSTS = [
  /^localhost$/i,
  /\.localhost$/i,
  /^127(\.\d{1,3}){3}$/,
  /^10(\.\d{1,3}){3}$/,
  /^172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}$/,
  /^192\.168(\.\d{1,3}){2}$/,
  /^\[?::1\]?$/,
  /^0\.0\.0\.0$/,
];

export function isPrivateHostname(hostname: string): boolean {
  return PRIVATE_HOSTS.some((pattern) => pattern.test(hostname));
}

/** True when the app is served from this computer or a private network. */
export function isLocalHost(hostname: string): boolean {
  const mode = process.env.NEXT_PUBLIC_DEPLOYMENT_MODE?.toLowerCase().trim();
  if (mode === "local") return true;
  if (mode === "cloud") return false;
  return isPrivateHostname(hostname);
}

/** A public deployment must not let visitors reach servers on its own network. */
export function servesLocalUser(request: Request): boolean {
  const host = request.headers.get("host") ?? "";
  const forwardedHost = request.headers.get("x-forwarded-host") ?? host;
  return [host, forwardedHost].every((name) => isLocalHost(name.replace(/:\d+$/, "")));
}

/** Says why a MongoDB address may not be used, or null when it may. */
export function mongodbProblem(request: Request, uri: unknown): string | null {
  if (typeof uri !== "string" || !uri) return "Missing connection string";
  if (servesLocalUser(request)) return null;

  const url = URL.canParse(uri) ? new URL(uri) : null;
  const isAtlas = url?.protocol === "mongodb+srv:" && url.hostname.endsWith(".mongodb.net");
  if (!isAtlas) return "Use a MongoDB Atlas address, which starts with mongodb+srv://.";
  const usesServer = [...url.searchParams.keys()].some((name) =>
    /file|authmechanism|proxy/i.test(name),
  );
  return usesServer ? "This connection string has options that are not allowed here." : null;
}
