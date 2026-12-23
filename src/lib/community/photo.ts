/** Preparing photos for posts, in the browser. */

export const PHOTO_PX = 1600;
const MAX_BYTES = 2 * 1024 * 1024; // the bucket's limit

export type PreparedPhoto = { blob: Blob; ext: "webp" | "jpg"; width: number; height: number };

/** Fits a picture inside PHOTO_PX, keeping its shape and never enlarging it. */
export function fitWithin(width: number, height: number, max = PHOTO_PX): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** How tall a photo's frame is in a feed: its own shape, held between a 4:5 portrait and a 1.91:1 landscape. */
export function frameRatio(width: number, height: number): number {
  return Math.min(1.91, Math.max(0.8, width / height));
}

/** Upright, at most `max` px, re-encoded. Drawing to a canvas drops the location and camera details. */
export async function preparePhoto(file: Blob, max = PHOTO_PX): Promise<PreparedPhoto> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  // Transparent PNGs would turn black as JPEG.
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  const encode = (type: string, quality: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
  // Safari can't encode WebP and silently returns PNG, hence the type check.
  for (const [type, ext] of [["image/webp", "webp"], ["image/jpeg", "jpg"]] as const) {
    for (const quality of [0.82, 0.6]) {
      const blob = await encode(type, quality);
      if (blob?.type === type && blob.size <= MAX_BYTES) return { blob, ext, width, height };
    }
  }
  throw new Error("encode failed");
}
