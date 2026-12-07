import { getDocument, PDFWorker } from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
// Built as a classic (IIFE) worker and inlined as a blob: module workers loaded
// from blob: URLs are rejected when the app is opened via file://.
import PdfWorkerCtor from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";

let sharedWorker: PDFWorker | null = null;

/**
 * One long-lived pdf.js worker for the whole app. It is passed explicitly to
 * `getDocument`, so destroying a document does NOT tear down the worker that
 * other concurrent renders (thumbnails, previews) are still using.
 */
export function getPdfWorker(): PDFWorker {
  if (!sharedWorker || sharedWorker.destroyed) {
    // pdfjs typings declare `port` as null, but a Worker is the documented value.
    const port = new PdfWorkerCtor() as unknown as null;
    sharedWorker = new PDFWorker({ port });
  }
  return sharedWorker;
}

export async function loadPdfDocument(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  const task = getDocument({ data: data.slice(0), useWorkerFetch: false, worker: getPdfWorker() });
  return task.promise;
}
