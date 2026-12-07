import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import type { DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical, Trash2, FileText, Plus } from "lucide-react";
import DropZone from "../../components/DropZone";
import ProgressBar from "../../components/ProgressBar";
import { formatBytes, readFileAsArrayBuffer, downloadBlob, makeId } from "../../lib/files";
import { mergePdfs, countPdfPages } from "../../core/merge";

interface Item {
  id: string;
  name: string;
  size: number;
  bytes: ArrayBuffer;
  pageCount: number | null;
}

function SortableRow({
  item,
  onRemove,
}: {
  item: Item;
  onRemove: (id: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: item.id });
  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };
  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`flex items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 py-3 ${isDragging ? "z-10 shadow-lg opacity-90" : ""}`}
    >
      <button
        type="button"
        className="shrink-0 cursor-grab touch-none rounded-md p-1 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)] active:cursor-grabbing"
        aria-label="Drag to reorder"
        {...attributes}
        {...listeners}
      >
        <GripVertical size={18} />
      </button>
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--signal)] ring-1 ring-[var(--line)]">
        <FileText size={20} />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[var(--fg)]">{item.name}</p>
        <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
          {formatBytes(item.size)}
          {item.pageCount !== null ? ` · ${item.pageCount} ${item.pageCount === 1 ? "page" : "pages"}` : ""}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onRemove(item.id)}
        className="shrink-0 rounded-lg p-2 text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--signal)]"
        aria-label={`Remove ${item.name}`}
      >
        <Trash2 size={17} />
      </button>
    </div>
  );
}

