import { useCallback, useRef, useState } from "react";
import { Upload } from "lucide-react";

interface Props {
  accept?: string;
  multiple?: boolean;
  title: string;
  subtitle?: string;
  buttonLabel: string;
  onFiles: (files: File[]) => void;
  compact?: boolean;
}

export default function DropZone({ accept, multiple, title, subtitle, buttonLabel, onFiles, compact }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleFiles = useCallback((list: FileList | null) => {
    if (!list || list.length === 0) return;
    onFiles(Array.from(list));
  }, [onFiles]);

  return (
    <div
      onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => { e.preventDefault(); setDragging(false); handleFiles(e.dataTransfer.files); }}
      className={`rounded-2xl border border-dashed transition-colors ${
        dragging
          ? "border-[var(--signal)] bg-[#e5383b0a]"
          : "border-[#c9c9c2] bg-[var(--bg)] dark:border-[#4a505a]"
      } ${compact ? "p-5" : "p-8 sm:p-10"}`}
    >
      <div className={`mx-auto flex ${compact ? "flex-row items-center gap-4 text-left" : "max-w-sm flex-col items-center text-center"}`}>
        <div className={`flex shrink-0 items-center justify-center rounded-2xl bg-[var(--surface)] text-[var(--signal)] ring-1 ring-[var(--line)] ${compact ? "h-11 w-11" : "h-14 w-14"}`}>
          <Upload size={compact ? 22 : 28} />
        </div>
        <div className={compact ? "min-w-0 flex-1" : ""}>
          <p className={`font-display font-bold tracking-tight text-[var(--fg)] ${compact ? "text-lg" : "mt-5 text-2xl"}`}>
            {title}
          </p>
          {subtitle && <p className="mt-1 text-sm leading-6 text-[var(--fg-muted)]">{subtitle}</p>}
        </div>
        <div className={compact ? "shrink-0" : "mt-6"}>
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)]"
          >
            {buttonLabel}
          </button>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          multiple={multiple}
          className="hidden"
          onChange={(e) => { handleFiles(e.target.files); e.target.value = ""; }}
        />
      </div>
    </div>
  );
}
