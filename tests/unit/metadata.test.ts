import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { readMetadata, cleanMetadata } from "../../src/core/metadata";

async function makePdf(): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([400, 300]);
  page.drawText("Hello", { x: 40, y: 150, size: 24, font });
  doc.setTitle("Secret Title");
  doc.setAuthor("Alice");
  doc.setSubject("Confidential");
  doc.setKeywords(["secret", "plan"]);
  doc.setCreator("Word");
  doc.setProducer("Printer");
  return doc.save();
}

describe("metadata", () => {
  it("reads metadata", async () => {
    const bytes = await makePdf();
    const meta = await readMetadata(bytes.buffer as ArrayBuffer);
    expect(meta.title).toBe("Secret Title");
    expect(meta.author).toBe("Alice");
    expect(meta.creator).toBe("Word");
  });

  it("clears metadata", async () => {
    const bytes = await makePdf();
    const cleaned = await cleanMetadata(bytes.buffer as ArrayBuffer);
    const meta = await readMetadata(cleaned.buffer as ArrayBuffer);
    expect(meta.title).toBe("");
    expect(meta.author).toBe("");
    expect(meta.subject).toBe("");
    expect(meta.keywords).toBe("");
    expect(meta.creator).toBe("I Hate PDF");
    expect(meta.producer).toBe("I Hate PDF");
  });
});
