import { loadPdfDocument } from "./pdfjs";

export interface RenderedPage {
  pageNumber: number; // 1-based
  width: number;
  height: number;
  dataUrl: string;
}

export async function renderPageToDataUrl(
  data: ArrayBuffer,
  pageNumber: number,
  scale = 1.5,
): Promise<RenderedPage> {
  const doc = await loadPdfDocument(data);
  try {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not get canvas context.");
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const dataUrl = canvas.toDataURL("image/png");
    page.cleanup();
    return { pageNumber, width: canvas.width, height: canvas.height, dataUrl };
  } finally {
    await doc.destroy();
  }
}

export async function renderAllPages(
  data: ArrayBuffer,
  scale = 0.5,
  onProgress?: (current: number, total: number) => void,
): Promise<RenderedPage[]> {
  const doc = await loadPdfDocument(data);
  try {
    const total = doc.numPages;
    const pages: RenderedPage[] = [];
    for (let i = 1; i <= total; i++) {
      const page = await doc.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Could not get canvas context.");
      await page.render({ canvasContext: ctx, viewport, canvas }).promise;
      pages.push({
        pageNumber: i,
        width: canvas.width,
        height: canvas.height,
        dataUrl: canvas.toDataURL("image/jpeg", 0.82),
      });
      page.cleanup();
      onProgress?.(i, total);
      // yield to UI
      await new Promise((r) => setTimeout(r, 0));
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}

export async function renderPageToBlob(
  data: ArrayBuffer,
  pageNumber: number,
  options: { scale: number; format: "image/png" | "image/jpeg"; quality?: number },
): Promise<Blob> {
  const doc = await loadPdfDocument(data);
  try {
    const page = await doc.getPage(pageNumber);
    const viewport = page.getViewport({ scale: options.scale });
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(viewport.width));
    canvas.height = Math.max(1, Math.ceil(viewport.height));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not get canvas context.");
    // white background for jpeg
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error("Failed to render page."))),
        options.format,
        options.quality ?? 0.92,
      );
    });
    page.cleanup();
    return blob;
  } finally {
    await doc.destroy();
  }
}
