import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Trash2, ImagePlus } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { readFileAsArrayBuffer, downloadBlob, makeId, formatBytes } from "../../lib/files";
import { imagesToPdf, type PageSizeMode } from "../../core/images-to-pdf";

interface ImgItem { id: string; name: string; size: number; bytes: ArrayBuffer; mime: string; url: string; }

function SortableImg({ item, onRemove }: { item: ImgItem; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style} className={`group relative rounded-xl border border-[var(--line)] bg-[var(--surface)] p-2 ${isDragging ? "z-10 shadow-lg opacity-80" : ""}`}>
      <div className="aspect-[4/5] overflow-hidden rounded-lg bg-[var(--surface-2)]">
        <img src={item.url} alt={item.name} className="h-full w-full object-contain" draggable={false} />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <button type="button" className="cursor-grab touch-none rounded px-1 py-0.5 text-xs text-[var(--fg-muted)] hover:bg-[var(--surface-2)] active:cursor-grabbing" {...attributes} {...listeners} aria-label="Drag to reorder">⋮⋮</button>
        <p className="min-w-0 flex-1 truncate text-xs text-[var(--fg-muted)]">{item.name}</p>
        <button type="button" onClick={onRemove} className="rounded-md p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--signal)]" aria-label="Remove image"><Trash2 size={14} /></button>
      </div>
    </div>
  );
}

export default function ImagesToPdfTool() {
  const { i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [items, setItems] = useState<ImgItem[]>([]);
  const [pageSize, setPageSize] = useState<PageSizeMode>("a4");
  const [marginMm, setMarginMm] = useState(10);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  async function addFiles(files: File[]) {
    setError(null);
    const imgs = files.filter((f) => /image\/(jpeg|png)/.test(f.type) || /\.(jpe?g|png)$/i.test(f.name));
    if (imgs.length === 0) { setError(isAr ? "يرجى اختيار صور JPG أو PNG." : "Please choose JPG or PNG images."); return; }
    const next: ImgItem[] = [];
    for (const f of imgs) {
      const bytes = await readFileAsArrayBuffer(f);
      const url = URL.createObjectURL(new Blob([bytes], { type: f.type || "image/jpeg" }));
      next.push({ id: makeId(), name: f.name, size: f.size, bytes, mime: f.type, url });
    }
    setItems((prev) => [...prev, ...next]);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setItems((prev) => { const o = prev.findIndex(i=>i.id===active.id); const n = prev.findIndex(i=>i.id===over.id); return arrayMove(prev, o, n); });
  }

  function remove(id: string) {
    setItems((prev) => { const it = prev.find(i=>i.id===id); if (it) URL.revokeObjectURL(it.url); return prev.filter(i=>i.id!==id); });
  }

  async function handleConvert() {
    if (items.length === 0) return;
    setBusy(true); setError(null);
    setProgress({ value: 0, label: isAr ? "جارٍ الإنشاء..." : "Building PDF..." });
    try {
      const out = await imagesToPdf(items.map(i => ({ name: i.name, bytes: i.bytes, mime: i.mime })), { pageSize, marginMm }, (c, t, name) => {
        setProgress({ value: Math.round((c / t) * 100), label: isAr ? `معالجة ${name || ""} (${c}/${t})` : `Processing ${name || ""} (${c}/${t})` });
      });
      downloadBlob(new Blob([out as BlobPart], { type: "application/pdf" }), "images.pdf");
      setProgress({ value: 100, label: isAr ? "تم إنشاء الملف." : "PDF created." });
    } catch (e) {
      setError((e instanceof Error ? e.message : String(e)));
      setProgress(null);
    } finally { setBusy(false); }
  }

  const totalSize = items.reduce((s, i) => s + i.size, 0);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{isAr ? "صور إلى PDF" : "Images to PDF"}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{isAr ? "حوّل الصور إلى PDF" : "Turn images into a PDF"}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{isAr ? "رتّب صور JPG وPNG، اختر حجم الصفحة، ثم نزّل ملف PDF." : "Arrange JPG and PNG images, choose a page size, then download a PDF."}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone accept="image/jpeg,image/png,.jpg,.jpeg,.png" multiple title={isAr ? "أفلت الصور هنا" : "Drop images here"} subtitle={isAr ? "JPG وPNG مدعومان." : "JPG and PNG supported."} buttonLabel={isAr ? "اختر صوراً" : "Choose images"} onFiles={addFiles} compact={items.length > 0} />
          {items.length > 0 && (
            <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
              <SortableContext items={items.map(i=>i.id)} strategy={rectSortingStrategy}>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
                  {items.map((item) => <SortableImg key={item.id} item={item} onRemove={() => remove(item.id)} />)}
                </div>
              </SortableContext>
            </DndContext>
          )}
          {error && <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">{error}</div>}
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold text-[var(--fg)]">{isAr ? "الإعدادات" : "Settings"}</h2>
          <div className="mt-4 space-y-4">
            <label className="block">
              <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "حجم الصفحة" : "Page size"}</span>
              <select value={pageSize} onChange={(e) => setPageSize(e.target.value as PageSizeMode)} className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm">
                <option value="a4">A4</option>
                <option value="letter">Letter</option>
                <option value="fit">{isAr ? "ملاءمة الصورة" : "Fit to image"}</option>
              </select>
            </label>
            <label className="block">
              <span className="text-sm font-medium text-[var(--fg)]">{isAr ? "الهامش (مم)" : "Margin (mm)"}</span>
              <input type="number" min={0} max={50} value={marginMm} onChange={(e) => setMarginMm(Math.max(0, Number(e.target.value) || 0))} className="mt-2 w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2.5 text-sm" />
            </label>
            <div className="text-sm text-[var(--fg-muted)] space-y-1">
              <p>{isAr ? "الصور" : "Images"}: <span className="text-[var(--fg)] font-medium">{items.length}</span></p>
              <p>{isAr ? "الحجم الكلي" : "Total size"}: <span className="text-[var(--fg)] font-medium">{items.length ? formatBytes(totalSize) : "—"}</span></p>
            </div>
          </div>
          {progress && <div className="mt-4"><ProgressBar value={progress.value} label={progress.label} /></div>}
          <div className="mt-6 space-y-3">
            <button type="button" onClick={handleConvert} disabled={busy || items.length === 0} className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white hover:bg-[var(--signal-dark)] disabled:opacity-50"><ImagePlus size={16} />{busy ? (isAr ? "جارٍ الإنشاء..." : "Creating...") : (isAr ? "إنشاء PDF" : "Create PDF")}</button>
            <button type="button" onClick={() => { items.forEach(i=>URL.revokeObjectURL(i.url)); setItems([]); setError(null); setProgress(null); }} disabled={busy || items.length===0} className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:opacity-50">{isAr ? "البدء من جديد" : "Start over"}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
