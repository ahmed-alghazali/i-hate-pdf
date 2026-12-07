import { getDocument, GlobalWorkerOptions } from "pdfjs-dist";
import type { PDFDocumentProxy } from "pdfjs-dist";
import PdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?worker&inline";

let workerReady = false;

export function ensurePdfWorker() {
  if (workerReady) return;
  const worker = new PdfWorker();
  // pdfjs v4+ accepts a Worker instance via workerPort
  (GlobalWorkerOptions as unknown as { workerPort: Worker | null }).workerPort = worker as unknown as Worker;
  workerReady = true;
}

export async function loadPdfDocument(data: ArrayBuffer): Promise<PDFDocumentProxy> {
  ensurePdfWorker();
  const task = getDocument({ data: data.slice(0), useWorkerFetch: false });
  return task.promise;
}
