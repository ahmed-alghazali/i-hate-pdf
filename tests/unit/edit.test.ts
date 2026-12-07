import { describe, it, expect } from "vitest";
import { PDFDocument, StandardFonts, degrees } from "pdf-lib";
import { unzlibSync } from "fflate";
import { applyEdits, displayFrame, flattenPages, hexToRgb, isWinAnsi, type TextStyle } from "../../src/core/edit";

const STYLE: TextStyle = { size: 12, font: "sans", bold: false, italic: false, color: "#000000" };

// 1x1 white PNG and a minimal JPEG are enough to exercise embedding
const PNG = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0));

async function makePdf(rotate = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const page = doc.addPage([600, 800]);
  page.drawText("Original line", { x: 50, y: 700, size: 12, font });
  if (rotate) page.setRotation(degrees(rotate));
  return doc.save();
}

/** Decoded (inflated) content streams of page 1. */
async function contentOf(bytes: Uint8Array) {
  const doc = await PDFDocument.load(bytes);
  const page = doc.getPage(0);
  const contents = page.node.Contents();
  const streams: string[] = [];
  const pushStream = (s: unknown) => {
    const stream = s as { getContents?: () => Uint8Array; dict?: { toString(): string } };
    const raw = stream.getContents?.();
    if (!raw) return;
    const inflated = /FlateDecode/.test(stream.dict?.toString() ?? "") ? unzlibSync(raw) : raw;
    streams.push(new TextDecoder("latin1").decode(inflated));
  };
  if (contents && "asArray" in contents) for (const ref of (contents as unknown as { asArray(): unknown[] }).asArray()) pushStream(doc.context.lookup(ref as never));
  else pushStream(contents);
  return streams.join("\n");
}

describe("isWinAnsi", () => {
  it("accepts Latin text and typographic punctuation", () => {
    expect(isWinAnsi("Invoice #42 - café, total €120 “paid”")).toBe(true);
    expect(isWinAnsi("line one\nline two")).toBe(true);
  });
  it("rejects Arabic and other scripts", () => {
    expect(isWinAnsi("مرحبا")).toBe(false);
    expect(isWinAnsi("日本")).toBe(false);
  });
});

describe("hexToRgb", () => {
  it("parses #rrggbb", () => {
    const c = hexToRgb("#ff8000") as unknown as { red: number; green: number; blue: number };
    expect(c.red).toBe(1);
    expect(c.green).toBeCloseTo(128 / 255);
    expect(c.blue).toBe(0);
  });
});

describe("displayFrame", () => {
  it("maps top-left display points to PDF space for each rotation", async () => {
    for (const [rot, size, corner] of [
      [0, [600, 800], { x: 0, y: 800 }],
      [90, [800, 600], { x: 0, y: 0 }],
      [180, [600, 800], { x: 600, y: 0 }],
      [270, [800, 600], { x: 600, y: 800 }],
    ] as const) {
      const doc = await PDFDocument.load(await makePdf(rot));
      const f = displayFrame(doc.getPage(0));
      expect([f.width, f.height]).toEqual(size);
      expect(f.toPdf(0, 0)).toEqual(corner);
    }
  });
});

describe("applyEdits", () => {
  it("covers the original line and writes the replacement text", async () => {
    const out = await applyEdits(await makePdf(), [
      {
        kind: "text", page: 0, x: 50 / 600, y: (100 - 9.6) / 800, w: 100 / 600, align: "left",
        text: "Edited line", style: STYLE, cover: { x: 0.08, y: 0.11, w: 0.2, h: 0.02 },
      },
      { kind: "whiteout", page: 0, box: { x: 0.5, y: 0.5, w: 0.1, h: 0.1 } },
    ]);
    const content = await contentOf(out);
    // white rectangles were painted (cover + whiteout) and new text drawn with Helvetica
    expect((content.match(/1 1 1 rg/g) ?? []).length).toBeGreaterThanOrEqual(2);
    expect(content).toContain("Tj");
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(1);
  });

  it("places the first baseline ASCENT below the box top", async () => {
    const out = await applyEdits(await makePdf(), [
      { kind: "text", page: 0, x: 0.1, y: 0.25, w: 0, align: "left", text: "Hi", style: { ...STYLE, size: 10 } },
    ]);
    const content = await contentOf(out);
    // top = 200pt from the top of an 800pt page -> baseline at 800 - 200 - 8 = 592; x = 60
    expect(content).toMatch(/1 0 0 1 60 592 Tm|60 592 Td|\b60 592\b/);
  });

  it("rejects unencodable text without a pre-rendered image", async () => {
    await expect(applyEdits(await makePdf(), [{ kind: "text", page: 0, x: 0.1, y: 0.1, w: 0, align: "left", text: "مرحبا", style: STYLE }])).rejects.toThrow(/pre-rendered/);
  });

  it("draws pre-rendered text images, anchored right for right-to-left lines", async () => {
    const out = await applyEdits(await makePdf(), [
      { kind: "text", page: 0, x: 0.5, y: 0.1, w: 0.4, align: "right", text: "مرحبا", style: STYLE, image: { bytes: PNG, width: 60, height: 14 } },
    ]);
    const content = await contentOf(out);
    // right edge at 0.9 * 600 = 540, so the 60pt image starts at x = 480; bottom = 800 - 80 - 14
    expect(content).toContain("1 0 0 1 480 706 cm");
    expect(content).toContain("60 0 0 14 0 0 cm");
  });

  it("ignores edits for pages that don't exist", async () => {
    const out = await applyEdits(await makePdf(), [{ kind: "whiteout", page: 5, box: { x: 0, y: 0, w: 1, h: 1 } }]);
    expect((await PDFDocument.load(out)).getPageCount()).toBe(1);
  });
});

describe("flattenPages", () => {
  it("replaces chosen pages with an image page of the displayed size", async () => {
    const src = await PDFDocument.create();
    src.addPage([600, 800]);
    src.addPage([600, 800]).setRotation(degrees(90));
    const jpeg = Uint8Array.from(atob(
      "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=",
    ), (c) => c.charCodeAt(0));
    const out = await flattenPages(await src.save(), new Map([[1, jpeg]]));
    const doc = await PDFDocument.load(out);
    expect(doc.getPageCount()).toBe(2);
    const p = doc.getPage(1);
    expect(p.getRotation().angle).toBe(0);
    expect([p.getWidth(), p.getHeight()]).toEqual([800, 600]);
  });
});
