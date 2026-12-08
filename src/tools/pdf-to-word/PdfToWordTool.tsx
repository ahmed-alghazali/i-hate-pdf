import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FileText } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { downloadBlob, formatBytes, readFileAsArrayBuffer } from "../../lib/files";
import { extractLayouts } from "../../lib/pdf-extract";
import { buildDocx, type ConvertStats } from "../../core/pdf-to-word";

const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export default function PdfToWordTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ name: string; size: number; stats: ConvertStats; blob: Blob } | null>(null);

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setBusy(true); setError(null); setResult(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      setProgress({ value: 2, label: isAr ? "قراءة الملف..." : "Reading the PDF..." });
      const layouts = await extractLayouts(bytes, (done, total) =>
        setProgress({ value: Math.round((done / total) * 90), label: isAr ? `تحليل الصفحة ${done}/${total}` : `Reading page ${done}/${total}` }),
      );
      setProgress({ value: 95, label: isAr ? "إنشاء ملف Word..." : "Building the Word document..." });
      const { bytes: docx, stats } = await buildDocx(layouts);
      const name = `${f.name.replace(/\.pdf$/i, "") || "document"}.docx`;
      const blob = new Blob([docx as BlobPart], { type: DOCX_MIME });
      downloadBlob(blob, name);
      setResult({ name, size: blob.size, stats, blob });
      setProgress({ value: 100, label: isAr ? "تم تنزيل ملف Word." : "Word document downloaded." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/password|encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر التحويل: ${msg}` : `Could not convert this PDF: ${msg}`));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "PDF إلى Word" : "PDF to Word"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "حوّل PDF إلى مستند Word" : "Convert PDF to Word"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "استخرج النص كفقرات وعناوين قابلة للتعديل في ملف Word بصيغة docx. يدعم العربية والإنجليزية." : "Turns the text into editable paragraphs and headings in a .docx file. Works with Arabic and English."}</p>
      </div>

      <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={isAr ? "سيتم تنزيل ملف Word تلقائياً." : "The Word file downloads automatically."} buttonLabel={isAr ? "اختر ملف PDF" : "Choose PDF"} onFiles={handleFiles} />

      {progress && <div className="mt-5"><ProgressBar value={progress.value} label={progress.label} /></div>}
      {error && <div className="mt-5 rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}

      {result && !busy && (
        <div className="mt-5 flex flex-col gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--signal)]"><FileText size={24} /></div>
          <div className="min-w-0 flex-1">
            <p className="truncate font-medium text-[var(--fg)]">{result.name}</p>
            <p className="text-sm text-[var(--fg-muted)]">
              {formatBytes(result.size)} · {isAr ? `${result.stats.pages} صفحة، ${result.stats.paragraphs} فقرة` : `${result.stats.pages} page${result.stats.pages === 1 ? "" : "s"}, ${result.stats.paragraphs} paragraph${result.stats.paragraphs === 1 ? "" : "s"}`}
              {result.stats.imagePages > 0 && (isAr ? ` · ${result.stats.imagePages} صفحة ممسوحة كصورة` : ` · ${result.stats.imagePages} scanned page${result.stats.imagePages === 1 ? "" : "s"} kept as image${result.stats.imagePages === 1 ? "" : "s"}`)}
            </p>
          </div>
          <button type="button" onClick={() => downloadBlob(result.blob, result.name)} className="rounded-xl border border-[var(--line)] px-4 py-2.5 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)]">{isAr ? "تنزيل مرة أخرى" : "Download again"}</button>
        </div>
      )}

      <div className="mt-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 text-sm leading-6 text-[var(--fg-muted)]">
        <p className="font-medium text-[var(--fg)]">{isAr ? "ما الذي يتم تحويله" : "What converts"}</p>
        <ul className="mt-2 list-disc space-y-1 ps-5">
          <li>{isAr ? "النص والفقرات والعناوين والخط العريض والمائل، مع اتجاه صحيح للعربية." : "Text, paragraphs, headings, bold and italic, with correct right-to-left direction for Arabic."}</li>
          <li>{isAr ? "الصفحات الممسوحة ضوئياً (بدون نص) تُضاف كصور. لا يوجد تعرّف ضوئي على الحروف." : "Scanned pages (no text layer) are added as images. There is no OCR."}</li>
          <li>{isAr ? "الجداول والأعمدة والصور داخل الصفحات النصية لا يُعاد بناؤها بدقة." : "Tables, multi-column layouts and pictures inside text pages are not rebuilt exactly."}</li>
        </ul>
      </div>
    </div>
  );
}
