/** Yields each line of a streamed response as it arrives. */
export async function* readLines(res: Response): AsyncGenerator<string> {
  const reader = res.body?.getReader();
  if (!reader) throw new Error("The server sent an empty response");

  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      yield* lines;
      if (done) break;
    }
    if (buffer) yield buffer;
  } finally {
    reader.cancel().catch(() => {});
  }
}
