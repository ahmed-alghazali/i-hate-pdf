import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface RasterPage {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

/** Build a PDF from rasterized JPEG pages (used by compress and redact flattening). */
export async function buildPdfFromJpegs(pages: RasterPage[], onProgress?: ProgressFn): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("No pages to build.");
  const out = await PDFDocument.create();
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const img = await out.embedJpg(p.jpegBytes);
    const page = out.addPage([p.width, p.height]);
    page.drawImage(img, { x: 0, y: 0, width: p.width, height: p.height });
    onProgress?.(i + 1, pages.length);
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return out.save();
}
