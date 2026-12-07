export interface PdfSource {
  id: string;
  name: string;
  bytes: ArrayBuffer;
  size: number;
  pageCount: number;
}

export type ProgressFn = (current: number, total: number, label?: string) => void;

export interface PageRef {
  sourceId: string;
  pageIndex: number; // 0-based in source
  rotation: number; // degrees, multiple of 90
}
