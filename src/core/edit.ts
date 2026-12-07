import { PDFDocument, StandardFonts, degrees, rgb, type PDFFont, type PDFPage } from "pdf-lib";

/** A rectangle in normalized coordinates (0..1) of the page *as displayed*, top-left origin. */
export interface EditBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type EditFont = "sans" | "serif" | "mono";

export interface TextStyle {
  /** Font size in PDF points. */
  size: number;
  font: EditFont;
  bold: boolean;
  italic: boolean;
  /** "#rrggbb" */
  color: string;
}

export interface WhiteoutEdit {
  kind: "whiteout";
  page: number;
  box: EditBox;
}

export interface TextEdit {
  kind: "text";
  page: number;
  /** Top of the first line and horizontal anchor span (normalized). */
  x: number;
  y: number;
  w: number;
  /** "left": text starts at x. "right": text ends at x + w (right-to-left lines). */
  align: "left" | "right";
  text: string;
  style: TextStyle;
  /** Area painted white first, to hide the original text. */
  cover?: EditBox;
  /**
   * Pre-rendered text for scripts the built-in PDF fonts can't draw (Arabic, CJK...).
   * Size in PDF points. When present it is drawn instead of `text`.
   */
  image?: { bytes: Uint8Array; width: number; height: number };
}

export type PageEdit = WhiteoutEdit | TextEdit;

/** Baseline of the first line sits this many font-sizes below the top of a text box. */
export const ASCENT = 0.8;
export const LINE_HEIGHT = 1.2;

// Characters outside ASCII/Latin-1 that the standard PDF fonts (WinAnsi encoding) can still draw.
const WIN_ANSI_EXTRA = new Set(
  [
    0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d,
    0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178,
  ].map((c) => String.fromCharCode(c)),
);

/** True when the text can be written with the built-in PDF fonts (real, selectable text). */
export function isWinAnsi(text: string): boolean {
  for (const ch of text) {
    const c = ch.codePointAt(0) ?? 0;
    if (c === 10 || c === 13 || c === 9) continue;
    if ((c >= 0x20 && c <= 0x7e) || (c >= 0xa0 && c <= 0xff)) continue;
    if (WIN_ANSI_EXTRA.has(ch)) continue;
    return false;
  }
  return true;
}

export function hexToRgb(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1], 16) : 0;
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

function standardFont(style: Pick<TextStyle, "font" | "bold" | "italic">): StandardFonts {
  const { font, bold, italic } = style;
  if (font === "serif") {
    if (bold && italic) return StandardFonts.TimesRomanBoldItalic;
    if (bold) return StandardFonts.TimesRomanBold;
    if (italic) return StandardFonts.TimesRomanItalic;
    return StandardFonts.TimesRoman;
  }
  if (font === "mono") {
    if (bold && italic) return StandardFonts.CourierBoldOblique;
    if (bold) return StandardFonts.CourierBold;
    if (italic) return StandardFonts.CourierOblique;
    return StandardFonts.Courier;
  }
  if (bold && italic) return StandardFonts.HelveticaBoldOblique;
  if (bold) return StandardFonts.HelveticaBold;
  if (italic) return StandardFonts.HelveticaOblique;
  return StandardFonts.Helvetica;
}

/**
 * Maps the page as the reader sees it (rotation applied, points, top-left origin) to the
 * page's own coordinate space, so edits land where they were placed on screen.
 */
export function displayFrame(page: PDFPage) {
  const crop = page.getCropBox();
  const rot = ((page.getRotation().angle % 360) + 360) % 360;
  const { x: cx, y: cy, width: W, height: H } = crop;
  const sideways = rot === 90 || rot === 270;
  const width = sideways ? H : W;
  const height = sideways ? W : H;
  const toPdf = (px: number, py: number) => {
    switch (rot) {
      case 90: return { x: cx + py, y: cy + px };
      case 180: return { x: cx + W - px, y: cy + py };
      case 270: return { x: cx + W - py, y: cy + H - px };
      default: return { x: cx + px, y: cy + H - py };
    }
  };
  // Content drawn rotated by the page's own rotation appears upright to the reader.
  return { width, height, rotate: degrees(rot), toPdf };
}

function paintBox(page: PDFPage, frame: ReturnType<typeof displayFrame>, box: EditBox) {
  const w = box.w * frame.width;
  const h = box.h * frame.height;
  if (w <= 0 || h <= 0) return;
  // anchor at the box's bottom-left corner as displayed
  const at = frame.toPdf(box.x * frame.width, (box.y + box.h) * frame.height);
  page.drawRectangle({ x: at.x, y: at.y, width: w, height: h, rotate: frame.rotate, color: rgb(1, 1, 1), borderWidth: 0 });
}

/**
 * Apply text edits, added text and white-out boxes to a PDF. Covered text is hidden, not
 * removed: flatten the page afterwards to remove it from the file.
 */
export async function applyEdits(pdfBytes: ArrayBuffer | Uint8Array, edits: PageEdit[]): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const pages = doc.getPages();
  const fonts = new Map<StandardFonts, PDFFont>();
  const fontFor = async (style: TextStyle) => {
    const name = standardFont(style);
    let f = fonts.get(name);
    if (!f) {
      f = await doc.embedFont(name);
      fonts.set(name, f);
    }
    return f;
  };

  for (const e of edits) {
    const page = pages[e.page];
    if (!page) continue;
    const frame = displayFrame(page);
    if (e.kind === "whiteout") {
      paintBox(page, frame, e.box);
      continue;
    }
    if (e.cover) paintBox(page, frame, e.cover);
    const left = e.x * frame.width;
    const right = (e.x + e.w) * frame.width;
    const top = e.y * frame.height;
    const { size } = e.style;

    if (e.image) {
      const png = await doc.embedPng(e.image.bytes);
      const px = e.align === "right" ? right - e.image.width : left;
      const at = frame.toPdf(px, top + e.image.height);
      page.drawImage(png, { x: at.x, y: at.y, width: e.image.width, height: e.image.height, rotate: frame.rotate });
      continue;
    }

    const text = e.text.replace(/\t/g, "    ");
    if (!text.trim()) continue;
    if (!isWinAnsi(text)) throw new Error("This text needs to be pre-rendered (it uses characters the built-in PDF fonts don't have).");
    const font = await fontFor(e.style);
    const color = hexToRgb(e.style.color);
    text.split(/\r?\n/).forEach((line, i) => {
      const lw = font.widthOfTextAtSize(line, size);
      const px = e.align === "right" ? right - lw : left;
      const at = frame.toPdf(px, top + (ASCENT + i * LINE_HEIGHT) * size);
      page.drawText(line, { x: at.x, y: at.y, size, font, color, rotate: frame.rotate });
    });
  }
  return doc.save();
}

/**
 * Replace the given pages with flat images (same size as displayed), removing all of their
 * original text and vector content. Used to make edits and white-outs permanent.
 */
export async function flattenPages(
  pdfBytes: ArrayBuffer | Uint8Array,
  images: Map<number, Uint8Array>,
): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes);
  const indexes = [...images.keys()].sort((a, b) => a - b);
  for (const i of indexes) {
    const old = doc.getPage(i);
    const { width, height } = displayFrame(old);
    const jpg = await doc.embedJpg(images.get(i)!);
    doc.removePage(i);
    const page = doc.insertPage(i, [width, height]);
    page.drawImage(jpg, { x: 0, y: 0, width, height });
  }
  return doc.save();
}
