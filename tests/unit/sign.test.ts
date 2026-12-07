import { describe, it, expect } from "vitest";
import { PDFDocument, PDFName, PDFDict } from "pdf-lib";
import { containRect, resolveTargets, stampSignature, dataUrlToBytes, DEFAULT_PLACEMENT } from "../../src/core/sign";

// 1x1 transparent PNG
const PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

async function makePdf(pages: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([600, 800]);
  return doc.save();
}

/** Number of XObject images referenced by each page's resources. */
async function imagesPerPage(bytes: Uint8Array): Promise<number[]> {
  const doc = await PDFDocument.load(bytes);
  return doc.getPages().map((p) => {
    const xobj = p.node.Resources()?.lookup(PDFName.of("XObject"));
    return xobj instanceof PDFDict ? xobj.keys().length : 0;
  });
}

describe("resolveTargets", () => {
  it("maps targets to page indexes", () => {
    expect(resolveTargets("first", 4)).toEqual([0]);
    expect(resolveTargets("last", 4)).toEqual([3]);
    expect(resolveTargets("all", 3)).toEqual([0, 1, 2]);
    expect(resolveTargets(2, 4)).toEqual([2]);
  });
  it("clamps a remembered page index that is past the end of a shorter document", () => {
    expect(resolveTargets(7, 2)).toEqual([1]);
    expect(resolveTargets("last", 0)).toEqual([]);
  });
});

describe("containRect", () => {
  it("keeps the image aspect ratio and centers it in the box", () => {
    // 4:1 image in a 200x100 box -> 200x50, vertically centered
    expect(containRect({ x: 10, y: 20, width: 200, height: 100 }, 400, 100)).toEqual({ x: 10, y: 45, width: 200, height: 50 });
    // 1:2 image in the same box -> 50x100, horizontally centered
    expect(containRect({ x: 0, y: 0, width: 200, height: 100 }, 50, 100)).toEqual({ x: 75, y: 0, width: 50, height: 100 });
  });
});

describe("stampSignature", () => {
  it("defaults to the last page only", async () => {
    const out = await stampSignature(await makePdf(3), dataUrlToBytes(PNG_DATA_URL), DEFAULT_PLACEMENT);
    expect(await imagesPerPage(out)).toEqual([0, 0, 1]);
  });

  it("can sign every page", async () => {
    const out = await stampSignature(await makePdf(3), dataUrlToBytes(PNG_DATA_URL), { ...DEFAULT_PLACEMENT, target: "all" });
    expect(await imagesPerPage(out)).toEqual([1, 1, 1]);
  });

  it("rejects a non-PDF input", async () => {
    await expect(stampSignature(new TextEncoder().encode("not a pdf"), dataUrlToBytes(PNG_DATA_URL), DEFAULT_PLACEMENT)).rejects.toThrow();
  });
});
