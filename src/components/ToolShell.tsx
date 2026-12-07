import type { ReactNode } from "react";

interface Props {
  eyebrow: string;
  title: string;
  description: string;
  children: ReactNode;
}

export default function ToolShell({ eyebrow, title, description, children }: Props) {
  return (
    <div className="mx-auto max-w-6xl">
      <div className="mb-6">
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">{eyebrow}</p>
        <h1 className="mt-2 font-display text-3xl font-bold tracking-tight text-[var(--fg)] sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">{description}</p>
      </div>
      {children}
    </div>
  );
}
