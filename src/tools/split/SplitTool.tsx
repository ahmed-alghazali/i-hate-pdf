import { useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob } from "../../lib/files";
import { parsePageRanges, rangesEveryN, rangesEachPage, splitPdf, type SplitRange } from "../../core/split";
import { countPdfPages } from "../../core/merge";
import { makeZip } from "../../lib/zip";

type Mode = "ranges" | "every" | "each";

export default function SplitTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; pageCount: number } | null>(null);
  const [mode, setMode] = useState<Mode>("ranges");
  const [rangeInput, setRangeInput] = useState("1-1");
  const [everyN, setEveryN] = useState(2);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null); setProgress(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, pageCount });
      setRangeInput(`1-${Math.min(3, pageCount)}`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  function computeRanges(): SplitRange[] {
    if (!file) throw new Error(isAr ? "اختر ملفاً أولاً." : "Choose a file first.");
    if (mode === "ranges") return parsePageRanges(rangeInput, file.pageCount);
    if (mode === "every") return rangesEveryN(file.pageCount, everyN);
    return rangesEachPage(file.pageCount);
  }

  async function handleSplit() {
    if (!file) return;
    setBusy(true); setError(null);
    try {
      const ranges = computeRanges();
      if (ranges.length === 0) throw new Error("No ranges.");
      const base = file.name.replace(/\.pdf$/i, "") || "split";
      setProgress({ value: 0, label: isAr ? "جارٍ التقسيم..." : "Splitting..." });
      const outputs = await splitPdf(file.bytes, ranges, base, (c, t, label) => {
        setProgress({ value: Math.round((c / t) * 100), label: isAr ? `قسم ${label} (${c}/${t})` : `Part ${label} (${c}/${t})` });
      });
      if (outputs.length === 1) {
        downloadBlob(new Blob([outputs[0].bytes as BlobPart], { type: "application/pdf" }), outputs[0].name);
      } else {
        const zip = makeZip(outputs.map((o) => ({ name: o.name, data: o.bytes })));
        downloadBlob(new Blob([zip as BlobPart], { type: "application/zip" }), `${base}-split.zip`);
      }
      setProgress({ value: 100, label: isAr ? "تم التقسيم." : "Split complete." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(msg);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  const previewRanges = (() => {
    if (!file) return null;
    try { return computeRanges(); } catch { return null; }
  })();

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "تقسيم" : "Split"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "قسّم ملف PDF" : "Split a PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "استخرج نطاقات صفحات أو قسّم الملف إلى أجزاء." : "Extract page ranges, or split into multiple files."}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={file ? `${file.name} · ${file.pageCount} ${file.pageCount === 1 ? "page" : "pages"}` : (isAr ? "اختر ملفاً لتقسيمه." : "Choose a file to split.")} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} compact={!!file} />

          {file && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 space-y-4">
              <div>
                <p className="text-sm font-medium text-[var(--fg)] mb-3">{isAr ? "طريقة التقسيم" : "Split mode"}</p>
                <div className="flex flex-wrap gap-2">
                  {([
                    ["ranges", isAr ? "نطاقات" : "Page ranges"],
                    ["every", isAr ? "كل N صفحات" : "Every N pages"],
                    ["each", isAr ? "كل صفحة ملف" : "Each page"],
                  ] as const).map(([v, label]) => (
                    <button key={v} type="button" onClick={() => setMode(v)} className={`rounded-lg px-3 py-2 text-sm font-medium ${mode === v ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)] hover:bg-[var(--line)]"}`}>{label}</button>
                  ))}
                </div>
              </div>

              {mode === "ranges" && (
                <label className="block">
                  <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "النطاقات (مثال: 1-3, 5, 8-10)" : "Ranges (example: 1-3, 5, 8-10)"}</span>
                  <input value={rangeInput} onChange={(e) => setRangeInput(e.target.value)} className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm outline-none focus:border-[var(--fg-muted)]" placeholder="1-3, 5, 8-10" />
                  <span className="mt-2 block text-xs text-[var(--fg-muted)]">{isAr ? `الملف يحتوي ${file.pageCount} صفحة.` : `This file has ${file.pageCount} pages.`}</span>
                </label>
              )}

              {mode === "every" && (
                <label className="block">
                  <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "عدد الصفحات في كل ملف" : "Pages per file"}</span>
                  <input type="number" min={1} max={file.pageCount} value={everyN} onChange={(e) => setEveryN(Math.max(1, Number(e.target.value) || 1))} className="mt-2 w-40 rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm outline-none" />
                </label>
              )}

              {mode === "each" && (
                <p className="text-sm text-[var(--fg-muted)]">{isAr ? `سيتم إنشاء ${file.pageCount} ملف PDF (ملف لكل صفحة).` : `This will create ${file.pageCount} PDF files (one per page).`}</p>
              )}

              {previewRanges && (
                <p className="text-sm text-[var(--fg-muted)]">
                  {isAr ? `الناتج: ${previewRanges.length} ملف` : `Output: ${previewRanges.length} ${previewRanges.length === 1 ? "file" : "files"}`}
                  {previewRanges.length > 1 ? (isAr ? " (سيتم تنزيلها كملف ZIP)." : " (downloaded as a ZIP).") : "."}
                </p>
              )}
            </div>
          )}

          {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "ملخص" : "Summary"}</h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "الملف" : "File"}</dt><dd className="font-medium text-[var(--fg)] truncate max-w-[180px]">{file?.name ?? "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "الصفحات" : "Pages"}</dt><dd className="font-medium text-[var(--fg)]">{file?.pageCount ?? "—"}</dd></div>
            <div className="flex justify-between gap-4"><dt className="text-[var(--fg-muted)]">{isAr ? "ملفات ناتجة" : "Output files"}</dt><dd className="font-medium text-[var(--fg)]">{previewRanges?.length ?? "—"}</dd></div>
          </dl>
          {progress && <div className="mt-5"><ProgressBar value={progress.value} label={progress.label} /></div>}
          <div className="mt-6 space-y-3">
            <button type="button" onClick={handleSplit} disabled={!file || busy} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:cursor-not-allowed disabled:opacity-50">{busy ? (isAr ? "جارٍ التقسيم..." : "Splitting...") : (isAr ? "تقسيم وتنزيل" : "Split & download")}</button>
            <button type="button" onClick={() => { setFile(null); setError(null); setProgress(null); }} disabled={busy || !file} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
          </div>
          <p className="mt-4 text-xs leading-5 text-[var(--fg-muted)]">{isAr ? "ملفاتك لا تغادر هذا الكمبيوتر أبداً." : "Your files never leave this computer."}</p>
        </div>
      </div>
    </div>
  );
}
