import { useEffect, useState } from "react";
import { loadPdfDocument } from "../lib/pdfjs";

interface Props {
  bytes: ArrayBuffer;
  pageNumber: number; // 1-based
  width?: number;
  className?: string;
  rotation?: number; // visual rotation degrees
}

const cache = new Map<string, string>();

function makeKey(bytes: ArrayBuffer, page: number, width: number) {
  // cheap key using byte length + first bytes + page/width
  const head = new Uint8Array(bytes, 0, Math.min(32, bytes.byteLength));
  let h = `${bytes.byteLength}:${page}:${width}:`;
  for (let i = 0; i < head.length; i++) h += head[i].toString(16);
  return h;
}

export default function PageThumb({ bytes, pageNumber, width = 220, className = "", rotation = 0 }: Props) {
  const k = makeKey(bytes, pageNumber, width);
  const cached = cache.get(k) ?? null;
  const [loaded, setLoaded] = useState<{ k: string; url: string } | null>(null);
  const [err, setErr] = useState<{ k: string; message: string } | null>(null);

  const url = cached ?? (loaded?.k === k ? loaded.url : null);
  const error = err?.k === k ? err.message : null;

  useEffect(() => {
    if (cache.has(k)) return;
    let alive = true;
    (async () => {
      try {
        const doc = await loadPdfDocument(bytes.slice(0));
        try {
          const page = await doc.getPage(pageNumber);
          const base = page.getViewport({ scale: 1 });
          const scale = width / base.width;
          const vp = page.getViewport({ scale });
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.floor(vp.width));
          canvas.height = Math.max(1, Math.floor(vp.height));
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("no ctx");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          const dataUrl = canvas.toDataURL("image/jpeg", 0.82);
          cache.set(k, dataUrl);
          if (alive) setLoaded({ k, url: dataUrl });
          page.cleanup();
        } finally {
          await doc.destroy();
        }
      } catch (e) {
        if (alive) setErr({ k, message: e instanceof Error ? e.message : "render failed" });
      }
    })();
    return () => { alive = false; };
  }, [bytes, k, pageNumber, width]);

  return (
    <div className={`relative overflow-hidden bg-white ${className}`} style={{ aspectRatio: "1 / 1.414" }}>
      {url ? (
        <img
          src={url}
          alt={`Page ${pageNumber}`}
          className="h-full w-full object-contain"
          style={{ transform: `rotate(${rotation}deg)` }}
          draggable={false}
        />
      ) : error ? (
        <div className="flex h-full items-center justify-center p-3 text-center text-xs text-[var(--fg-muted)]">Preview unavailable</div>
      ) : (
        <div className="flex h-full items-center justify-center">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-[var(--line)] border-t-[var(--signal)]" />
        </div>
      )}
    </div>
  );
}
