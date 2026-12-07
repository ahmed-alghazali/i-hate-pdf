import { PDFDocument } from "pdf-lib";

/** Signature box in normalized page coordinates (0..1), top-left origin. */
export interface SignatureBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Which page(s) receive the signature. A number is a 0-based page index. */
export type SignatureTarget = "first" | "last" | "all" | number;

export interface SignaturePlacement {
  box: SignatureBox;
  target: SignatureTarget;
}

/** Bottom-right of the last page: where a signature usually goes. */
export const DEFAULT_PLACEMENT: SignaturePlacement = {
  box: { x: 0.6, y: 0.82, w: 0.32, h: 0.1 },
  target: "last",
};

export function resolveTargets(target: SignatureTarget, pageCount: number): number[] {
  if (pageCount <= 0) return [];
  if (target === "all") return Array.from({ length: pageCount }, (_, i) => i);
  if (target === "first") return [0];
  if (target === "last") return [pageCount - 1];
  return [Math.min(Math.max(0, Math.floor(target)), pageCount - 1)];
}

/**
 * Fit an image of the given aspect ratio inside a box (in PDF points, bottom-left origin),
 * preserving its aspect ratio and centering it, like CSS `object-fit: contain`.
 */
export function containRect(
  box: { x: number; y: number; width: number; height: number },
  imgWidth: number,
  imgHeight: number,
) {
  const scale = Math.min(box.width / imgWidth, box.height / imgHeight);
  const width = imgWidth * scale;
  const height = imgHeight * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/** Stamp a PNG or JPEG signature onto a PDF. Returns the new PDF bytes. */
export async function stampSignature(
  pdfBytes: ArrayBuffer | Uint8Array,
  image: { bytes: Uint8Array; mime: string },
  placement: SignaturePlacement,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const img = /png/i.test(image.mime) ? await doc.embedPng(image.bytes) : await doc.embedJpg(image.bytes);
  const pages = doc.getPages();
  const { box } = placement;
  for (const i of resolveTargets(placement.target, pages.length)) {
    const page = pages[i];
    const { width, height } = page.getSize();
    const area = {
      x: box.x * width,
      y: height - box.y * height - box.h * height, // PDF origin is bottom-left
      width: box.w * width,
      height: box.h * height,
    };
    page.drawImage(img, containRect(area, img.width, img.height));
  }
  doc.setProducer("I Hate PDF");
  return doc.save();
}

export function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const [meta, b64 = ""] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(meta)?.[1] || "image/png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}
