import { PDFDocument } from "pdf-lib";

export interface PdfToImagesOptions {
  format: "image/png" | "image/jpeg";
  scale: number; // 1,2,3
  quality: number; // for jpeg
}

export async function getPdfPageCount(bytes: ArrayBuffer): Promise<number> {
  const doc = await PDFDocument.load(bytes, { ignoreEncryption: false });
  return doc.getPageCount();
}
