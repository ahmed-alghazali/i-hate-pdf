import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { mergePdfs, countPdfPages } from "../../src/core/merge";

async function makePdf(pageCount: number, label: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 300]);
    page.drawText(`${label} page ${i + 1}`, { x: 40, y: 150, size: 24, font });
  }
  return doc.save();
}

describe("merge", () => {
  it("merges PDFs and preserves total page count", async () => {
    const a = await makePdf(2, "A");
    const b = await makePdf(3, "B");
    const merged = await mergePdfs([
      { name: "a.pdf", bytes: a.buffer as ArrayBuffer },
      { name: "b.pdf", bytes: b.buffer as ArrayBuffer },
    ]);
    const out = await PDFDocument.load(merged);
    expect(out.getPageCount()).toBe(5);
  });

  it("counts pages", async () => {
    const a = await makePdf(4, "X");
    await expect(countPdfPages(a.buffer as ArrayBuffer)).resolves.toBe(4);
  });
});
