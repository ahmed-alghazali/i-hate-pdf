import { AlignmentType, Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from "docx";

/** One positioned piece of text from a PDF page (PDF points, origin bottom-left). */
export interface TextPiece {
  str: string;
  x: number;
  y: number; // baseline
  width: number;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  /** Generic font family, guessed from the PDF font name. */
  family?: "sans" | "serif" | "mono";
}

export interface PageLayout {
  width: number;
  height: number;
  items: TextPiece[];
  /** Raster of the page, used when it has no text layer (scans). */
  image?: { bytes: Uint8Array; width: number; height: number };
}

export interface Run {
  text: string;
  bold: boolean;
  italic: boolean;
  size: number;
}

export interface Line {
  y: number;
  fontSize: number;
  xMin: number;
  xMax: number;
  rtl: boolean;
  runs: Run[];
  family?: "sans" | "serif" | "mono";
}

export interface Para {
  runs: Run[];
  rtl: boolean;
  align: "start" | "center";
  fontSize: number;
  heading?: 1 | 2;
}

const RTL_CHARS = /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/;
const LTR_CHARS = /[A-Za-z\u00C0-\u024F0-9]/;

export function isRtl(s: string): boolean {
  return RTL_CHARS.test(s);
}

function median(nums: number[]): number {
  if (nums.length === 0) return 0;
  const s = [...nums].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Character-weighted most common font size: the body text size. */
export function bodyFontSize(items: TextPiece[]): number {
  const weight = new Map<number, number>();
  for (const it of items) {
    const k = Math.round(it.fontSize * 2) / 2;
    weight.set(k, (weight.get(k) ?? 0) + it.str.trim().length);
  }
  let best = 11;
  let bestW = -1;
  for (const [k, w] of weight) if (w > bestW) { best = k; bestW = w; }
  return best;
}

/** Merge adjacent pieces with the same style, inserting spaces where the gap is visible. */
function toRuns(ordered: TextPiece[]): Run[] {
  const runs: Run[] = [];
  let prev: TextPiece | null = null;
  for (const it of ordered) {
    let text = it.str;
    if (prev) {
      // Distance between the two boxes, whichever side the next piece is on: RTL lines can
      // contain LTR runs (and vice versa), so reading order alone doesn't tell the side.
      const gap = Math.max(prev.x - (it.x + it.width), it.x - (prev.x + prev.width));
      const prevText = runs.length ? runs[runs.length - 1].text : "";
      if (gap > it.fontSize * 0.2 && !/\s$/.test(prevText) && !/^\s/.test(text)) text = " " + text;
    }
    const last = runs[runs.length - 1];
    const bold = Boolean(it.bold);
    const italic = Boolean(it.italic);
    if (last && last.bold === bold && last.italic === italic && Math.abs(last.size - it.fontSize) < 0.5) {
      last.text += text;
    } else {
      runs.push({ text, bold, italic, size: it.fontSize });
    }
    prev = it;
  }
  return runs;
}

/**
 * Order the pieces of one line logically. LTR lines read left to right. RTL lines read right
 * to left, but runs of Latin text/numbers embedded in them still read left to right.
 */
function orderLine(pieces: TextPiece[], rtl: boolean): TextPiece[] {
  const byX = [...pieces].sort((a, b) => a.x - b.x);
  if (!rtl) return byX;
  const desc = byX.reverse();
  const out: TextPiece[] = [];
  let ltrRun: TextPiece[] = [];
  const flush = () => { out.push(...ltrRun.reverse()); ltrRun = []; };
  for (const p of desc) {
    const ltr = !isRtl(p.str) && LTR_CHARS.test(p.str);
    if (ltr) ltrRun.push(p);
    else { flush(); out.push(p); }
  }
  flush();
  return out;
}

export function groupLines(items: TextPiece[]): Line[] {
  // Whitespace-only pieces carry no text, and pdf.js emits wide synthetic ones that span gaps
  // (e.g. between a title and a right-aligned page label). Spaces are re-inserted from real gaps.
  const pieces = items.filter((it) => it.str.trim().length > 0 && it.fontSize > 0);
  pieces.sort((a, b) => b.y - a.y || a.x - b.x);
  const groups: TextPiece[][] = [];
  for (const it of pieces) {
    const g = groups[groups.length - 1];
    if (g && Math.abs(g[0].y - it.y) < Math.max(g[0].fontSize, it.fontSize) * 0.5) g.push(it);
    else groups.push([it]);
  }
  // Split a baseline group where there is a wide horizontal gap: e.g. a title on the left and
  // "Page 1 of 6" on the right, or two columns. Each segment becomes its own line.
  const segments: TextPiece[][] = [];
  for (const g of groups) {
    const byX = [...g].sort((a, b) => a.x - b.x);
    let seg: TextPiece[] = [byX[0]];
    for (let i = 1; i < byX.length; i++) {
      const prevEnd = byX[i - 1].x + byX[i - 1].width;
      if (byX[i].x - prevEnd > Math.max(byX[i].fontSize, byX[i - 1].fontSize) * 2.5) {
        segments.push(seg);
        seg = [];
      }
      seg.push(byX[i]);
    }
    segments.push(seg);
  }
  return segments
    .map((g) => {
      const text = g.map((p) => p.str).join("");
      if (!text.trim()) return null;
      const rtlChars = (text.match(new RegExp(RTL_CHARS.source, "g")) ?? []).length;
      const ltrChars = (text.match(new RegExp(LTR_CHARS.source, "g")) ?? []).length;
      const rtl = rtlChars > 0 && rtlChars >= ltrChars * 0.5;
      const ordered = orderLine(g, rtl);
      const line: Line = {
        y: median(g.map((p) => p.y)),
        fontSize: median(g.map((p) => p.fontSize)),
        xMin: Math.min(...g.map((p) => p.x)),
        xMax: Math.max(...g.map((p) => p.x + p.width)),
        rtl,
        runs: toRuns(ordered),
        family: g[0].family,
      };
      return line;
    })
    .filter((l): l is Line => l !== null);
}

function lineText(l: Line) {
  return l.runs.map((r) => r.text).join("");
}

function isCentered(l: Line, pageWidth: number) {
  const mid = (l.xMin + l.xMax) / 2;
  return Math.abs(mid - pageWidth / 2) < pageWidth * 0.04 && l.xMax - l.xMin < pageWidth * 0.75;
}

export function groupParagraphs(lines: Line[], pageWidth: number, bodySize: number): Para[] {
  const gaps: number[] = [];
  for (let i = 1; i < lines.length; i++) {
    const g = lines[i - 1].y - lines[i].y;
    if (g > 0 && g < lines[i].fontSize * 3) gaps.push(g);
  }
  const typicalGap = median(gaps) || bodySize * 1.3;
  const fullWidth = Math.max(0, ...lines.map((l) => l.xMax - l.xMin));

  const paras: Para[] = [];
  let cur: Para | null = null;
  let prev: Line | null = null;
  for (const l of lines) {
    const centered = isCentered(l, pageWidth);
    let startNew = !cur || !prev;
    if (cur && prev) {
      const gap = prev.y - l.y;
      const prevText = lineText(prev).trimEnd();
      const prevShort = prev.xMax - prev.xMin < fullWidth * 0.7;
      startNew =
        Math.abs(gap) < Math.min(prev.fontSize, l.fontSize) * 0.5 || // same baseline: separate block
        gap > typicalGap * 1.45 ||
        Math.abs(prev.fontSize - l.fontSize) > prev.fontSize * 0.15 ||
        prev.rtl !== l.rtl ||
        (cur.align === "center") !== centered ||
        (prevShort && /[.:!?؟。]$/.test(prevText)) ||
        /^\s*([•▪◦‣\-–]|\d+[.)])\s/.test(lineText(l));
    }
    if (startNew || !cur) {
      cur = { runs: l.runs.map((r) => ({ ...r })), rtl: l.rtl, align: centered ? "center" : "start", fontSize: l.fontSize };
      paras.push(cur);
    } else {
      const last = cur.runs[cur.runs.length - 1];
      const first = { ...l.runs[0] };
      if (/[A-Za-z]-$/.test(last.text) && /^[a-z]/.test(first.text)) last.text = last.text.slice(0, -1);
      else if (!/\s$/.test(last.text)) first.text = " " + first.text.replace(/^\s+/, "");
      cur.runs.push(first, ...l.runs.slice(1).map((r) => ({ ...r })));
    }
    prev = l;
  }

  for (const p of paras) {
    const len = p.runs.reduce((n, r) => n + r.text.length, 0);
    if (len < 160) {
      if (p.fontSize >= bodySize * 1.6) p.heading = 1;
      else if (p.fontSize >= bodySize * 1.25) p.heading = 2;
    }
    // merge neighbouring runs with identical style that line-joining split apart
    p.runs = p.runs.reduce<Run[]>((acc, r) => {
      const last = acc[acc.length - 1];
      if (last && last.bold === r.bold && last.italic === r.italic && Math.abs(last.size - r.size) < 0.5) last.text += r.text;
      else acc.push({ ...r });
      return acc;
    }, []);
  }
  return paras;
}

export interface ConvertStats {
  pages: number;
  textPages: number;
  imagePages: number;
  paragraphs: number;
}

const PX_PER_PT = 96 / 72;

/** Build a .docx from page layouts. Text pages become editable paragraphs; textless pages become images. */
export async function buildDocx(pages: PageLayout[]): Promise<{ bytes: Uint8Array; stats: ConvertStats }> {
  if (pages.length === 0) throw new Error("This PDF has no pages.");
  const allItems = pages.flatMap((p) => p.items);
  const body = bodyFontSize(allItems);
  const first = pages[0];
  const margin = 54; // 0.75in, in points
  const contentWidthPx = Math.max(100, (first.width - margin * 2) * PX_PER_PT);

  const children: Paragraph[] = [];
  const stats: ConvertStats = { pages: pages.length, textPages: 0, imagePages: 0, paragraphs: 0 };

  pages.forEach((page, pageIdx) => {
    const pageBreakBefore = pageIdx > 0;
    const hasText = page.items.some((it) => it.str.trim().length > 0);
    if (!hasText && page.image) {
      stats.imagePages++;
      const w = Math.min(contentWidthPx, page.image.width);
      const h = (w / page.image.width) * page.image.height;
      children.push(
        new Paragraph({
          pageBreakBefore,
          alignment: AlignmentType.CENTER,
          children: [new ImageRun({ type: "jpg", data: page.image.bytes, transformation: { width: Math.round(w), height: Math.round(h) } })],
        }),
      );
      return;
    }
    if (!hasText) {
      children.push(new Paragraph({ pageBreakBefore, children: [] }));
      return;
    }
    stats.textPages++;
    const paras = groupParagraphs(groupLines(page.items), page.width, body);
    paras.forEach((p, i) => {
      stats.paragraphs++;
      children.push(
        new Paragraph({
          pageBreakBefore: pageBreakBefore && i === 0,
          bidirectional: p.rtl,
          alignment: p.align === "center" ? AlignmentType.CENTER : AlignmentType.START,
          heading: p.heading === 1 ? HeadingLevel.HEADING_1 : p.heading === 2 ? HeadingLevel.HEADING_2 : undefined,
          spacing: { after: 120 },
          children: p.runs.map(
            (r) =>
              new TextRun({
                text: r.text,
                bold: r.bold,
                italics: r.italic,
                // headings use the Word heading style's size; body text keeps its PDF size
                size: p.heading ? undefined : Math.round(Math.min(Math.max(r.size, 6), 72) * 2),
                rightToLeft: p.rtl,
                font: { ascii: "Calibri", hAnsi: "Calibri", cs: "Arial" },
              }),
          ),
        }),
      );
    });
  });

  const doc = new Document({
    creator: "I Hate PDF",
    styles: { default: { document: { run: { font: "Calibri", size: Math.round(Math.min(Math.max(body, 8), 16) * 2) } } } },
    sections: [
      {
        properties: {
          page: {
            size: { width: Math.round(first.width * 20), height: Math.round(first.height * 20) },
            margin: { top: margin * 20, bottom: margin * 20, left: margin * 20, right: margin * 20 },
          },
        },
        children,
      },
    ],
  });
  const buf = await Packer.toArrayBuffer(doc);
  return { bytes: new Uint8Array(buf), stats };
}
