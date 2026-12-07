import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { organizePdf } from "../../src/core/organize";

async function makePdf(pageCount: number): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 0; i < pageCount; i++) {
    const page = doc.addPage([400, 300]);
    page.drawText(`Page ${i + 1}`, { x: 40, y: 150, size: 24, font });
  }
  return doc.save();
}

describe("organizePdf", () => {
  it("reorders and deletes pages", async () => {
    const src = await makePdf(4);
    const out = await organizePdf(src.buffer as ArrayBuffer, [
      { sourceIndex: 2, rotation: 0 },
      { sourceIndex: 0, rotation: 0 },
    ]);
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
  });

  it("applies rotation", async () => {
    const src = await makePdf(1);
    const out = await organizePdf(src.buffer as ArrayBuffer, [{ sourceIndex: 0, rotation: 90 }]);
    const doc = await PDFDocument.load(out);
    expect(doc.getPages()[0].getRotation().angle).toBe(90);
  });
});
