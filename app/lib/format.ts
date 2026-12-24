export function formatPrice(perToken: number | null | undefined): string {
  if (perToken === null || perToken === undefined || Number.isNaN(perToken)) return "";
  if (perToken < 0) return "Price varies";
  if (perToken === 0) return "Free";
  const perMillion = perToken * 1_000_000;
  return `$${perMillion < 0.01 ? perMillion.toPrecision(1) : perMillion.toFixed(2)}/M tokens`;
}

export function formatTokens(count: number): string {
  if (count >= 1_000_000) return `${Number((count / 1_000_000).toFixed(1))}M`;
  if (count >= 1000) return `${Math.round(count / 1000)}K`;
  return String(count);
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function plural(count: number, noun: string): string {
  return `${count.toLocaleString("en-US")} ${noun}${count === 1 ? "" : "s"}`;
}