export default function MergeTool() {
  const { t, i18n } = useTranslation();
  const isAr = i18n.language === "ar";
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ value: number; label: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const totalPages = useMemo(
    () => items.reduce((sum, i) => sum + (i.pageCount ?? 0), 0),
    [items],
  );
  const totalSize = useMemo(() => items.reduce((sum, i) => sum + i.size, 0), [items]);

  async function addFiles(files: File[]) {
    setError(null);
    const pdfs = files.filter((f) => f.type === "application/pdf" || f.name.toLowerCase().endsWith(".pdf"));
    if (pdfs.length === 0) {
      setError(isAr ? "يرجى اختيار ملفات PDF." : "Please choose PDF files.");
      return;
    }
    const next: Item[] = [];
    for (const file of pdfs) {
      try {
        const bytes = await readFileAsArrayBuffer(file);
        let pageCount: number | null = null;
        try {
          pageCount = await countPdfPages(bytes);
        } catch {
          // keep null; merge will report the real error
        }
        next.push({ id: makeId(), name: file.name, size: file.size, bytes, pageCount });
      } catch {
        setError(isAr ? `تعذّر قراءة الملف: ${file.name}` : `Could not read file: ${file.name}`);
      }
    }
    setItems((prev) => [...prev, ...next]);
  }

  function onDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    setItems((prev) => {
      const oldIndex = prev.findIndex((i) => i.id === active.id);
      const newIndex = prev.findIndex((i) => i.id === over.id);
      return arrayMove(prev, oldIndex, newIndex);
    });
  }

  async function handleMerge() {
    if (items.length < 2) {
      setError(isAr ? "أضف ملفي PDF على الأقل للدمج." : "Add at least 2 PDF files to merge.");
      return;
    }
    setBusy(true);
    setError(null);
    setProgress({ value: 0, label: isAr ? "جارٍ الدمج..." : "Merging..." });
    try {
      const merged = await mergePdfs(
        items.map((i) => ({ name: i.name, bytes: i.bytes })),
        (current, total, name) => {
          setProgress({
            value: Math.round((current / total) * 100),
            label: isAr ? `جارٍ دمج ${name || ""} (${current}/${total})` : `Merging ${name || ""} (${current}/${total})`,
          });
        },
      );
      downloadBlob(new Blob([merged as BlobPart], { type: "application/pdf" }), "merged.pdf");
      setProgress({ value: 100, label: isAr ? "تم الدمج." : "Merge complete." });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (/encrypt/i.test(msg)) {
        setError(isAr ? "أحد الملفات محمي بكلمة مرور ولا يمكن فتحه." : "One of the files is password-protected and can't be opened.");
      } else {
        setError(isAr ? `فشل الدمج: ${msg}` : `Merge failed: ${msg}`);
      }
      setProgress(null);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{t("tools.merge")}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">
          {isAr ? "ادمج ملفات PDF" : "Merge PDF files"}
        </h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">
          {isAr ? "أضف عدة ملفات، رتّبها بالسحب، ثم نزّل ملفاً واحداً." : "Add multiple PDFs, drag to reorder, then download a single file."}
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="space-y-4">
          <DropZone
            accept="application/pdf,.pdf"
            multiple
            title={isAr ? "أفلت ملفات PDF هنا" : "Drop PDF files here"}
            subtitle={isAr ? "يمكنك إضافة عدة ملفات مرة واحدة." : "You can add several files at once."}
            buttonLabel={t("app.openFiles")}
            onFiles={addFiles}
            compact={items.length > 0}
          />

          {items.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-medium text-[var(--fg)]">
                  {isAr ? `${items.length} ملفات` : `${items.length} ${items.length === 1 ? "file" : "files"}`}
                </p>
                <button
                  type="button"
                  onClick={() => { const inp = document.createElement("input"); inp.type="file"; inp.accept="application/pdf,.pdf"; inp.multiple=true; inp.onchange=()=>{ if(inp.files) void addFiles(Array.from(inp.files)); }; inp.click(); }}
                  className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"
                >
                  <Plus size={16} />
                  {isAr ? "إضافة ملفات" : "Add more"}
                </button>
              </div>
              <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
                <SortableContext items={items.map((i) => i.id)} strategy={verticalListSortingStrategy}>
                  <div className="space-y-2">
                    {items.map((item) => (
                      <SortableRow key={item.id} item={item} onRemove={(id) => setItems((prev) => prev.filter((x) => x.id !== id))} />
                    ))}
                  </div>
                </SortableContext>
              </DndContext>
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-[#f1caca] bg-[#fff5f5] px-4 py-3 text-sm text-[#a72828] dark:border-[#5a2a2a] dark:bg-[#2a1717] dark:text-[#ffb3b3]">
              {error}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <h2 className="font-display text-lg font-bold tracking-tight text-[var(--fg)]">
            {isAr ? "ملخص" : "Summary"}
          </h2>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--fg-muted)]">{isAr ? "الملفات" : "Files"}</dt>
              <dd className="font-medium text-[var(--fg)]">{items.length}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--fg-muted)]">{isAr ? "إجمالي الصفحات" : "Total pages"}</dt>
              <dd className="font-medium text-[var(--fg)]">{totalPages || "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--fg-muted)]">{isAr ? "الحجم الكلي" : "Total size"}</dt>
              <dd className="font-medium text-[var(--fg)]">{items.length ? formatBytes(totalSize) : "—"}</dd>
            </div>
            <div className="flex items-center justify-between gap-4">
              <dt className="text-[var(--fg-muted)]">{isAr ? "المخرجات" : "Output"}</dt>
              <dd className="font-medium text-[var(--fg)]">merged.pdf</dd>
            </div>
          </dl>

          {progress && (
            <div className="mt-5">
              <ProgressBar value={progress.value} label={progress.label} />
            </div>
          )}

          <div className="mt-6 space-y-3">
            <button
              type="button"
              onClick={handleMerge}
              disabled={busy || items.length < 2}
              className="inline-flex w-full items-center justify-center rounded-xl bg-[var(--signal)] px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--signal-dark)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy ? (isAr ? "جارٍ الدمج..." : "Merging...") : (isAr ? `دمج ${items.length} ملفات` : `Merge ${items.length} files`)}
            </button>
            <button
              type="button"
              onClick={() => { setItems([]); setError(null); setProgress(null); }}
              disabled={busy || items.length === 0}
              className="inline-flex w-full items-center justify-center rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-3 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("app.reset")}
            </button>
          </div>

          <p className="mt-4 text-xs leading-5 text-[var(--fg-muted)]">
            {t("app.privacy")}
          </p>
        </div>
      </div>
    </div>
  );
}
