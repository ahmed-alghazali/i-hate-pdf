import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, readFileAsDataURL, downloadBlob } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { makeZip } from "../../lib/zip";
import { countPdfPages } from "../../core/merge";
import {
  dataUrlToBytes,
  resolveTargets,
  stampSignature,
  DEFAULT_PLACEMENT,
  type SignatureTarget,
} from "../../core/sign";
import {
  clearSavedSignature,
  loadSavedSignature,
  normalizeSignatureImage,
  storeSavedSignature,
  type SavedSignature,
} from "../../lib/saved-signature";

type SigMode = "draw" | "type" | "upload";

function signedName(name: string) {
  return `${name.replace(/\.pdf$/i, "") || "document"}-signed.pdf`;
}

const errorBox =
  "rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]";

export default function SignTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; pageCount: number } | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [pageUrl, setPageUrl] = useState<string | null>(null);
  const [pageRatio, setPageRatio] = useState(1.414);
  const [sigMode, setSigMode] = useState<SigMode>("draw");
  const [sigUrl, setSigUrl] = useState<string | null>(null);
  const [typedName, setTypedName] = useState("Your name");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [applyTo, setApplyTo] = useState<"one" | "all">("one");
  const [saved, setSaved] = useState<SavedSignature | null>(() => loadSavedSignature());
  const [instant, setInstant] = useState(true);

  // placement in normalized coords relative to displayed page (0-1)
  const [pos, setPos] = useState(DEFAULT_PLACEMENT.box);
  const dragging = useRef<{ kind: "move" | "resize"; startX: number; startY: number; orig: typeof pos } | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // drawing pad
  const drawRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);

  async function handleFile(files: File[]) {
    if (saved && instant) {
      await quickSign(files);
      return;
    }
    const f = files[0];
    if (!f) return;
    setError(null); setProgress(null); setNotice(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, pageCount });
      if (saved) {
        // Start from the remembered signature and spot.
        const target = saved.placement.target;
        setSigUrl(saved.dataUrl);
        setPos(saved.placement.box);
        setApplyTo(target === "all" ? "all" : "one");
        setPageIndex(resolveTargets(target === "all" ? "last" : target, pageCount)[0] ?? 0);
      } else {
        setPageIndex(0);
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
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
          const ctx = canvas.getContext("2d"); if (!ctx) return;
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          if (!alive) return;
          setPageUrl(canvas.toDataURL("image/jpeg", 0.85));
          setPageRatio(canvas.width / canvas.height);
          page.cleanup();
        } finally { await doc.destroy(); }
      } catch (e) { if (alive) setError(e instanceof Error ? e.message : "Render failed"); }
    })();
    return () => { alive = false; };
  }, [file, pageIndex]);

  // signature generation
  function clearDrawing() {
    const c = drawRef.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
  }
  function saveDrawing() {
    const c = drawRef.current; if (!c) return;
    setSigUrl(c.toDataURL("image/png"));
  }
  function startDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    const c = drawRef.current; if (!c) return;
    c.setPointerCapture(e.pointerId);
    drawing.current = true;
    const r = c.getBoundingClientRect();
    lastPt.current = { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
  }
  function moveDraw(e: React.PointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !lastPt.current) return;
    const c = drawRef.current; if (!c) return;
    const ctx = c.getContext("2d"); if (!ctx) return;
    const r = c.getBoundingClientRect();
    const pt = { x: (e.clientX - r.left) * (c.width / r.width), y: (e.clientY - r.top) * (c.height / r.height) };
    ctx.strokeStyle = "#16181D";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(lastPt.current.x, lastPt.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPt.current = pt;
  }
  function endDraw() {
    if (!drawing.current) return;
    drawing.current = false; lastPt.current = null; saveDrawing();
  }

  function generateTyped() {
    const c = document.createElement("canvas");
    c.width = 800; c.height = 240;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.fillStyle = "#16181D";
    ctx.font = "140px 'Caveat', cursive";
    ctx.textBaseline = "middle";
    ctx.fillText(typedName || "Signature", 30, 130);
    setSigUrl(c.toDataURL("image/png"));
  }

  async function handleSigUpload(files: File[]) {
    const f = files[0]; if (!f) return;
    setSigUrl(await readFileAsDataURL(f));
  }

  // placement drag/resize
  function point(e: React.PointerEvent) {
    const el = overlayRef.current; if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  }
  function startMove(e: React.PointerEvent) { e.preventDefault(); e.stopPropagation(); const p = point(e); if (!p) return; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); dragging.current = { kind: "move", startX: p.x, startY: p.y, orig: { ...pos } }; }
  function startResize(e: React.PointerEvent) { e.preventDefault(); e.stopPropagation(); const p = point(e); if (!p) return; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); dragging.current = { kind: "resize", startX: p.x, startY: p.y, orig: { ...pos } }; }
  function movePlace(e: React.PointerEvent) {
    const d = dragging.current; if (!d) return; const p = point(e); if (!p) return;
    const dx = p.x - d.startX; const dy = p.y - d.startY;
    if (d.kind === "move") {
      setPos({ ...d.orig, x: Math.min(1 - d.orig.w, Math.max(0, d.orig.x + dx)), y: Math.min(1 - d.orig.h, Math.max(0, d.orig.y + dy)) });
    } else {
      setPos({ ...d.orig, w: Math.max(0.05, Math.min(1 - d.orig.x, d.orig.w + dx)), h: Math.max(0.03, Math.min(1 - d.orig.y, d.orig.h + dy)) });
    }
  }
  function endPlace() { dragging.current = null; }

  function currentTarget(): SignatureTarget {
    if (applyTo === "all") return "all";
    if (!file) return "last";
    if (pageIndex === file.pageCount - 1) return "last";
    if (pageIndex === 0) return "first";
    return pageIndex;
  }

  async function handleApply() {
    if (!file || !sigUrl) { setError(isAr ? "أنشئ توقيعاً أولاً." : "Create a signature first."); return; }
    setBusy(true); setError(null);
    try {
      setProgress({ value: 10, label: isAr ? "جارٍ تطبيق التوقيع..." : "Applying signature..." });
      const placement = { box: pos, target: currentTarget() };
      const out = await stampSignature(file.bytes, dataUrlToBytes(sigUrl), placement);
      // Using the saved signature? Remember this spot for next time.
      if (saved && sigUrl === saved.dataUrl) {
        const next = { ...saved, placement };
        if (storeSavedSignature(next)) setSaved(next);
      }
      setProgress({ value: 100, label: isAr ? "تم التوقيع." : "Signed PDF ready." });
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), signedName(file.name));
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل التوقيع: ${msg}` : `Signing failed: ${msg}`);
      setProgress(null);
    } finally { setBusy(false); }
  }

  /** One click: sign every chosen PDF with the saved signature at the remembered spot. */
  async function quickSign(files: File[]) {
    if (!saved) return;
    const pdfs = files.filter((f) => /\.pdf$/i.test(f.name) || f.type === "application/pdf");
    if (pdfs.length === 0) { setError(isAr ? "اختر ملفات PDF." : "Choose PDF files."); return; }
    setBusy(true); setError(null); setNotice(null);
    const image = dataUrlToBytes(saved.dataUrl);
    const done: { name: string; data: Uint8Array }[] = [];
    const failed: string[] = [];
    try {
      for (let i = 0; i < pdfs.length; i++) {
        const f = pdfs[i];
        setProgress({ value: Math.round((i / pdfs.length) * 100), label: isAr ? `توقيع ${i + 1}/${pdfs.length}` : `Signing ${i + 1}/${pdfs.length}` });
        try {
          const bytes = await readFileAsArrayBuffer(f);
          done.push({ name: signedName(f.name), data: await stampSignature(bytes, image, saved.placement) });
        } catch {
          failed.push(f.name);
        }
      }
      if (done.length === 1) {
        downloadBlob(new Blob([done[0].data as BlobPart], { type: "application/pdf" }), done[0].name);
      } else if (done.length > 1) {
        downloadBlob(new Blob([makeZip(done) as BlobPart], { type: "application/zip" }), "signed-pdfs.zip");
      }
      setProgress(done.length ? { value: 100, label: isAr ? `تم توقيع ${done.length} ملف.` : `Signed ${done.length} file${done.length === 1 ? "" : "s"}.` } : null);
      if (failed.length) setError(isAr ? `تعذّر توقيع: ${failed.join("، ")}` : `Could not sign: ${failed.join(", ")} (password-protected or damaged?)`);
    } finally { setBusy(false); }
  }

  async function saveSignature(src: string) {
    try {
      const dataUrl = await normalizeSignatureImage(src);
      const next: SavedSignature = {
        dataUrl,
        placement: file ? { box: pos, target: currentTarget() } : saved?.placement ?? DEFAULT_PLACEMENT,
        savedAt: new Date().toISOString(),
      };
      if (!storeSavedSignature(next)) {
        setError(isAr ? "المتصفح رفض حفظ التوقيع (التخزين معطّل؟)." : "This browser refused to save the signature (site storage may be disabled).");
        return;
      }
      setSaved(next);
      setInstant(true);
      if (file) setSigUrl(dataUrl);
      setNotice(isAr ? "تم حفظ التوقيع على هذا الجهاز." : "Signature saved on this computer.");
    } catch {
      setError(isAr ? "تعذّر قراءة صورة التوقيع." : "Could not read that signature image.");
    }
  }

  async function handleSavedUpload(files: File[]) {
    const f = files[0]; if (!f) return;
    setError(null);
    await saveSignature(await readFileAsDataURL(f));
  }

  function forgetSignature() {
    clearSavedSignature();
    setSaved(null);
    setNotice(isAr ? "تم حذف التوقيع المحفوظ." : "Saved signature removed from this computer.");
  }

  const uploadSavedLabel = isAr ? "رفع توقيع PNG" : "Upload signature PNG";

  const savedCard = (
    <div className="mb-6 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      {saved ? (
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="flex h-20 w-48 shrink-0 items-center justify-center rounded-xl border border-[var(--line)] bg-white p-2">
            <img src={saved.dataUrl} alt={isAr ? "التوقيع المحفوظ" : "Saved signature"} className="max-h-full max-w-full object-contain" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "توقيعك المحفوظ" : "Your saved signature"}</h2>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">{isAr ? "محفوظ في هذا المتصفح على هذا الجهاز فقط." : "Stored in this browser on this computer only."}</p>
            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label={isAr ? "طريقة التوقيع" : "Signing mode"}>
              <button type="button" aria-pressed={instant} onClick={() => setInstant(true)} className={`rounded-lg px-3 py-2 text-sm font-medium ${instant ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "توقيع فوري" : "Sign instantly"}</button>
              <button type="button" aria-pressed={!instant} onClick={() => setInstant(false)} className={`rounded-lg px-3 py-2 text-sm font-medium ${!instant ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "تحديد المكان يدوياً" : "Place manually"}</button>
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap gap-2 sm:flex-col">
            <label className="cursor-pointer rounded-lg border border-[var(--line)] px-3 py-2 text-center text-sm text-[var(--fg)] hover:bg-[var(--surface-2)]">
              {isAr ? "استبدال" : "Replace"}
              <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={(e) => { if (e.target.files) void handleSavedUpload(Array.from(e.target.files)); e.target.value = ""; }} />
            </label>
            <button type="button" onClick={forgetSignature} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm text-[var(--signal)] hover:bg-[var(--surface-2)]">{isAr ? "حذف" : "Forget"}</button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "احفظ توقيعك مرة واحدة" : "Save your signature once"}</h2>
            <p className="mt-1 text-sm text-[var(--fg-muted)]">{isAr ? "ارفع صورة PNG لتوقيعك، وبعدها وقّع أي ملف بنقرة واحدة كلما فتحت التطبيق." : "Upload a PNG of your signature, then sign any PDF with one click every time you open the app."}</p>
          </div>
          <label className="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[var(--fg)] px-4 py-2.5 text-sm font-semibold text-[var(--bg)]">
            {uploadSavedLabel}
            <input type="file" accept="image/png,image/jpeg" aria-label={uploadSavedLabel} className="hidden" onChange={(e) => { if (e.target.files) void handleSavedUpload(Array.from(e.target.files)); e.target.value = ""; }} />
          </label>
        </div>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "توقيع" : "Sign"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "وقّع ملف PDF" : "Sign a PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "ارسم أو اكتب أو ارفع توقيعاً، ثم ضعه على الصفحة." : "Draw, type, or upload a signature, then place it on the page."}</p>
      </div>

      {!file ? (
        <>
          {savedCard}
          {saved && instant ? (
            <DropZone accept="application/pdf,.pdf" multiple title={isAr ? "أفلت ملفات PDF للتوقيع فوراً" : "Drop PDFs to sign instantly"} subtitle={isAr ? "يُوضع توقيعك المحفوظ في مكانه المعتاد ويُنزَّل الملف مباشرة." : "Your saved signature goes in its usual spot and the signed file downloads right away."} buttonLabel={isAr ? "اختر ملفات للتوقيع" : "Choose PDFs to sign"} onFiles={handleFile} />
          ) : (
            <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={isAr ? "اختر ملفاً للتوقيع." : "Choose a PDF to sign."} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} />
          )}
          {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
          {busy && !progress && <p className="mt-4 text-sm text-[var(--fg-muted)]">{isAr ? "جارٍ التوقيع..." : "Signing..."}</p>}
          {notice && <p className="mt-4 text-sm text-[var(--success)]">{notice}</p>}
          {error && <div className={`mt-4 ${errorBox}`}>{error}</div>}
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => setPageIndex((p) => Math.max(0, p - 1))} disabled={pageIndex === 0} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{isAr ? "السابق" : "Prev"}</button>
                <span className="text-sm text-[var(--fg-muted)]">{isAr ? `صفحة ${pageIndex + 1} من ${file.pageCount}` : `Page ${pageIndex + 1} of ${file.pageCount}`}</span>
                <button type="button" onClick={() => setPageIndex((p) => Math.min(file.pageCount - 1, p + 1))} disabled={pageIndex >= file.pageCount - 1} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{isAr ? "التالي" : "Next"}</button>
              </div>
              <span className="text-xs text-[var(--fg-muted)]">{isAr ? "اسحب التوقيع لوضعه" : "Drag signature to place it"}</span>
            </div>

            <div className="overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4">
              <div className="mx-auto w-full max-w-[760px]">
                <div ref={overlayRef} className="relative select-none bg-white shadow-sm ring-1 ring-[var(--line)]" style={{ aspectRatio: `${pageRatio} / 1` }} onPointerMove={movePlace} onPointerUp={endPlace} onPointerLeave={endPlace}>
                  {pageUrl ? <img src={pageUrl} alt={`Page ${pageIndex + 1}`} className="block h-full w-full pointer-events-none" draggable={false} /> : <div className="flex h-full items-center justify-center p-10 text-sm text-[var(--fg-muted)]">Loading...</div>}
                  {sigUrl && (
                    <div className="absolute cursor-move border border-[var(--signal)] bg-white/10" style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${pos.w * 100}%`, height: `${pos.h * 100}%` }} onPointerDown={startMove}>
                      <img src={sigUrl} alt="Signature" className="h-full w-full object-contain pointer-events-none" draggable={false} />
                      <div className="absolute bottom-0 end-0 h-4 w-4 cursor-nwse-resize bg-[var(--signal)]" onPointerDown={startResize} />
                    </div>
                  )}
                </div>
              </div>
            </div>
            {error && <div className={errorBox}>{error}</div>}
          </div>

          <div className="space-y-4">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
              <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "التوقيع" : "Signature"}</h2>
              <div className="mt-3 flex flex-wrap gap-2">
                {([["draw", isAr ? "رسم" : "Draw"], ["type", isAr ? "كتابة" : "Type"], ["upload", isAr ? "رفع" : "Upload"]] as const).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setSigMode(v)} className={`rounded-lg px-3 py-2 text-sm font-medium ${sigMode === v ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{l}</button>
                ))}
              </div>

              {sigMode === "draw" && (
                <div className="mt-4 space-y-2">
                  <canvas ref={drawRef} width={500} height={180} className="w-full rounded-xl border border-[var(--line)] bg-white touch-none" style={{ height: 160 }} onPointerDown={startDraw} onPointerMove={moveDraw} onPointerUp={endDraw} onPointerLeave={endDraw} />
                  <div className="flex gap-2">
                    <button type="button" onClick={clearDrawing} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm">{isAr ? "مسح" : "Clear"}</button>
                    <button type="button" onClick={saveDrawing} className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm font-medium">{isAr ? "استخدام التوقيع" : "Use signature"}</button>
                  </div>
                </div>
              )}

              {sigMode === "type" && (
                <div className="mt-4 space-y-3">
                  <input value={typedName} onChange={(e) => setTypedName(e.target.value)} className="w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-3 text-sm" placeholder={isAr ? "اكتب اسمك" : "Type your name"} />
                  <div className="rounded-xl border border-[var(--line)] bg-white px-4 py-5">
                    <p className="font-hand text-5xl text-[#16181D]">{typedName || "Signature"}</p>
                  </div>
                  <button type="button" onClick={generateTyped} className="rounded-lg bg-[var(--surface-2)] px-3 py-2 text-sm font-medium">{isAr ? "استخدام التوقيع" : "Use signature"}</button>
                </div>
              )}

              {sigMode === "upload" && (
                <div className="mt-4">
                  <input type="file" accept="image/png,image/jpeg" onChange={(e) => { if (e.target.files) void handleSigUpload(Array.from(e.target.files)); }} className="block w-full text-sm text-[var(--fg-muted)] file:mr-3 file:rounded-lg file:border-0 file:bg-[var(--surface-2)] file:px-3 file:py-2 file:text-sm file:font-medium file:text-[var(--fg)]" />
                </div>
              )}

              {sigUrl && <p className="mt-3 text-xs text-[var(--success)]">{isAr ? "تم تجهيز التوقيع. اسحبه على الصفحة." : "Signature ready. Drag it on the page."}</p>}
              {sigUrl && sigUrl !== saved?.dataUrl && (
                <button type="button" onClick={() => void saveSignature(sigUrl)} className="mt-3 rounded-lg border border-[var(--line)] px-3 py-2 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)]">{isAr ? "احفظ هذا التوقيع للمرات القادمة" : "Save this signature for next time"}</button>
              )}
              {sigUrl && sigUrl === saved?.dataUrl && <p className="mt-2 text-xs text-[var(--fg-muted)]">{isAr ? "يُستخدم توقيعك المحفوظ. سيتذكّر التطبيق المكان الذي تضعه فيه." : "Using your saved signature. The spot you place it in will be remembered."}</p>}
              {notice && <p className="mt-2 text-xs text-[var(--success)]">{notice}</p>}
            </div>

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
              <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "تطبيق" : "Apply"}</h2>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => setApplyTo("one")} className={`rounded-lg px-3 py-2 text-sm font-medium ${applyTo === "one" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "هذه الصفحة" : "This page"}</button>
                <button type="button" onClick={() => setApplyTo("all")} className={`rounded-lg px-3 py-2 text-sm font-medium ${applyTo === "all" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}>{isAr ? "كل الصفحات" : "All pages"}</button>
              </div>
              {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
              <div className="mt-5 space-y-3">
                <button type="button" onClick={handleApply} disabled={busy || !sigUrl} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">{busy ? (isAr ? "جارٍ التطبيق..." : "Applying...") : (isAr ? "تطبيق التوقيع وتنزيل" : "Apply signature & download")}</button>
                <button type="button" onClick={() => { setFile(null); setSigUrl(null); setPageUrl(null); setError(null); setProgress(null); setNotice(null); }} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
