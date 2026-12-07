import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { RotateCcw, RotateCw, Trash2, Download, Undo2, Redo2 } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import PageThumb from "../../components/PageThumb";
import { readFileAsArrayBuffer, downloadBlob, makeId } from "../../lib/files";
import { organizePdf } from "../../core/organize";
import { countPdfPages } from "../../core/merge";

interface PageItem {
  id: string;
  sourceIndex: number; // 0-based in original PDF
  rotation: number; // degrees
}

function SortableThumb({
  item,
  pageNumber,
  bytes,
  selected,
  onToggle,
  onRotateLeft,
  onRotateRight,
  onDelete,
}: {
  item: PageItem;
  pageNumber: number; // display 1-based in current order
  bytes: ArrayBuffer;
  selected: boolean;
  onToggle: () => void;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onDelete: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group rounded-xl border bg-[var(--surface)] p-2 ${selected ? "border-[var(--signal)] ring-1 ring-[var(--signal)]" : "border-[var(--line)]"} ${isDragging ? "z-10 shadow-lg opacity-80" : ""}`}
    >
      <div className="flex items-center justify-between gap-2 pb-2">
        <button type="button" className="cursor-grab touch-none rounded px-1 py-0.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--surface-2)] active:cursor-grabbing" {...attributes} {...listeners} aria-label="Drag page">
          ⋮⋮
        </button>
        <label className="flex items-center gap-2 text-xs text-[var(--fg-muted)]">
          <input type="checkbox" checked={selected} onChange={onToggle} className="h-3.5 w-3.5 accent-[#E5383B]" aria-label={`Select page ${pageNumber}`} />
          <span>{pageNumber}</span>
        </label>
      </div>
      <div className="overflow-hidden rounded-lg border border-[var(--line)] bg-white" onClick={onToggle} role="button" tabIndex={0} onKeyDown={(e)=>{if(e.key==='Enter'||e.key===' ') {e.preventDefault(); onToggle();}}}>
        <PageThumb bytes={bytes} pageNumber={item.sourceIndex + 1} width={260} rotation={item.rotation} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-1">
        <div className="flex items-center gap-1">
          <button type="button" onClick={onRotateLeft} className="rounded-md p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]" aria-label="Rotate left"><RotateCcw size={15} /></button>
          <button type="button" onClick={onRotateRight} className="rounded-md p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]" aria-label="Rotate right"><RotateCw size={15} /></button>
        </div>
        <button type="button" onClick={onDelete} className="rounded-md p-1.5 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--signal)]" aria-label="Delete page"><Trash2 size={15} /></button>
      </div>
    </div>
  );
}

export default function OrganizeTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [file, setFile] = useState<{ name: string; bytes: ArrayBuffer } | null>(null);
  const [pages, setPages] = useState<PageItem[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [history, setHistory] = useState<PageItem[][]>([]);
  const [future, setFuture] = useState<PageItem[][]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  function commit(next: PageItem[]) {
    setHistory((h) => [...h.slice(-30), pages]);
    setFuture([]);
    setPages(next);
    setSelected((sel) => new Set([...sel].filter((id) => next.some((p) => p.id === id))));
  }
  function undo() {
    setHistory((h) => {
      if (h.length === 0) return h;
      const prev = h[h.length - 1];
      setFuture((f) => [pages, ...f]);
      setPages(prev);
      return h.slice(0, -1);
    });
  }
  function redo() {
    setFuture((f) => {
      if (f.length === 0) return f;
      const next = f[0];
      setHistory((h) => [...h, pages]);
      setPages(next);
      return f.slice(1);
    });
  }

  async function handleFile(files: File[]) {
    const f = files[0];
    if (!f) return;
    setError(null); setProgress(null);
    try {
      const bytes = await readFileAsArrayBuffer(f);
      const count = await countPdfPages(bytes);
      const next: PageItem[] = Array.from({ length: count }, (_, i) => ({ id: makeId(), sourceIndex: i, rotation: 0 }));
      setFile({ name: f.name, bytes });
      setPages(next);
      setHistory([]);
      setFuture([]);
      setSelected(new Set());
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/encrypt/i.test(msg) ? (isAr ? "هذا الملف محمي بكلمة مرور." : "This PDF is password-protected.") : (isAr ? `تعذّر قراءة الملف: ${msg}` : `Could not read this PDF: ${msg}`));
    }
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = pages.findIndex((p) => p.id === active.id);
    const newIndex = pages.findIndex((p) => p.id === over.id);
    commit(arrayMove(pages, oldIndex, newIndex));
  }

  function rotateIds(ids: string[], delta: number) {
    const idSet = new Set(ids);
    commit(pages.map((p) => (idSet.has(p.id) ? { ...p, rotation: (p.rotation + delta + 360) % 360 } : p)));
  }
  function deleteIds(ids: string[]) {
    const idSet = new Set(ids);
    const next = pages.filter((p) => !idSet.has(p.id));
    if (next.length === 0) { setError(isAr ? "لا يمكن حذف كل الصفحات." : "You can't delete every page."); return; }
    commit(next);
  }

  const selectedIds = useMemo(() => pages.filter((p) => selected.has(p.id)).map((p) => p.id), [pages, selected]);
  const hasSelection = selectedIds.length > 0;

  async function handleExport() {
    if (!file || pages.length === 0) return;
    setBusy(true); setError(null);
    setProgress({ value: 0, label: isAr ? "جارٍ التصدير..." : "Exporting..." });
    try {
      const out = await organizePdf(file.bytes, pages.map((p) => ({ sourceIndex: p.sourceIndex, rotation: p.rotation })), (c, t) => {
        setProgress({ value: Math.round((c / t) * 100), label: isAr ? `تصدير ${c}/${t}` : `Exporting ${c}/${t}` });
      });
      const base = file.name.replace(/\.pdf$/i, "") || "document";
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), `${base}-organized.pdf`);
      setProgress({ value: 100, label: isAr ? "تم التصدير." : "Export complete." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(isAr ? `فشل التصدير: ${msg}` : `Export failed: ${msg}`);
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "تنظيم" : "Organize"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "نظّم صفحات PDF" : "Organize pages"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "اسحب لإعادة الترتيب، دوّر، احذف، ثم صدّر." : "Drag to reorder, rotate, delete, then export."}</p>
      </div>

      {!file ? (
        <DropZone accept="application/pdf,.pdf" title={isAr ? "أفلت ملف PDF هنا" : "Drop a PDF here"} subtitle={isAr ? "ستظهر صفحات الملف كصور مصغّرة." : "You'll see page thumbnails you can rearrange."} buttonLabel={isAr ? "اختر ملفاً" : "Choose file"} onFiles={handleFile} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={undo} disabled={history.length === 0 || busy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-40"><Undo2 size={16} />{isAr ? "تراجع" : "Undo"}</button>
              <button type="button" onClick={redo} disabled={future.length === 0 || busy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-40"><Redo2 size={16} />{isAr ? "إعادة" : "Redo"}</button>
              <span className="mx-1 hidden h-5 w-px bg-[var(--line)] sm:block" />
              <button type="button" onClick={() => rotateIds(hasSelection ? selectedIds : pages.map(p=>p.id), -90)} disabled={busy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-40"><RotateCcw size={16} />{isAr ? "تدوير لليسار" : "Rotate left"}</button>
              <button type="button" onClick={() => rotateIds(hasSelection ? selectedIds : pages.map(p=>p.id), 90)} disabled={busy} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-40"><RotateCw size={16} />{isAr ? "تدوير لليمين" : "Rotate right"}</button>
              <button type="button" onClick={() => deleteIds(hasSelection ? selectedIds : [])} disabled={busy || !hasSelection} className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--signal)] hover:bg-[var(--surface-2)] disabled:opacity-40"><Trash2 size={16} />{isAr ? "حذف المحدد" : "Delete selected"}</button>
            </div>
            <div className="flex items-center gap-3">
              <p className="text-sm text-[var(--fg-muted)]">{pages.length} {isAr ? "صفحة" : (pages.length === 1 ? "page" : "pages")}{hasSelection ? (isAr ? ` · ${selectedIds.length} محدد` : ` · ${selectedIds.length} selected`) : ""}</p>
              <button type="button" onClick={handleExport} disabled={busy || pages.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-[var(--signal)] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50"><Download size={16} />{busy ? (isAr ? "جارٍ التصدير..." : "Exporting...") : (isAr ? "تصدير PDF" : "Export PDF")}</button>
            </div>
          </div>

          {progress && <ProgressBar value={progress.value} label={progress.label} />}
          {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}

          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={pages.map((p) => p.id)} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {pages.map((p, idx) => (
                  <SortableThumb
                    key={p.id}
                    item={p}
                    pageNumber={idx + 1}
                    bytes={file.bytes}
                    selected={selected.has(p.id)}
                    onToggle={() => setSelected((s) => { const n = new Set(s); if (n.has(p.id)) n.delete(p.id); else n.add(p.id); return n; })}
                    onRotateLeft={() => rotateIds([p.id], -90)}
                    onRotateRight={() => rotateIds([p.id], 90)}
                    onDelete={() => deleteIds([p.id])}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setSelected(new Set(pages.map(p=>p.id)))} className="text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-2">{isAr ? "تحديد الكل" : "Select all"}</button>
            <button type="button" onClick={() => setSelected(new Set())} className="text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-2">{isAr ? "إلغاء التحديد" : "Clear selection"}</button>
            <button type="button" onClick={() => { setFile(null); setPages([]); setSelected(new Set()); setHistory([]); setFuture([]); setProgress(null); setError(null); }} className="ms-auto text-sm text-[var(--fg-muted)] hover:text-[var(--fg)] underline underline-offset-2">{isAr ? "ملف آخر" : "Choose another file"}</button>
          </div>
        </div>
      )}
    </div>
  );
}
