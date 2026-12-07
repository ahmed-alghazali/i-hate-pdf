import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { PDFDocument } from "pdf-lib";
import { countPdfPages } from "../../core/merge";

type SigMode = "draw" | "type" | "upload";

function dataUrlToBytes(dataUrl: string): { bytes: Uint8Array; mime: string } {
  const [meta, b64] = dataUrl.split(",");
  const mime = /data:([^;]+)/.exec(meta)?.[1] || "image/png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, mime };
}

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
  const [applyTo, setApplyTo] = useState<"one" | "all">("one");

  // placement in normalized coords relative to displayed page (0-1)
  const [pos, setPos] = useState({ x: 0.58, y: 0.72, w: 0.28, h: 0.1 });
  const dragging = useRef<{ kind: "move" | "resize"; startX: number; startY: number; orig: typeof pos } | null>(null);
  const overlayRef = useRef<HTMLDivElement>(null);

  // drawing pad
  const drawRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const lastPt = useRef<{ x: number; y: number } | null>(null);

  async function handleFile(files: File[]) {
    const f = files[0]; if (!f) return;
    setError(null); setProgress(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, pageCount });
      setPageIndex(0);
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
          ctx.fillStyle = "#ffffff"; ctx.fillRect(0,0,canvas.width,canvas.height);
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
    ctx.clearRect(0,0,c.width,c.height);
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
  function endDraw() { drawing.current = false; lastPt.current = null; saveDrawing(); }

  function generateTyped() {
    const c = document.createElement("canvas");
    c.width = 800; c.height = 240;
    const ctx = c.getContext("2d"); if (!ctx) return;
    ctx.clearRect(0,0,c.width,c.height);
    ctx.fillStyle = "#16181D";
    ctx.font = "140px 'Caveat', cursive";
    ctx.textBaseline = "middle";
    ctx.fillText(typedName || "Signature", 30, 130);
    setSigUrl(c.toDataURL("image/png"));
  }

  async function handleSigUpload(files: File[]) {
    const f = files[0]; if (!f) return;
    const bytes = await readFileAsArrayBuffer(f);
    const dataUrl = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.readAsDataURL(new Blob([bytes], { type: f.type || "image/png" }));
    });
    setSigUrl(dataUrl);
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

  async function handleApply() {
    if (!file || !sigUrl) { setError(isAr ? "أنشئ توقيعاً أولاً." : "Create a signature first."); return; }
    setBusy(true); setError(null);
    try {
      setProgress({ value: 10, label: isAr ? "جارٍ تطبيق التوقيع..." : "Applying signature..." });
      const doc = await PDFDocument.load(file.bytes, { ignoreEncryption: false });
      // embed signature image
      const { bytes: sigBytes, mime } = dataUrlToBytes(sigUrl);
      const isPng = mime.includes("png");
      let sigImg;
      if (isPng) {
        sigImg = await doc.embedPng(sigBytes);
      } else {
        sigImg = await doc.embedJpg(sigBytes);
      }
      const pages = doc.getPages();
      const targets = applyTo === "all" ? pages.map((_, i) => i) : [pageIndex];
      for (const i of targets) {
        const page = pages[i];
        const { width, height } = page.getSize();
        const w = pos.w * width;
        const h = pos.h * height;
        const x = pos.x * width;
        // PDF y origin bottom-left
        const y = height - (pos.y * height) - h;
        page.drawImage(sigImg, { x, y, width: w, height: h });
      }
      doc.setProducer("I Hate PDF");
      const out = await doc.save();
      setProgress({ value: 100, label: isAr ? "تم التوقيع." : "Signed PDF ready." });
      const base = file.name.replace(/\.pdf$/i, "") || "document";
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-signed.pdf`);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل التوقيع: ${msg}` : `Signing failed: ${msg}`);
      setProgress(null);
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "توقيع" : "Sign"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "وقّع ملف PDF" : "Sign a PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "ارسم أو اكتب أو ارفع توقيعاً، ثم ضعه على الصفحة." : "Draw, type, or upload a signature, then place it on the page."}</p>
      </div>

      {!file ? (
        <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={isAr ? "اختر ملفاً للتوقيع." : "Choose a PDF to sign."} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} />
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
            {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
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
                <button type="button" onClick={() => { setFile(null); setSigUrl(null); setPageUrl(null); setError(null); setProgress(null); }} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
