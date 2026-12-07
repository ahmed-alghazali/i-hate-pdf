import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { parsePageRanges, rangesEveryN, rangesEachPage, splitPdf } from "../../src/core/split";

async function makePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 300]);
    page.drawText(`Page ${i + 1}`, { x: 40, y: 150, size: 24, font });
  }
  return doc.save();
}

describe("parsePageRanges", () => {
  it("parses ranges, single pages, and mixed input", () => {
    expect(parsePageRanges("1-3, 5, 8-10", 10)).toEqual([
      { start: 1, end: 3, label: "1-3" },
      { start: 5, end: 5, label: "5" },
      { start: 8, end: 10, label: "8-10" },
    ]);
  });

  it("rejects invalid input", () => {
    expect(() => parsePageRanges("", 5)).toThrow();
    expect(() => parsePageRanges("a-b", 5)).toThrow();
    expect(() => parsePageRanges("0-2", 5)).toThrow();
    expect(() => parsePageRanges("1-6", 5)).toThrow();
    expect(() => parsePageRanges("3-1", 5)).toThrow();
  });
});

describe("split helpers", () => {
  it("builds every-N ranges", () => {
    expect(rangesEveryN(5, 2)).toEqual([
      { start: 1, end: 2, label: "1-2" },
      { start: 3, end: 4, label: "3-4" },
      { start: 5, end: 5, label: "5" },
    ]);
  });

  it("builds each-page ranges", () => {
    expect(rangesEachPage(3).map((r) => r.label)).toEqual(["1", "2", "3"]);
  });
});

describe("splitPdf", () => {
  it("splits into multiple outputs with correct page counts", async () => {
    const src = await makePdf(5);
    const outputs = await splitPdf(src.buffer as ArrayBuffer, parsePageRanges("1-2,3,4-5", 5), "doc");
    expect(outputs).toHaveLength(3);
    expect(outputs[0].name).toBe("doc-1-2.pdf");
    const p0 = await PDFDocument.load(outputs[0].bytes);
    const p1 = await PDFDocument.load(outputs[1].bytes);
    const p2 = await PDFDocument.load(outputs[2].bytes);
    expect(p0.getPageCount()).toBe(2);
    expect(p1.getPageCount()).toBe(1);
    expect(p2.getPageCount()).toBe(2);
  });
});
