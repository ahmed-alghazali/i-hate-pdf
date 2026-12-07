import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export type PageSizeMode = "a4" | "letter" | "fit";
export interface ImagesToPdfOptions {
  pageSize: PageSizeMode;
  marginMm: number;
}

const PAGE_SIZES: Record<Exclude<PageSizeMode, "fit">, [number, number]> = {
  a4: [595.28, 841.89],
  letter: [612, 792],
};
const MM_TO_PT = 72 / 25.4;

export interface ImageInput {
  name: string;
  bytes: ArrayBuffer;
  mime: string;
}

function detectMime(name: string, mime: string): "image/jpeg" | "image/png" {
  const m = (mime || "").toLowerCase();
  if (m.includes("png")) return "image/png";
  if (m.includes("jpeg") || m.includes("jpg")) return "image/jpeg";
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

export async function imagesToPdf(
  images: ImageInput[],
  options: ImagesToPdfOptions,
  onProgress?: ProgressFn,
): Promise<Uint8Array> {
  if (images.length === 0) throw new Error("No images to convert.");
  const out = await PDFDocument.create();
  const total = images.length;
  for (let i = 0; i < images.length; i++) {
    const img = images[i];
    const kind = detectMime(img.name, img.mime);
    const embedded = kind === "image/png" ? await out.embedPng(img.bytes) : await out.embedJpg(img.bytes);
    const margin = Math.max(0, options.marginMm) * MM_TO_PT;

    let pageW: number;
    let pageH: number;
    let drawW: number;
    let drawH: number;

    if (options.pageSize === "fit") {
      pageW = embedded.width + margin * 2;
      pageH = embedded.height + margin * 2;
      drawW = embedded.width;
      drawH = embedded.height;
    } else {
      [pageW, pageH] = PAGE_SIZES[options.pageSize];
      const availW = Math.max(1, pageW - margin * 2);
      const availH = Math.max(1, pageH - margin * 2);
      const scale = Math.min(availW / embedded.width, availH / embedded.height);
      drawW = embedded.width * scale;
      drawH = embedded.height * scale;
    }

    const page = out.addPage([pageW, pageH]);
    const x = (pageW - drawW) / 2;
    const y = (pageH - drawH) / 2;
    page.drawImage(embedded, { x, y, width: drawW, height: drawH });
    onProgress?.(i + 1, total, img.name);
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return out.save();
}
