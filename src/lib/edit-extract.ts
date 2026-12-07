import { Util, type PDFPageProxy } from "pdfjs-dist";
import { groupLines, type TextPiece } from "../core/pdf-to-word";
import { ASCENT, type EditBox, type EditFont } from "../core/edit";
import { familyOf, fontNames, type RawTextItem } from "./pdf-extract";

export interface EditableLine {
  id: string;
  text: string;
  /** Normalized box around the line, as displayed. */
  box: EditBox;
  /** Normalized y of the top of the text box (baseline - ASCENT * size). */
  top: number;
  size: number;
  bold: boolean;
  italic: boolean;
  font: EditFont;
  rtl: boolean;
}

export interface EditablePage {
  /** Displayed page size in points (rotation applied). */
  width: number;
  height: number;
  lines: EditableLine[];
}

/** Find the horizontal text lines of a page, in displayed (rotated) coordinates. */
export async function editableLines(page: PDFPageProxy, pageIndex: number): Promise<EditablePage> {
  const vp = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const raw = content.items.filter((it) => "str" in it) as unknown as RawTextItem[];
  const names = await fontNames(page, new Set(raw.map((r) => r.fontName)));

  const pieces: TextPiece[] = [];
  for (const r of raw) {
    const t = Util.transform(vp.transform, r.transform);
    const size = Math.hypot(t[2], t[3]);
    // only text running left-to-right across the screen can be edited in place
    if (!(t[0] > 0) || Math.abs(t[1]) > 0.02 * t[0] || size <= 0) continue;
    const name = names.get(r.fontName) ?? "";
    pieces.push({
      str: r.str,
      x: t[4],
      y: vp.height - t[5], // y-up, like PDF space, for groupLines
      width: r.width, // already in page units; the viewport is at scale 1
      fontSize: size,
      bold: /bold|black|heavy|semibold|demi/i.test(name),
      italic: /italic|oblique/i.test(name),
      family: familyOf(name),
    });
  }

  const W = vp.width;
  const H = vp.height;
  const lines = groupLines(pieces).map((l, i): EditableLine => {
    const baseline = H - l.y; // top-left origin
    const size = l.fontSize;
    const pad = Math.max(1, size * 0.08);
    const text = l.runs.map((r) => r.text).join("");
    const bold = l.runs.length > 0 && l.runs.every((r) => r.bold);
    const italic = l.runs.length > 0 && l.runs.every((r) => r.italic);
    const x0 = Math.max(0, l.xMin - pad);
    const x1 = Math.min(W, l.xMax + pad);
    const y0 = Math.max(0, baseline - size * 0.92);
    const y1 = Math.min(H, baseline + size * 0.3);
    return {
      id: `${pageIndex}:${i}`,
      text,
      box: { x: x0 / W, y: y0 / H, w: (x1 - x0) / W, h: (y1 - y0) / H },
      top: (baseline - size * ASCENT) / H,
      size: Math.round(size * 10) / 10,
      bold,
      italic,
      font: l.family ?? "sans",
      rtl: l.rtl,
    };
  });
  return { width: W, height: H, lines };
}
