import { describe, it, expect } from "vitest";
import { unzipSync, strFromU8 } from "fflate";
import { buildDocx, groupLines, groupParagraphs, type TextPiece } from "../../src/core/pdf-to-word";

const W = 612;

function piece(str: string, x: number, y: number, fontSize = 11, extra: Partial<TextPiece> = {}): TextPiece {
  return { str, x, y, width: str.length * fontSize * 0.5, fontSize, ...extra };
}

function text(runs: { text: string }[]) {
  return runs.map((r) => r.text).join("");
}

describe("groupLines", () => {
  it("joins pieces on one baseline in left-to-right order, adding visible spaces", () => {
    const lines = groupLines([piece("world", 100, 700), piece("Hello", 50, 700.4)]);
    expect(lines).toHaveLength(1);
    expect(text(lines[0].runs)).toBe("Hello world");
    expect(lines[0].rtl).toBe(false);
  });

  it("reads Arabic lines right to left but keeps embedded English in order", () => {
    // Visual layout (x grows to the right): the English phrase sits left of the Arabic word
    // and itself reads left to right: [I Hate PDF] [مرحبا]
    const lines = groupLines([
      piece("مرحبا", 322, 700),
      piece("PDF", 300, 700),
      piece("Hate", 265, 700),
      piece("I", 250, 700),
    ]);
    expect(lines[0].rtl).toBe(true);
    expect(text(lines[0].runs)).toBe("مرحبا I Hate PDF");
  });
});

describe("groupLines: wide gaps", () => {
  it("keeps a left title and a right-aligned page label on one baseline as separate blocks", () => {
    // pdf.js fills the gap with a wide synthetic space item; it must not glue the two together
    const filler = { ...piece(" ", 232, 740, 14), width: 260 };
    const lines = groupLines([piece("Quarterly report", 50, 740, 14), filler, piece("Page 1 of 6", 500, 740, 8)]);
    expect(lines.map((l) => text(l.runs))).toEqual(["Quarterly report", "Page 1 of 6"]);
    const paras = groupParagraphs(lines, W, 11);
    expect(paras).toHaveLength(2);
  });
});

describe("groupParagraphs", () => {
  it("splits paragraphs on large gaps and detects headings by size", () => {
    const items = [
      piece("Quarterly report", 50, 740, 22),
      piece("First line of the body text that is long enough", 50, 700),
      piece("continues on the second line.", 50, 686),
      piece("A new paragraph after a gap.", 50, 650),
    ];
    const paras = groupParagraphs(groupLines(items), W, 11);
    expect(paras.map((p) => text(p.runs))).toEqual([
      "Quarterly report",
      "First line of the body text that is long enough continues on the second line.",
      "A new paragraph after a gap.",
    ]);
    expect(paras[0].heading).toBe(1);
    expect(paras[1].heading).toBeUndefined();
  });

  it("keeps bold runs separate from regular text", () => {
    const paras = groupParagraphs(groupLines([piece("Total:", 50, 700, 11, { bold: true }), piece("$120", 90, 700)]), W, 11);
    expect(paras[0].runs.map((r) => [r.text, r.bold])).toEqual([["Total:", true], [" $120", false]]);
  });
});

describe("buildDocx", () => {
  it("produces a .docx whose document.xml contains the text, with RTL marks for Arabic", async () => {
    const { bytes, stats } = await buildDocx([
      { width: W, height: 792, items: [piece("Service agreement", 50, 700, 20), piece("Contact: alex@example.com", 50, 660)] },
      { width: W, height: 792, items: [piece("عقد خدمة", 400, 700)] },
    ]);
    expect(stats).toMatchObject({ pages: 2, textPages: 2, imagePages: 0 });
    const files = unzipSync(bytes);
    const xml = strFromU8(files["word/document.xml"]);
    expect(xml).toContain("Service agreement");
    expect(xml).toContain("alex@example.com");
    expect(xml).toContain("عقد خدمة");
    expect(xml).toContain("<w:bidi/>");
    expect(xml).toContain("<w:rtl/>");
  });

  it("embeds textless (scanned) pages as images", async () => {
    // smallest valid JPEG is awkward to hand-craft; docx only stores the bytes, so any bytes do
    const fakeJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xd9]);
    const { bytes, stats } = await buildDocx([{ width: W, height: 792, items: [], image: { bytes: fakeJpeg, width: 1224, height: 1584 } }]);
    expect(stats.imagePages).toBe(1);
    expect(Object.keys(unzipSync(bytes)).some((n) => n.startsWith("word/media/"))).toBe(true);
  });
});
