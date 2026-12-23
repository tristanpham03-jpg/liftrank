import "server-only";
import sharp from "sharp";
import { markSvg } from "./mark";

/**
 * The photo with the viewer's username faintly repeated across it. It can't stop anyone copying a photo; it makes the
 * copy say who took it. Throws rather than ever returning an unmarked picture.
 */
export async function watermark(file: Blob, username: string, type: "image/webp" | "image/jpeg"): Promise<Uint8Array<ArrayBuffer>> {
  const image = sharp(Buffer.from(await file.arrayBuffer()));
  const { width, height } = await image.metadata();
  if (!width || !height) throw new Error("unreadable photo");
  const marked = image.composite([{ input: Buffer.from(markSvg(username, width, height)) }]);
  const out = await (type === "image/webp" ? marked.webp({ quality: 80, effort: 2 }) : marked.jpeg({ quality: 82 })).toBuffer();
  return new Uint8Array(out);
}
