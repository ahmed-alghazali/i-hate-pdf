import { useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob } from "../../lib/files";
import { readMetadata, cleanMetadata, type PdfMetadata } from "../../core/metadata";

export default function MetadataTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer } | null>(null);
  const [meta, setMeta] = useState<PdfMetadata | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cleaned, setCleaned] = useState(false);

  async function handleFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null);
    setCleaned(false);
    setProgress(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const m = await readMetadata(bytes);
      setFile({ name: f.name, bytes });
      setMeta(m);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg)
        ? (isAr ? "هذا الملف محمي بكلمة مرور ولا يمكن فتحه." : "This PDF is password-protected and can't be opened.")
        : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  async function handleClean() {
    if (!file) return;
    setBusy(true);
    setError(null);
    setProgress(10);
    try {
      const out = await cleanMetadata(file.bytes);
      setProgress(90);
      const base = file.name.replace(/\.pdf$/i, "");
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-clean.pdf`);
      setMeta({ title: "", author: "", subject: "", keywords: "", creator: "I Hate PDF", producer: "I Hate PDF", creationDate: "", modificationDate: "" });
      setCleaned(true);
      setProgress(100);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل التنظيف: ${msg}` : `Failed to clean metadata: ${msg}`);
    } finally {
      setBusy(false);
    }
  }

  const fields: { key: keyof PdfMetadata; label: string }[] = [
    { key: "title", label: isAr ? "العنوان" : "Title" },
    { key: "author", label: isAr ? "المؤلف" : "Author" },
    { key: "subject", label: isAr ? "الموضوع" : "Subject" },
    { key: "keywords", label: isAr ? "الكلمات المفتاحية" : "Keywords" },
    { key: "creator", label: isAr ? "المنشئ" : "Creator" },
    { key: "producer", label: isAr ? "المنتِج" : "Producer" },
    { key: "creationDate", label: isAr ? "تاريخ الإنشاء" : "Created" },
    { key: "modificationDate", label: isAr ? "تاريخ التعديل" : "Modified" },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "تنظيف البيانات" : "Clean metadata"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">
          {isAr ? "أزل البيانات المخفية" : "Remove hidden metadata"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">
          {isAr ? "اعرض بيانات المؤلف والعنوان وغيرها، ثم أزلها بنقرة واحدة." : "See author, title, creator, and other hidden details — then remove them in one click."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone
            accept="application/pdf,.pdf"
            title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"}
            subtitle={isAr ? "سيتم عرض بياناته المخفية." : "We'll show its hidden metadata."}
            buttonLabel={isAr ? "اختر ملفاً" : "Choose file"}
            onFiles={handleFile}
            compact={!!file}
          />

          {meta && (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] overflow-hidden">
              <div className="border-b border-[var(--line)] px-5 py-4">
                <h2 className="font-display text-lg font-bold text-[var(--fg)]">
                  {isAr ? "البيانات الحالية" : "Current metadata"}
                </h2>
                {file && <p className="mt-1 text-sm text-[var(--fg-muted)] truncate">{file.name}</p>}
              </div>
              <dl className="divide-y divide-[var(--line)]">
                {fields.map(({ key, label }) => (
                  <div key={key} className="grid grid-cols-[140px_1fr] gap-4 px-5 py-3 text-sm sm:grid-cols-[180px_1fr]">
                    <dt className="text-[var(--fg-muted)]">{label}</dt>
                    <dd className={`min-w-0 break-words ${meta[key] ? "text-[var(--fg)]" : "text-[var(--fg-muted)] italic"}`}>
                      {meta[key] || (isAr ? "فارغ" : "Empty")}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {cleaned && (
            <div className="rounded-xl border border-[#bfe3d1] bg-[#f2fbf7] px-4 py-3 text-sm text-[#1f6a4a] dark:border-[#2a5a44] dark:bg-[#162822] dark:text-[#9dd9bf]">
              {isAr ? "تم تنظيف البيانات وتنزيل الملف." : "Metadata cleaned and file downloaded."}
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">
              {error}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold tracking-tight text-[var(--fg)]">{isAr ? "إجراء" : "Action"}</h2>
          <p className="mt-3 text-sm leading-6 text-[var(--fg-muted)]">
            {isAr
              ? "سيتم إزالة العنوان والمؤلف والموضوع والكلمات المفتاحية والمنشئ والمنتِج والتواريخ."
              : "This removes title, author, subject, keywords, creator, producer, and dates."}
          </p>
          {progress !== null && <div className="mt-4"><ProgressBar value={progress} label={busy ? (isAr ? "جارٍ التنظيف..." : "Cleaning...") : undefined} /></div>}
          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={handleClean}
              disabled={!file || busy}
              className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (isAr ? "جارٍ التنظيف..." : "Cleaning...") : (isAr ? "إزالة البيانات وتنزيل" : "Remove metadata & download")}
            </button>
            <button
              type="button"
              onClick={() => { setFile(null); setMeta(null); setError(null); setProgress(null); setCleaned(false); }}
              disabled={busy || !file}
              className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isAr ? "البدء من جديد" : "Start over"}
            </button>
          </div>
          <p className="mt-4 text-xs leading-5 text-[var(--fg-muted)]">{isAr ? "ملفاتك لا تغادر هذا الكمبيوتر أبداً." : "Your files never leave this computer."}</p>
        </div>
      </div>
    </div>
  );
}
