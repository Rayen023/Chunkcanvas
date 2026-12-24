import { extensionOf, stemOf } from "./files";

const QUALITY = 0.92;

/** Uses the browser's own reader, which only Safari has for HEIC. */
async function convertInBrowser(file: File): Promise<Blob | null> {
  try {
    const image = await createImageBitmap(file);
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext("2d")?.drawImage(image, 0, 0);
    image.close();
    return await canvas.convertToBlob({ type: "image/jpeg", quality: QUALITY });
  } catch {
    return null;
  }
}

/** Turns an iPhone photo into a JPEG, because most models do not accept HEIC. */
export async function withoutHeic(file: File): Promise<File> {
  if (!["heic", "heif"].includes(extensionOf(file.name))) return file;
  let jpeg = await convertInBrowser(file);
  if (!jpeg) {
    const { heicTo } = await import("heic-to");
    try {
      jpeg = await heicTo({ blob: file, type: "image/jpeg", quality: QUALITY });
    } catch {
      throw new Error("This photo cannot be opened. Save it as JPEG and add it again.");
    }
  }
  return new File([jpeg], `${stemOf(file.name)}.jpg`, { type: "image/jpeg" });
}
