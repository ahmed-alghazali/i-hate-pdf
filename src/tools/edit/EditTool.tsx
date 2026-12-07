import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Bold, Eraser, Italic, MousePointerClick, Type, Undo2 } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { downloadBlob, makeId, readFileAsArrayBuffer } from "../../lib/files";
import { loadPdfDocument } from "../../lib/pdfjs";
import { editableLines, type EditablePage } from "../../lib/edit-extract";
import { CSS_FONTS, renderTextImage } from "../../lib/text-image";
import { countPdfPages } from "../../core/merge";
import { isRtl } from "../../core/pdf-to-word";
import { applyEdits, flattenPages, isWinAnsi, type EditBox, type EditFont, type PageEdit, type TextStyle } from "../../core/edit";

type Mode = "edit" | "add" | "whiteout";

interface TextItem {
  id: string;
  kind: "text";
  page: number;
  x: number;
  y: number;
  w: number;
  align: "left" | "right";
  text: string;
  style: TextStyle;
  cover?: EditBox;
  /** The original line this replaces. */
  lineId?: string;
}
interface WhiteoutItem {
  id: string;
  kind: "whiteout";
  page: number;
  box: EditBox;
}
type Item = TextItem | WhiteoutItem;

const DEFAULT_STYLE: TextStyle = { size: 12, font: "sans", bold: false, italic: false, color: "#000000" };
// CSS puts the first baseline ~0.95em below the top of a 1.2 line box; PDF edits use 0.8em.
const CSS_BASELINE_SHIFT = "-0.15em";

async function renderJpeg(data: ArrayBuffer, pageIndexes: number[], scale: number) {
  const doc = await loadPdfDocument(data);
  const out = new Map<number, Uint8Array>();
  try {
    for (const i of pageIndexes) {
      const page = await doc.getPage(i + 1);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.floor(vp.width);
      canvas.height = Math.floor(vp.height);
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas not available");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
      const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Render failed"))), "image/jpeg", 0.92));
      out.set(i, new Uint8Array(await blob.arrayBuffer()));
      page.cleanup();
    }
  } finally {
    await doc.destroy();
  }
  return out;
}

