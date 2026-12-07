import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface MergeInput {
  name: string;
  bytes: ArrayBuffer;
}

export async function mergePdfs(
  inputs: MergeInput[],
  onProgress?: ProgressFn,
): Promise<Uint8Array> {
  if (inputs.length === 0) throw new Error("No PDF files to merge.");
  const out = await PDFDocument.create();
  let done = 0;
  const total = inputs.length;
  for (const input of inputs) {
    const src = await PDFDocument.load(input.bytes, { ignoreEncryption: false });
    const indices = src.getPageIndices();
    const copied = await out.copyPages(src, indices);
    for (const page of copied) out.addPage(page);
    done += 1;
    onProgress?.(done, total, input.name);
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return out.save();
}

export async function countPdfPages(bytes: ArrayBuffer): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return doc.getPageCount();
}
