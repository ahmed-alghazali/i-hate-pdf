import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Download, Printer } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { downloadBlob, readFileAsArrayBuffer } from "../../lib/files";
import { docxToHtml } from "../../core/word-to-html";
import { htmlToImagePdf, printableDocument } from "../../lib/html-to-pdf";

const DOCX_ACCEPT = ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document";

export default function WordToPdfTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [doc, setDoc] = useState<{ name: string; html: string; warnings: string[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);

  const baseName = (doc?.name ?? "document").replace(/\.docx$/i, "") || "document";

  async function handleFiles(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null); setProgress(null); setDoc(null);
    if (/\.doc$/i.test(f.name)) {
      setError(isAr ? "صيغة .doc القديمة غير مدعومة. افتح الملف في Word واحفظه بصيغة docx." : "The old .doc format isn't supported. Open it in Word and save it as .docx first.");
      return;
    }
    setBusy(true);
    try {
      const { html, warnings } = await docxToHtml(await readFileAsArrayBuffer(f));
      setDoc({ name: f.name, html, warnings });
    } catch {
      setError(isAr ? "تعذّر قراءة هذا الملف. هل هو ملف Word بصيغة docx؟" : "Could not read this file. Is it a Word .docx document?");
    } finally {
      setBusy(false);
    }
  }

  async function handleDownload() {
    if (!doc) return;
    setBusy(true); setError(null);
    try {
      const { bytes } = await htmlToImagePdf(doc.html, (done, total) =>
        setProgress({ value: Math.round((done / total) * 100), label: isAr ? `إنشاء الصفحة ${done}/${total}` : `Rendering page ${done}/${total}` }),
      );
      downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${baseName}.pdf`);
      setProgress({ value: 100, label: isAr ? "تم تنزيل ملف PDF." : "PDF downloaded." });
    } catch (e) {
      setError((isAr ? "فشل إنشاء PDF: " : "Could not create the PDF: ") + (e instanceof Error ? e.message : String(e)));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  function handlePrint() {
    const w = frameRef.current?.contentWindow;
    if (!w) return;
    w.focus();
    w.print();
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "Word إلى PDF" : "Word to PDF"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "حوّل مستند Word إلى PDF" : "Convert Word to PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "افتح ملف docx، راجعه، ثم نزّله كملف PDF أو احفظه عبر الطباعة." : "Open a .docx, check the preview, then download it as a PDF or save it through Print."}</p>
      </div>

      {!doc ? (
        <>
          <DropZone accept={DOCX_ACCEPT} title={isAr ? "أفلت ملف Word هنا" : "Drop a Word file here"} subtitle={isAr ? "ملفات docx فقط." : ".docx files only."} buttonLabel={isAr ? "اختر ملف Word" : "Choose Word file"} onFiles={handleFiles} />
          {busy && <p className="mt-4 text-sm text-[var(--fg-muted)]">{isAr ? "جارٍ القراءة..." : "Reading..."}</p>}
          {error && <div className="mt-5 rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4">
            <iframe
              ref={frameRef}
              title={isAr ? "معاينة المستند" : "Document preview"}
              srcDoc={printableDocument(doc.html, baseName)}
              sandbox="allow-same-origin allow-modals"
              className="h-[72vh] w-full rounded-lg bg-white shadow-sm ring-1 ring-[var(--line)]"
            />
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
              <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "حفظ كملف PDF" : "Save as PDF"}</h2>
              <p className="mt-1 truncate text-sm text-[var(--fg-muted)]">{doc.name}</p>
              {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
              <div className="mt-5 space-y-3">
                <button type="button" onClick={handleDownload} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">
                  <Download size={16} />{busy ? (isAr ? "جارٍ الإنشاء..." : "Creating...") : (isAr ? "تنزيل PDF" : "Download PDF")}
                </button>
                <button type="button" onClick={handlePrint} disabled={busy} className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">
                  <Printer size={16} />{isAr ? "طباعة / حفظ كـ PDF" : "Print / Save as PDF"}
                </button>
                <button type="button" onClick={() => { setDoc(null); setProgress(null); setError(null); }} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl px-4 py-2 text-sm text-[var(--fg-muted)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
              </div>
              <div className="mt-5 space-y-2 text-xs leading-5 text-[var(--fg-muted)]">
                <p><strong className="text-[var(--fg)]">{isAr ? "تنزيل PDF:" : "Download PDF:"}</strong> {isAr ? "بنقرة واحدة. الصفحات تُحفظ كصور، فلا يمكن تحديد النص." : "one click. Pages are saved as images, so the text can't be selected or searched."}</p>
                <p><strong className="text-[var(--fg)]">{isAr ? "طباعة / حفظ كـ PDF:" : "Print / Save as PDF:"}</strong> {isAr ? "اختر «حفظ كـ PDF» في نافذة الطباعة للحصول على نص قابل للتحديد وأفضل جودة." : "choose “Save as PDF” in the print dialog for selectable text and the sharpest result."}</p>
                <p>{isAr ? "التنسيق تقريبي: العناوين والخط العريض والقوائم والجداول والصور محفوظة، لكن المسافات الدقيقة والرؤوس والتذييلات قد تختلف عن Word." : "Layout is approximate: headings, bold, lists, tables and images are kept; exact spacing, headers and footers may differ from Word."}</p>
              </div>
            </div>
            {doc.warnings.length > 0 && (
              <details className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 text-xs text-[var(--fg-muted)]">
                <summary className="cursor-pointer font-medium text-[var(--fg)]">{isAr ? `ملاحظات التحويل (${doc.warnings.length})` : `Conversion notes (${doc.warnings.length})`}</summary>
                <ul className="mt-2 list-disc space-y-1 ps-5">{doc.warnings.slice(0, 20).map((w) => <li key={w}>{w}</li>)}</ul>
              </details>
            )}
            {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
          </div>
        </div>
      )}
    </div>
  );
}
