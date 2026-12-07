import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface CompressOptions {
  quality: number; // 0-1 jpeg quality
  scale: number; // render scale
}

export interface RenderedPageImage {
  bytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Rebuilds a PDF from pre-rendered JPEG page images.
 * This keeps the heavy PDF.js rendering in the caller (worker/main) while
 * pdf-lib handles assembly here.
 */
export async function buildPdfFromImages(
  pages: RenderedPageImage[],
  onProgress?: ProgressFn,
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("No pages to compress.");
  const out = await PDFDocument.create();
  const total = pages.length;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    const jpg = await out.embedJpg(p.bytes);
    const page = out.addPage([p.width, p.height]);
    page.drawImage(jpg, { x: 0, y: 0, width: p.width, height: p.height });
    onProgress?.(i + 1, total);
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return out.save();
}

export function formatSavings(original: number, compressed: number): { percent: number; saved: number } {
  const saved = Math.max(0, original - compressed);
  const percent = original > 0 ? Math.round((saved / original) * 100) : 0;
  return { percent, saved };
}
