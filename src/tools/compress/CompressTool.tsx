import { useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob, formatBytes } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { buildPdfFromJpegs } from "../../core/rasterize";
import { countPdfPages } from "../../core/merge";

export default function CompressTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; size: number; pageCount: number } | null>(null);
  const [quality, setQuality] = useState(0.65);
  const [scale, setScale] = useState(1.5);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [resultSize, setResultSize] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(files: File[]) {
    const f = files[0]; if (!f) return;
    setError(null); setProgress(null); setResultSize(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, size: f.size, pageCount });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  async function handleCompress() {
    if (!file) return;
    setBusy(true); setError(null); setResultSize(null);
    try {
      const doc = await loadPdfDocument(file.bytes.slice(0));
      const pages: { jpegBytes: Uint8Array; width: number; height: number }[] = [];
      const total = doc.numPages;
      for (let i = 1; i <= total; i++) {
        setProgress({ value: Math.round(((i - 1) / total) * 90), label: isAr ? `ضغط الصفحة ${i}/${total}` : `Compressing page ${i}/${total}` });
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not available");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
        const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Render failed")), "image/jpeg", quality));
        pages.push({ jpegBytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
        page.cleanup();
        await new Promise((r) => setTimeout(r, 0));
      }
      await doc.destroy();
      setProgress({ value: 95, label: isAr ? "جارٍ بناء الملف..." : "Building PDF..." });
      const out = await buildPdfFromJpegs(pages);
      setResultSize(out.byteLength);
      const base = file.name.replace(/\.pdf$/i, "") || "document";
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-compressed.pdf`);
      setProgress({ value: 100, label: isAr ? "تم الضغط." : "Compression complete." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل الضغط: ${msg}` : `Compression failed: ${msg}`);
      setProgress(null);
    } finally { setBusy(false); }
  }

  const saved = file && resultSize ? Math.max(0, file.size - resultSize) : 0;
  const pct = file && resultSize ? Math.round((saved / file.size) * 100) : 0;

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "ضغط" : "Compress"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "قلّل حجم PDF" : "Compress a PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "يعيد بناء الصفحات كصور JPEG لتقليل الحجم." : "Rebuilds pages as JPEG images to reduce file size."}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={file ? `${file.name} · ${file.pageCount} pages · ${formatBytes(file.size)}` : (isAr ? "اختر ملف PDF لضغطه." : "Choose a PDF to compress.")} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} compact={!!file} />
          {file && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-5">
              <label className="block">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "الجودة" : "Quality"}</span>
                  <span className="text-sm text-[var(--fg-muted)]">{Math.round(quality * 100)}%</span>
                </div>
                <input type="range" min={0.25} max={0.95} step={0.05} value={quality} onChange={(e) => setQuality(Number(e.target.value))} className="mt-3 w-full accent-[#E5383B]" />
                <div className="mt-2 flex justify-between text-xs text-[var(--fg-muted)]"><span>{isAr ? "حجم أصغر" : "Smaller file"}</span><span>{isAr ? "جودة أعلى" : "Higher quality"}</span></div>
              </label>
              <label className="block">
                <div className="flex items-center justify-between gap-4">
                  <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "دقة العرض" : "Render scale"}</span>
                  <span className="text-sm text-[var(--fg-muted)]">{scale.toFixed(2)}x</span>
                </div>
                <input type="range" min={1} max={2.5} step={0.25} value={scale} onChange={(e) => setScale(Number(e.target.value))} className="mt-3 w-full accent-[#E5383B]" />
              </label>
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
                {isAr ? "تنبيه: سيتم تحويل الصفحات إلى صور. لن يبقى النص قابلاً للتحديد أو النسخ." : "Heads up: pages will become images. Text will no longer be selectable or copyable."}
              </div>
            </div>
          )}
          {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "النتيجة" : "Result"}</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "الحجم الأصلي" : "Original size"}</dt><dd className="font-medium text-[var(--fg)]">{file ? formatBytes(file.size) : "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "الحجم الجديد" : "New size"}</dt><dd className="font-medium text-[var(--fg)]">{resultSize ? formatBytes(resultSize) : "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "التوفير" : "Saved"}</dt><dd className="font-medium text-[var(--success)]">{resultSize ? `${pct}% (${formatBytes(saved)})` : "—"}</dd></div>
          </dl>
          {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
          <div className="mt-6 space-y-3">
            <button type="button" onClick={handleCompress} disabled={!file || busy} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">{busy ? (isAr ? "جارٍ الضغط..." : "Compressing...") : (isAr ? "ضغط وتنزيل" : "Compress & download")}</button>
            <button type="button" onClick={() => { setFile(null); setError(null); setProgress(null); setResultSize(null); }} disabled={!file || busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