export default function EditTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const t = (en: string, ar: string) => (isAr ? ar : en);

  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer; pageCount: number } | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [view, setView] = useState<{ page: number; url: string; info: EditablePage } | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [mode, setMode] = useState<Mode>("edit");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [drag, setDrag] = useState<{ start: { x: number; y: number }; box: EditBox } | null>(null);
  const [flatten, setFlatten] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  const pageRef = useRef<HTMLDivElement>(null);
  const swallowClick = useRef(false);

  async function handleFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null); setProgress(null); setItems([]); setSelectedId(null); setEditingId(null); setView(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const pageCount = await countPdfPages(bytes);
      setFile({ name: f.name, bytes, pageCount });
      setPageIndex(0);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? t("This PDF is password-protected.", "هذا الملف محمي بكلمة مرور.") : t(`Could not read this PDF: ${msg}`, `تعذّر قراءة الملف: ${msg}`));
    }
  }

  useEffect(() => {
    if (!file) return;
    let alive = true;
    (async () => {
      try {
        const doc = await loadPdfDocument(file.bytes);
        try {
          const page = await doc.getPage(pageIndex + 1);
          const info = await editableLines(page, pageIndex);
          const vp = page.getViewport({ scale: 2 });
          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(vp.width);
          canvas.height = Math.floor(vp.height);
          const ctx = canvas.getContext("2d");
          if (!ctx) return;
          ctx.fillStyle = "#fff";
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvasContext: ctx, viewport: vp, canvas }).promise;
          page.cleanup();
          if (alive) setView({ page: pageIndex, url: canvas.toDataURL("image/jpeg", 0.88), info });
        } finally {
          await doc.destroy();
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Render failed");
      }
    })();
    return () => { alive = false; };
  }, [file, pageIndex]);

  useLayoutEffect(() => {
    const el = pageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxWidth(el.clientWidth));
    ro.observe(el);
    setBoxWidth(el.clientWidth);
    return () => ro.disconnect();
  }, [view]);

  const info = view && view.page === pageIndex ? view.info : null;
  const pxPerPt = info ? boxWidth / info.width : 1;
  const pageItems = items.filter((it) => it.page === pageIndex);
  const editedLineIds = new Set(items.flatMap((it) => (it.kind === "text" && it.lineId ? [it.lineId] : [])));
  const selected = items.find((it) => it.id === selectedId) ?? null;
  const changeCount = items.length;

  function updateItem(id: string, patch: Partial<TextItem>) {
    setItems((prev) => prev.map((it) => (it.id === id && it.kind === "text" ? { ...it, ...patch } : it)));
  }
  function updateStyle(id: string, patch: Partial<TextStyle>) {
    setItems((prev) => prev.map((it) => (it.id === id && it.kind === "text" ? { ...it, style: { ...it.style, ...patch } } : it)));
  }
  function removeItem(id: string) {
    setItems((prev) => prev.filter((it) => it.id !== id));
    if (selectedId === id) setSelectedId(null);
    if (editingId === id) setEditingId(null);
  }

  function startEditing(item: TextItem) {
    setSelectedId(item.id);
    setEditingId(item.id);
    setDraftText(item.text);
  }

  function commitEditing() {
    if (!editingId) return;
    const item = items.find((it) => it.id === editingId);
    setEditingId(null);
    if (!item || item.kind !== "text") return;
    // a new text box left empty is dropped; an emptied original line stays (it deletes the line)
    if (!item.lineId && !draftText.trim()) { removeItem(item.id); return; }
    const patch: Partial<TextItem> = { text: draftText };
    if (!item.lineId) patch.align = isRtl(draftText) ? "right" : "left";
    updateItem(item.id, patch);
  }

  function cancelEditing() {
    const item = items.find((it) => it.id === editingId);
    setEditingId(null);
    if (item && item.kind === "text" && !item.lineId && !item.text.trim()) removeItem(item.id);
  }

  function editLine(lineId: string) {
    if (!info) return;
    const existing = items.find((it) => it.kind === "text" && it.lineId === lineId) as TextItem | undefined;
    if (existing) { startEditing(existing); return; }
    const line = info.lines.find((l) => l.id === lineId);
    if (!line) return;
    const item: TextItem = {
      id: makeId(),
      kind: "text",
      page: pageIndex,
      x: line.box.x,
      y: line.top,
      w: line.box.w,
      align: line.rtl ? "right" : "left",
      text: line.text,
      style: { size: line.size, font: line.font, bold: line.bold, italic: line.italic, color: "#000000" },
      cover: line.box,
      lineId,
    };
    setItems((prev) => [...prev, item]);
    startEditing(item);
  }

  function relPoint(clientX: number, clientY: number) {
    const el = pageRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (clientX - r.left) / r.width)),
      y: Math.min(1, Math.max(0, (clientY - r.top) / r.height)),
    };
  }

  function onPagePointerDown(e: React.PointerEvent) {
    swallowClick.current = false;
    if (e.target !== e.currentTarget) return;
    // a click outside the text box being edited only finishes that edit
    if (editingId) { swallowClick.current = true; commitEditing(); return; }
    const p = relPoint(e.clientX, e.clientY);
    if (!p || !info) return;
    if (mode === "whiteout") {
      (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      setDrag({ start: p, box: { x: p.x, y: p.y, w: 0, h: 0 } });
    } else if (mode === "edit") {
      setSelectedId(null);
    }
  }
  // New text is placed on click (after the browser has moved focus), so the new box keeps focus.
  function onPageClick(e: React.MouseEvent) {
    if (e.target !== e.currentTarget || mode !== "add" || swallowClick.current || editingId) return;
    const p = relPoint(e.clientX, e.clientY);
    if (!p || !info) return;
    {
      const item: TextItem = {
        id: makeId(),
        kind: "text",
        page: pageIndex,
        x: p.x,
        y: Math.max(0, p.y - (DEFAULT_STYLE.size * 0.6) / info.height),
        w: 0,
        align: "left",
        text: "",
        style: { ...(selected?.kind === "text" ? selected.style : DEFAULT_STYLE) },
      };
      setItems((prev) => [...prev, item]);
      startEditing(item);
    }
  }
  function onPagePointerMove(e: React.PointerEvent) {
    if (!drag) return;
    const p = relPoint(e.clientX, e.clientY);
    if (!p) return;
    const { start } = drag;
    setDrag({ start, box: { x: Math.min(start.x, p.x), y: Math.min(start.y, p.y), w: Math.abs(p.x - start.x), h: Math.abs(p.y - start.y) } });
  }
  function onPagePointerUp() {
    if (!drag) return;
    const { box } = drag;
    setDrag(null);
    if (box.w > 0.005 && box.h > 0.003) {
      const item: WhiteoutItem = { id: makeId(), kind: "whiteout", page: pageIndex, box };
      setItems((prev) => [...prev, item]);
      setSelectedId(item.id);
    }
  }

  function gotoPage(i: number) {
    if (editingId) commitEditing();
    setSelectedId(null);
    setPageIndex(i);
  }

  async function handleSave() {
    if (!file) return;
    if (editingId) commitEditing();
    if (items.length === 0) { setError(t("Make at least one change first.", "أجرِ تعديلًا واحدًا على الأقل أولًا.")); return; }
    setBusy(true); setError(null);
    try {
      setProgress({ value: 10, label: t("Applying changes...", "جارٍ تطبيق التعديلات...") });
      const edits: PageEdit[] = [];
      for (const it of items) {
        if (it.kind === "whiteout") { edits.push({ kind: "whiteout", page: it.page, box: it.box }); continue; }
        const edit: PageEdit = { kind: "text", page: it.page, x: it.x, y: it.y, w: it.w, align: it.align, text: it.text, style: it.style, cover: it.cover };
        if (it.text.trim() && !isWinAnsi(it.text)) edit.image = await renderTextImage(it.text, it.style, it.align === "right");
        edits.push(edit);
      }
      let out = await applyEdits(file.bytes, edits);
      if (flatten) {
        const pages = [...new Set(items.map((it) => it.page))].sort((a, b) => a - b);
        setProgress({ value: 50, label: t(`Flattening ${pages.length} page(s)...`, `تسطيح ${pages.length} صفحة...`) });
        const images = await renderJpeg(out.slice().buffer as ArrayBuffer, pages, 2);
        out = await flattenPages(out, images);
      }
      const base = file.name.replace(/\.pdf$/i, "") || "document";
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-edited.pdf`);
      setProgress({ value: 100, label: t("Edited PDF downloaded.", "تم تنزيل الملف المعدّل.") });
    } catch (e) {
      setError(t("Could not save: ", "تعذّر الحفظ: ") + (e instanceof Error ? e.message : String(e)));
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  function startOver() {
    setFile(null); setItems([]); setView(null); setSelectedId(null); setEditingId(null); setError(null); setProgress(null);
  }

  const textCss = (it: TextItem): React.CSSProperties => ({
    fontFamily: CSS_FONTS[it.style.font],
    fontSize: `${it.style.size * pxPerPt}px`,
    fontWeight: it.style.bold ? 700 : 400,
    fontStyle: it.style.italic ? "italic" : "normal",
    color: it.style.color,
    lineHeight: 1.2,
    whiteSpace: "pre",
  });
  const anchorCss = (it: TextItem): React.CSSProperties => ({
    top: `${it.y * 100}%`,
    ...(it.align === "right" ? { right: `${(1 - it.x - it.w) * 100}%` } : { left: `${it.x * 100}%` }),
    transform: `translateY(${CSS_BASELINE_SHIFT})`,
  });
  const pct = (b: EditBox): React.CSSProperties => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` });

  const modeButton = (m: Mode, icon: React.ReactNode, label: string) => (
    <button
      type="button"
      aria-pressed={mode === m}
      onClick={() => { if (editingId) commitEditing(); setMode(m); }}
      className={`inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${mode === m ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--fg-muted)] hover:bg-[var(--surface-2)]"}`}
    >
      {icon}{label}
    </button>
  );

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{t("Edit PDF", "تحرير PDF")}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{t("Edit text and content", "عدّل النص والمحتوى")}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{t("Click any line to change it, add new text anywhere, or white-out what you don't want.", "انقر على أي سطر لتعديله، أو أضف نصًا جديدًا في أي مكان، أو غطِّ ما لا تريده باللون الأبيض.")}</p>
      </div>

      {!file ? (
        <>
          <DropZone accept="application/pdf,.pdf" title={t("Drop a PDF here", "أفلت ملف PDF هنا")} subtitle={t("Choose a PDF to edit.", "اختر ملفًا لتحريره.")} buttonLabel={t("Choose PDF to edit", "اختر ملف PDF للتحرير")} onFiles={handleFile} />
          {error && <div className="mt-5 rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
              <div role="group" aria-label={t("Editing mode", "وضع التحرير")} className="flex flex-wrap items-center gap-1">
                {modeButton("edit", <MousePointerClick size={15} />, t("Edit text", "تعديل النص"))}
                {modeButton("add", <Type size={15} />, t("Add text", "إضافة نص"))}
                {modeButton("whiteout", <Eraser size={15} />, t("White-out", "تغطية بالأبيض"))}
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => gotoPage(Math.max(0, pageIndex - 1))} disabled={pageIndex === 0} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{t("Prev", "السابق")}</button>
                <span className="text-sm text-[var(--fg-muted)]">{t(`Page ${pageIndex + 1} of ${file.pageCount}`, `صفحة ${pageIndex + 1} من ${file.pageCount}`)}</span>
                <button type="button" onClick={() => gotoPage(Math.min(file.pageCount - 1, pageIndex + 1))} disabled={pageIndex >= file.pageCount - 1} className="rounded-lg border border-[var(--line)] px-3 py-2 text-sm disabled:opacity-40">{t("Next", "التالي")}</button>
              </div>
            </div>

            <div className="overflow-auto rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4">
              <div className="mx-auto w-full max-w-[820px]">
                <div
                  ref={pageRef}
                  dir="ltr"
                  data-testid="edit-page"
                  className={`relative select-none touch-none bg-white shadow-sm ring-1 ring-[var(--line)] ${mode === "add" ? "cursor-text" : mode === "whiteout" ? "cursor-crosshair" : ""}`}
                  style={{ aspectRatio: info ? `${info.width} / ${info.height}` : "1 / 1.414" }}
                  onPointerDown={onPagePointerDown}
                  onPointerMove={onPagePointerMove}
                  onPointerUp={onPagePointerUp}
                  onClick={onPageClick}
                >
                  {view && info ? (
                    <img src={view.url} alt={t(`Page ${pageIndex + 1}`, `صفحة ${pageIndex + 1}`)} className="pointer-events-none block h-full w-full" draggable={false} />
                  ) : (
                    <div className="flex h-full items-center justify-center p-10 text-sm text-[var(--fg-muted)]">{t("Loading page...", "جارٍ تحميل الصفحة...")}</div>
                  )}

                  {info && mode === "edit" && info.lines.filter((l) => !editedLineIds.has(l.id)).map((l) => (
                    <button
                      key={l.id}
                      type="button"
                      aria-label={t(`Edit line: ${l.text}`, `تعديل السطر: ${l.text}`)}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => editLine(l.id)}
                      className="absolute rounded-[2px] outline-1 outline-transparent hover:bg-[rgba(37,99,235,0.08)] hover:outline hover:outline-[rgba(37,99,235,0.6)] focus-visible:outline focus-visible:outline-[var(--signal)]"
                      style={pct(l.box)}
                    />
                  ))}

                  {info && pageItems.map((it) => {
                    if (it.kind === "whiteout") {
                      return (
                        <div
                          key={it.id}
                          role="button"
                          tabIndex={0}
                          aria-label={t("White-out box", "مربع تغطية")}
                          onPointerDown={(e) => { e.stopPropagation(); setSelectedId(it.id); }}
                          className={`absolute bg-white ${selectedId === it.id ? "outline outline-2 outline-[var(--signal)]" : "outline outline-1 outline-dashed outline-[rgba(0,0,0,0.25)]"}`}
                          style={pct(it.box)}
                        />
                      );
                    }
                    const isEditing = editingId === it.id;
                    return (
                      <div key={it.id}>
                        {it.cover && <div className="pointer-events-none absolute bg-white" style={pct(it.cover)} />}
                        {isEditing ? (
                          <textarea
                            autoFocus
                            aria-label={t("Text", "النص")}
                            dir="auto"
                            value={draftText}
                            rows={Math.max(1, draftText.split("\n").length)}
                            onPointerDown={(e) => e.stopPropagation()}
                            onChange={(e) => setDraftText(e.target.value)}
                            onBlur={commitEditing}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); commitEditing(); }
                              if (e.key === "Escape") { e.preventDefault(); cancelEditing(); }
                            }}
                            className="absolute z-10 m-0 resize-none overflow-hidden border-0 bg-[rgba(255,255,255,0.96)] p-0 outline outline-2 outline-[var(--signal)]"
                            style={{ ...anchorCss(it), ...textCss(it), minWidth: `${Math.max(it.w * boxWidth, 40)}px`, width: `${Math.max(it.w * boxWidth, (Math.max(...draftText.split("\n").map((l) => l.length), 1) + 2) * it.style.size * pxPerPt * 0.55)}px` }}
                          />
                        ) : (
                          <div
                            role="button"
                            tabIndex={0}
                            dir="auto"
                            data-testid="edit-text-item"
                            onPointerDown={(e) => e.stopPropagation()}
                            onClick={() => startEditing(it)}
                            onKeyDown={(e) => { if (e.key === "Enter") startEditing(it); }}
                            className={`absolute cursor-text ${selectedId === it.id ? "outline outline-1 outline-[var(--signal)]" : "hover:outline hover:outline-1 hover:outline-[rgba(37,99,235,0.6)]"}`}
                            style={{ ...anchorCss(it), ...textCss(it), minWidth: "4px", minHeight: `${it.style.size * pxPerPt}px` }}
                          >
                            {it.text}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {drag && <div className="pointer-events-none absolute bg-white outline outline-1 outline-dashed outline-[var(--signal)]" style={pct(drag.box)} />}
                </div>
              </div>
            </div>
            {info && info.lines.length === 0 && mode === "edit" && (
              <p className="text-sm text-[var(--fg-muted)]">{t("No editable text found on this page (it may be a scan). You can still add text and white-out areas.", "لا يوجد نص قابل للتعديل في هذه الصفحة (قد تكون صورة ممسوحة). لا يزال بإمكانك إضافة نص وتغطية المناطق.")}</p>
            )}
            {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
          </div>

          <div className="space-y-4">
            {selected?.kind === "text" && (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
                <h2 className="font-display text-lg font-bold text-[var(--fg)]">{t("Text style", "تنسيق النص")}</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
                  <label className="flex flex-col gap-1 text-[var(--fg-muted)]">
                    {t("Size", "الحجم")}
                    <input type="number" min={4} max={144} step={0.5} value={selected.style.size} onChange={(e) => updateStyle(selected.id, { size: Math.min(144, Math.max(4, Number(e.target.value) || 12)) })} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1.5 text-[var(--fg)]" />
                  </label>
                  <label className="flex flex-col gap-1 text-[var(--fg-muted)]">
                    {t("Font", "الخط")}
                    <select value={selected.style.font} onChange={(e) => updateStyle(selected.id, { font: e.target.value as EditFont })} className="rounded-lg border border-[var(--line)] bg-[var(--surface)] px-2 py-1.5 text-[var(--fg)]">
                      <option value="sans">{t("Sans (Helvetica)", "بدون زوائد")}</option>
                      <option value="serif">{t("Serif (Times)", "بزوائد")}</option>
                      <option value="mono">{t("Mono (Courier)", "أحادي المسافة")}</option>
                    </select>
                  </label>
                  <div className="col-span-2 flex items-center gap-2">
                    <button type="button" aria-pressed={selected.style.bold} aria-label={t("Bold", "عريض")} onClick={() => updateStyle(selected.id, { bold: !selected.style.bold })} className={`rounded-lg border border-[var(--line)] p-2 ${selected.style.bold ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--fg)]"}`}><Bold size={15} /></button>
                    <button type="button" aria-pressed={selected.style.italic} aria-label={t("Italic", "مائل")} onClick={() => updateStyle(selected.id, { italic: !selected.style.italic })} className={`rounded-lg border border-[var(--line)] p-2 ${selected.style.italic ? "bg-[var(--fg)] text-[var(--bg)]" : "text-[var(--fg)]"}`}><Italic size={15} /></button>
                    <label className="ms-auto flex items-center gap-2 text-[var(--fg-muted)]">
                      {t("Color", "اللون")}
                      <input type="color" value={selected.style.color} onChange={(e) => updateStyle(selected.id, { color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-[var(--line)] bg-transparent" />
                    </label>
                  </div>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
              <h2 className="font-display text-lg font-bold text-[var(--fg)]">{t("Save edited PDF", "حفظ الملف المعدّل")}</h2>
              <p className="mt-1 truncate text-sm text-[var(--fg-muted)]">{file.name}</p>
              <dl className="mt-4 space-y-2 text-sm">
                <div className="flex justify-between"><dt className="text-[var(--fg-muted)]">{t("Changes", "التعديلات")}</dt><dd className="font-medium text-[var(--fg)]" data-testid="edit-count">{changeCount}</dd></div>
              </dl>
              {selected && (
                <button type="button" onClick={() => removeItem(selected.id)} className="mt-3 inline-flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-[var(--fg-muted)] hover:bg-[var(--surface-2)]">
                  <Undo2 size={14} />{selected.kind === "text" && selected.lineId ? t("Restore original line", "استعادة السطر الأصلي") : t("Remove selected", "إزالة المحدد")}
                </button>
              )}
              <label className="mt-4 flex items-start gap-2 text-sm text-[var(--fg)]">
                <input type="checkbox" checked={flatten} onChange={(e) => setFlatten(e.target.checked)} className="mt-1" />
                <span>{t("Flatten edited pages", "تسطيح الصفحات المعدّلة")}<span className="block text-xs text-[var(--fg-muted)]">{t("Permanently removes the old text under your changes. Those pages become images.", "يحذف النص القديم تحت تعديلاتك نهائيًا. تصبح تلك الصفحات صورًا.")}</span></span>
              </label>
              {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
              <div className="mt-5 space-y-3">
                <button type="button" onClick={handleSave} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50">{busy ? t("Saving...", "جارٍ الحفظ...") : t("Save & download", "حفظ وتنزيل")}</button>
                <button type="button" onClick={startOver} disabled={busy} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{t("Start over", "البدء من جديد")}</button>
              </div>
              <div className="mt-5 space-y-2 text-xs leading-5 text-[var(--fg-muted)]">
                <p>{t("Edited lines are redrawn with a standard font (Helvetica, Times or Courier) that may look slightly different from the original.", "تُعاد كتابة الأسطر المعدّلة بخط قياسي (Helvetica أو Times أو Courier) قد يختلف قليلًا عن الأصل.")}</p>
                <p>{t("Arabic and other scripts are placed as a sharp image of the text.", "يُضاف النص العربي واللغات الأخرى كصورة واضحة للنص.")}</p>
                <p>{t("Without flattening, the original text stays in the file under a white box and can still be copied or found by search.", "بدون التسطيح، يبقى النص الأصلي في الملف تحت مربع أبيض ويمكن نسخه أو البحث عنه.")}</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
