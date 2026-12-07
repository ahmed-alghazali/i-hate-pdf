import type { PDFPageProxy } from "pdfjs-dist";
import { loadPdfDocument } from "./pdfjs";
import type { PageLayout, TextPiece } from "../core/pdf-to-word";

interface RawTextItem {
  str: string;
  transform: number[];
  width: number;
  fontName: string;
}

/** Real font names (e.g. "ABCDEF+Arial-BoldMT") are only known after the page's fonts load. */
async function fontNames(page: PDFPageProxy, ids: Set<string>): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  try {
    await page.getOperatorList();
    const objs = page.commonObjs as unknown as { has(id: string): boolean; get(id: string): { name?: string } | undefined };
    for (const id of ids) {
      if (objs.has(id)) names.set(id, objs.get(id)?.name ?? "");
    }
  } catch {
    /* style detection is best-effort */
  }
  return names;
}

async function renderJpeg(page: PDFPageProxy, scale: number) {
  const vp = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.floor(vp.width));
  canvas.height = Math.max(1, Math.floor(vp.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Render failed"))), "image/jpeg", 0.88));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
}

/** Extract positioned text (and a raster for textless/scanned pages) from every page. */
export async function extractLayouts(
  data: ArrayBuffer,
  onProgress?: (done: number, total: number) => void,
): Promise<PageLayout[]> {
  const doc = await loadPdfDocument(data);
  try {
    const pages: PageLayout[] = [];
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const [x0, y0, x1, y1] = page.view;
      const content = await page.getTextContent();
      const raw = content.items.filter((it): it is RawTextItem & typeof it => "str" in it) as unknown as RawTextItem[];
      const names = await fontNames(page, new Set(raw.map((r) => r.fontName)));
      const items: TextPiece[] = raw.map((r) => {
        const [, , c, d, e, f] = r.transform;
        const name = names.get(r.fontName) ?? "";
        return {
          str: r.str,
          x: e - x0,
          y: f - y0,
          width: r.width,
          fontSize: Math.hypot(c, d),
          bold: /bold|black|heavy|semibold|demi/i.test(name),
          italic: /italic|oblique/i.test(name),
        };
      });
      const layout: PageLayout = { width: x1 - x0, height: y1 - y0, items };
      if (!items.some((it) => it.str.trim().length > 0)) layout.image = await renderJpeg(page, 2);
      pages.push(layout);
      page.cleanup();
      onProgress?.(i, doc.numPages);
      await new Promise((r) => setTimeout(r, 0));
    }
    return pages;
  } finally {
    await doc.destroy();
  }
}
