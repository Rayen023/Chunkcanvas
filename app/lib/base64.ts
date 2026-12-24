export function toDataUrl(file: Blob, mime?: string): Promise<string> {
  const blob = mime ? new Blob([file], { type: mime }) : file;
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(new Error("The file could not be read"));
    reader.readAsDataURL(blob);
  });
}

export async function toBase64(file: Blob): Promise<string> {
  const url = await toDataUrl(file);
  return url.slice(url.indexOf(",") + 1);
}
