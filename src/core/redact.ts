import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface RedactionRect {
  /** Normalized 0..1 coordinates relative to page dimensions. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface FlattenedPage {
  jpegBytes: Uint8Array;
  width: number;
  height: number;
}

/**
 * Build a new PDF from flattened page images. This is used for redaction:
 * pages are rendered to images and black boxes are painted before encoding,
 * so no original text/vector content survives.
 */
export async function buildRedactedPdf(
  pages: FlattenedPage[],
  onProgress?: ProgressFn,
): Promise<Uint8Array> {
  if (pages.length === 0) throw new Error("No pages to export.");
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
