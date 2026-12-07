interface Props {
  value: number; // 0-100
  label?: string;
}

export default function ProgressBar({ value, label }: Props) {
  const pct = Math.max(0, Math.min(100, value));
  return (
    <div className="w-full">
      {label && <p className="mb-2 text-sm text-[var(--fg-muted)]">{label}</p>}
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)] ring-1 ring-[var(--line)]">
        <div
          className="h-full rounded-full bg-[var(--signal)] transition-[width] duration-200"
          style={{ width: `${pct}%` }}
          role="progressbar"
          aria-valuenow={Math.round(pct)}
          aria-valuemin={0}
          aria-valuemax={100}
        />
      </div>
    </div>
  );
}
