import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { buildRedactedPdf, type RedactionRect } from "../../core/redact";
import { countPdfPages } from "../../core/merge";

interface PageRedactions { [pageIndex: number]: RedactionRect[] }

function dataUrlToUint8Array(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export default function RedactTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; pageCount: number } | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageUrl, setPageUrl] = useState<string | null>(null);
  const [pageSize, setPageSize] = useState<{ w: number; h: number } | null>(null);
  const [reds, setReds] = useState<PageRedactions>({});
  const [drawing, setDrawing] = useState<{ x: number; y: number } | null>(null);
  const [draft, setDraft] = useState<RedactionRect | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  async function handleFile(files: File[]) {
    const f = files[0]; if (!f) return;
    setError(null); setProgress(null); setReds({});
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, pageCount });
      setPageIndex(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  useEffect(() => {
    if (!file) return;
    let alive = true;
    (async () => {
      try {
        const doc = await loadPdfDocument(file.bytes.slice(0));
        try {
          const page = await doc.getPage(pageIndex + 1);
          const vp = page.getViewport({ scale: 1.5 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0,0,canvas.width,canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          if (!alive) return;
          setPageUrl(canvas.toDataURL("image/jpeg", 0.85));
          setPageSize({ w: canvas.width, h: canvas.height });
          page.cleanup();
        } finally { await doc.destroy(); }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Render failed");
      }
    })();
    return () => { alive = false; };
  }, [file, pageIndex]);

  function relPoint(clientX: number, clientY: number) {
    const el = overlayRef.current; if (!el) return null;
    const r = el.getBoundingClientRect();
    const x = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const y = Math.min(1, Math.max(0, (clientY - r.top) / r.height));
    return { x, y };
  }

  function onPointerDown(e: React.PointerEvent) {
    const p = relPoint(e.clientX, e.clientY); if (!p) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    setDrawing(p); setDraft({ x: p.x, y: p.y, w: 0, h: 0 });
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drawing) return;
    const p = relPoint(e.clientX, e.clientY); if (!p) return;
    const x = Math.min(drawing.x, p.x);
    const y = Math.min(drawing.y, p.y);
    const w = Math.abs(p.x - drawing.x);
    const h = Math.abs(p.y - drawing.y);
    setDraft({ x, y, w, h });
  }
  function onPointerUp() {
    if (!drawing || !draft) { setDrawing(null); setDraft(null); return; }
    if (draft.w > 0.005 && draft.h > 0.005) {
      setReds((prev) => ({ ...prev, [pageIndex]: [...(prev[pageIndex] || []), draft] }));
    }
    setDrawing(null); setDraft(null);
  }

  function undoLast() {
    setReds((prev) => {
      const list = prev[pageIndex] || [];
      if (list.length === 0) return prev;
      return { ...prev, [pageIndex]: list.slice(0, -1) };
    });
  }
  function clearPage() {
    setReds((prev) => ({ ...prev, [pageIndex]: [] }));
  }

  const currentRects = [...(reds[pageIndex] || []), ...(draft ? [draft] : [])];
  const totalRects = Object.values(reds).reduce((s, a) => s + a.length, 0);

  async function handleExport() {
    if (!file) return;
    if (totalRects === 0) { setError(isAr ? "ارسم مربعًا أسودًا واحدًا على الأقل." : "Draw at least one black box to redact."); return; }
    setBusy(true); setError(null);
    try {
      const doc = await loadPdfDocument(file.bytes.slice(0));
      try {
        const pages: { jpegBytes: Uint8Array; width: number; height: number }[] = [];
        const total = doc.numPages;
        for (let i = 1; i <= total; i++) {
          setProgress({ value: Math.round(((i - 1) / total) * 100), label: isAr ? `تجهيز الصفحة ${i}/${total}` : `Flattening page ${i}/${total}` });
          const page = await doc.getPage(i);
          const vp = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) throw new Error("Canvas not available");
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          const rects = reds[i - 1] || [];
          ctx.fillStyle = "#000000";
          for (const r of rects) {
            ctx.fillRect(r.x * canvas.width, r.y * canvas.height, r.w * canvas.width, r.h * canvas.height);
          }
          const jpegBytes = dataUrlToUint8Array(canvas.toDataURL("image/jpeg", 0.92));
          pages.push({ jpegBytes, width: canvas.width, height: canvas.height });
          page.cleanup();
          await new Promise((r) => setTimeout(r, 0));
        }
        const out = await buildRedactedPdf(pages);
        const base = file.name.replace(/\.pdf$/i, "") || "document";
        downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-redacted.pdf`);
        setProgress({ value: 100, label: isAr ? "تم تنزيل الملف المحمي." : "Redacted PDF downloaded." });
      } finally {
        await doc.destroy();
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل التعتيم: ${msg}` : `Redaction failed: ${msg}`);
      setProgress(null);
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "تعتيم" : "Redact"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "إخفاء المعلومات الحساسة" : "Redact sensitive content"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "ارسم مربعات سوداء فوق المحتوى. يتم تسطيح الصفحات حتى لا يمكن استخراج النص." : "Draw black boxes over content. Pages are flattened so the text underneath is permanently removed."}</p>
      </div>

      {!file ? (
        <DropZone accept="application/pdf,.pdf" title={isAr ? "أسقط ملف PDF هنا" : "Drop a PDF here"} subtitle={isAr ? "اختر ملفًا لتغطية المعلومات الحساسة." : "Choose a PDF to redact."} buttonLabel={isAr ? "اختر ملف" : "Choose file"} onFiles={handleFile} />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPageIndex((p) => Math.max(0, p - 1))} disabled={pageIndex === 0} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{isAr ? "السابق" : "Prev"}</button>
                <span className="text-sm text-[var(--fg-muted)]">{isAr ? `صفحة ${pageIndex + 1} من ${file.pageCount}` : `Page ${pageIndex + 1} of ${file.pageCount}`}</span>
                <button type="button" onClick={() => setPageIndex((p) => Math.min(file.pageCount - 1, p + 1))} disabled={pageIndex >= file.pageCount - 1} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{isAr ? "التالي" : "Next"}</button>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={undoLast} className="rounded-lg px-3 py-2 text-sm text-[var(--fg-muted)] hover:bg-[var(--surface-2)]">{isAr ? "تراجع" : "Undo box"}</button>
                <button type="button" onClick={clearPage} className="rounded-lg px-3 py-2 text-sm text-[var(--fg-muted)] hover:bg-[var(--surface-2)]">{isAr ? "مسح الصفحة" : "Clear page"}</button>
              </div>
            </div>

            <div className="overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4">
              <div className="mx-auto w-full max-w-[760px]">
                <div
                  ref={overlayRef}
                  className="relative select-none touch-none bg-white shadow-sm ring-1 ring-[var(--line)]"
                  style={{ aspectRatio: pageSize ? `${pageSize.w} / ${pageSize.h}` : "1 / 1.414" }}
                  onPointerDown={onPointerDown}
                  onPointerMove={onPointerMove}
                  onPointerUp={onPointerUp}
                  onPointerLeave={onPointerUp}
                >
                  {pageUrl ? <img src={pageUrl} alt={`Page ${pageIndex + 1}`} className="block h-full w-full" draggable={false} /> : <div className="flex h-full items-center justify-center p-10 text-sm text-[var(--fg-muted)]">{isAr ? "جارٍ تحميل الصفحة..." : "Loading page..."}</div>}
                  {currentRects.map((r, i) => (
                    <div key={i} className="absolute bg-black" style={{ left: `${r.x * 100}%`, top: `${r.y * 100}%`, width: `${r.w * 100}%`, height: `${r.h * 100}%` }} />
                  ))}
                </div>
              </div>
            </div>
            {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
            <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "تطبيق التعتيم" : "Apply redaction"}</h2>
            <p className="mt-3 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "سيتم تحويل كل الصفحات إلى صور وتغطية المناطق المحددة نهائيًا. لا يمكن استرجاع النص." : "All pages will be flattened to images and the marked areas covered permanently. The redacted text cannot be recovered."}</p>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between"><dt className="text-[var(--fg-muted)]">{isAr ? "مربعات التعتيم" : "Redaction boxes"}</dt><dd className="font-medium text-[var(--fg)]">{totalRects}</dd></div>
              <div className="flex justify-between"><dt className="text-[var(--fg-muted)]">{isAr ? "الصفحات" : "Pages"}</dt><dd className="font-medium text-[var(--fg)]">{file.pageCount}</dd></div>
            </dl>
            {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
            <div className="mt-6 space-y-3">
              <button type="button" onClick={handleExport} disabled={busy || !file} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">{busy ? (isAr ? "جارٍ التطبيق..." : "Applying...") : (isAr ? "تطبيق التعتيم وتنزيل" : "Apply redaction & download")}</button>
              <button type="button" onClick={() => { setFile(null); setReds({}); setError(null); setProgress(null); setPageUrl(null); }} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
