import { useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { makeZip } from "../../lib/zip";
import { getPdfPageCount } from "../../core/pdf-to-images";

type Format = "image/png" | "image/jpeg";

export default function PdfToImagesTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; pageCount: number } | null>(null);
  const [format, setFormat] = useState<Format>("image/png");
  const [scale, setScale] = useState(2);
  const [range, setRange] = useState("all");
  const [customRange, setCustomRange] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(files: File[]) {
    const f = files[0]; if (!f) return;
    setError(null); setProgress(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await getPdfPageCount(bytes);
      setFile({ name: f.name, bytes, pageCount });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  function parseSelection(total: number): number[] {
    if (range === "all") return Array.from({ length: total }, (_, i) => i + 1);
    const parts = customRange.split(/[\s,]+/).filter(Boolean);
    const pages: number[] = [];
    for (const part of parts) {
      const m = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) throw new Error(isAr ? `نطاق غير صالح: ${part}` : `Invalid range: ${part}`);
      const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a;
      if (a < 1 || b < 1 || a > total || b > total || a > b) throw new Error(isAr ? `النطاق خارج الحدود: ${part}` : `Range out of bounds: ${part}`);
      for (let p = a; p <= b; p++) if (!pages.includes(p)) pages.push(p);
    }
    if (pages.length === 0) throw new Error(isAr ? "اختر صفحات للتصدير." : "Select pages to export.");
    return pages;
  }

  async function handleExport() {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const pages = parseSelection(file.pageCount);
      const doc = await loadPdfDocument(file.bytes.slice(0));
      const outputs: { name: string; data: Uint8Array }[] = [];
      const base = file.name.replace(/\.pdf$/i, "") || "page";
      const ext = format === "image/png" ? "png" : "jpg";
      for (let i = 0; i < pages.length; i++) {
        const pageNum = pages[i];
        setProgress({ value: Math.round((i / pages.length) * 100), label: isAr ? `عرض الصفحة ${pageNum} (${i + 1}/${pages.length})` : `Rendering page ${pageNum} (${i + 1}/${pages.length})` });
        const page = await doc.getPage(pageNum);
        const vp = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.floor(vp.width));
        canvas.height = Math.max(1, Math.floor(vp.height));
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("Canvas not available");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
        const blob: Blob = await new Promise((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Render failed")), format, 0.92));
        const data = new Uint8Array(await blob.arrayBuffer());
        outputs.push({ name: `${base}-page-${pageNum}.${ext}`, data });
        page.cleanup();
        await new Promise((r) => setTimeout(r, 0));
      }
      await doc.destroy();
      if (outputs.length === 1) {
        downloadBlob(new Blob([outputs[0].data as BlobPart], { type: format }), outputs[0].name);
      } else {
        const zip = makeZip(outputs);
        downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${base}-images.zip`);
      }
      setProgress({ value: 100, label: isAr ? "تم التصدير." : "Export complete." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setProgress(null);
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "PDF إلى صور" : "PDF to images"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "صدّر صفحات PDF كصور" : "Export PDF pages as images"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "اختر الصيغة والجودة والصفحات، ثم نزّل ملف ZIP." : "Choose format, scale, and pages, then download a ZIP."}</p>
      </div>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={file ? `${file.name} · ${file.pageCount} pages` : (isAr ? "اختر ملف PDF." : "Choose a PDF file.")} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} compact={!!file} />
          {file && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
              <label className="block">
                <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "الصيغة" : "Format"}</span>
                <div className="mt-2 flex gap-2">
                  {(["image/png", "image/jpeg"] as const).map((f) => (
                    <button key={f} type="button" onClick={() => setFormat(f)} className={`rounded-lg px-3 py-2 text-sm font-medium ${format === f ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{f === "image/png" ? "PNG" : "JPG"}</button>
                  ))}
                </div>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "الدقة" : "Scale"}</span>
                <div className="mt-2 flex gap-2">
                  {[1,2,3].map((s) => (
                    <button key={s} type="button" onClick={() => setScale(s)} className={`rounded-lg px-3 py-2 text-sm font-medium ${scale === s ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{s}x</button>
                  ))}
                </div>
              </label>
              <label className="block">
                <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "الصفحات" : "Pages"}</span>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => setRange("all")} className={`rounded-lg px-3 py-2 text-sm font-medium ${range === "all" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "الكل" : "All pages"}</button>
                  <button type="button" onClick={() => setRange("custom")} className={`rounded-lg px-3 py-2 text-sm font-medium ${range === "custom" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "تحديد" : "Selected"}</button>
                </div>
              </label>
              {range === "custom" && (
                <input value={customRange} onChange={(e) => setCustomRange(e.target.value)} placeholder="1-3, 5" className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm outline-none" />
              )}
            </div>
          )}
          {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </div>
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "تصدير" : "Export"}</h2>
          <p className="mt-3 text-sm text-[var(--fg-muted)]">{file ? (isAr ? `الملف: ${file.name} (${file.pageCount} صفحة)` : `${file.name} (${file.pageCount} pages)`) : (isAr ? "اختر ملف PDF للبدء." : "Choose a PDF to get started.")}</p>
          {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
          <div className="mt-6 space-y-3">
            <button type="button" onClick={handleExport} disabled={!file || busy} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">{busy ? (isAr ? "جارٍ التصدير..." : "Exporting...") : (isAr ? "تصدير الصور" : "Export images")}</button>
            <button type="button" onClick={() => { setFile(null); setError(null); setProgress(null); }} disabled={!file || busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
