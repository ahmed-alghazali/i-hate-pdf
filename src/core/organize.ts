import { PDFDocument, degrees } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface PageEdit {
  sourceIndex: number; // index in source pages (0-based)
  rotation: number; // absolute degrees
}

export async function organizePdf(
  bytes: ArrayBuffer,
  edits: PageEdit[],
  onProgress?: ProgressFn,
): Promise<Uint8Array> {
  const src = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const out = await PDFDocument.create();
  const total = edits.length;
  for (let i = 0; i < edits.length; i++) {
    const edit = edits[i];
    const [page] = await out.copyPages(src, [edit.sourceIndex]);
    const current = page.getRotation().angle;
    page.setRotation(degrees(current + edit.rotation));
    out.addPage(page);
    onProgress?.(i + 1, total);
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return out.save();
}
