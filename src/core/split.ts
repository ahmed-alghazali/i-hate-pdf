import { PDFDocument } from "pdf-lib";
import type { ProgressFn } from "./types";

export interface SplitRange {
  start: number; // 1-based inclusive
  end: number; // 1-based inclusive
  label: string;
}

export function parsePageRanges(input: string, pageCount: number): SplitRange[] {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Enter a page range, for example: 1-3, 5, 8-10");
  const parts = trimmed.split(/[\s,]+/).filter(Boolean);
  const ranges: SplitRange[] = [];
  for (const part of parts) {
    const match = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!match) {
      throw new Error(`"${part}" is not a valid page range. Use numbers like 1-3, 5.`);
    }
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    if (start < 1 || end < 1 || start > pageCount || end > pageCount) {
      throw new Error(`"${part}" is outside the page range 1-${pageCount}.`);
    }
    if (start > end) {
      throw new Error(`"${part}" is reversed. Use ${end}-${start} instead.`);
    }
    ranges.push({ start, end, label: start === end ? `${start}` : `${start}-${end}` });
  }
  if (ranges.length === 0) throw new Error("No valid page ranges found.");
  return ranges;
}

export function rangesEveryN(pageCount: number, n: number): SplitRange[] {
  if (!Number.isInteger(n) || n < 1) throw new Error("Enter a whole number greater than 0.");
  const ranges: SplitRange[] = [];
  for (let start = 1; start <= pageCount; start += n) {
    const end = Math.min(start + n - 1, pageCount);
    ranges.push({ start, end, label: start === end ? `${start}` : `${start}-${end}` });
  }
  return ranges;
}

export function rangesEachPage(pageCount: number): SplitRange[] {
  return Array.from({ length: pageCount }, (_, i) => ({
    start: i + 1,
    end: i + 1,
    label: `${i + 1}`,
  }));
}

export interface SplitOutput {
  name: string;
  bytes: Uint8Array;
}

export async function splitPdf(
  bytes: ArrayBuffer,
  ranges: SplitRange[],
  baseName: string,
  onProgress?: ProgressFn,
): Promise<SplitOutput[]> {
  if (ranges.length === 0) throw new Error("No ranges to split.");
  const src = await PDFDocument.load(bytes, { ignoreEncryption: false });
  const outputs: SplitOutput[] = [];
  const total = ranges.length;
  for (let i = 0; i < ranges.length; i++) {
    const range = ranges[i];
    const out = await PDFDocument.create();
    const indices: number[] = [];
    for (let p = range.start; p <= range.end; p++) indices.push(p - 1);
    const copied = await out.copyPages(src, indices);
    for (const page of copied) out.addPage(page);
    out.setProducer("I Hate PDF");
    outputs.push({
      name: `${baseName}-${range.label}.pdf`,
      bytes: await out.save(),
    });
    onProgress?.(i + 1, total, range.label);
  }
  return outputs;
}
