import { useTranslation } from "react-i18next";
import { toolKey, useAppStore, type ToolId } from "../../store/appStore";
import { Files, Scissors, LayoutGrid, ImagePlus, Images, Minimize2, PenTool, EyeOff, FileSearch, FileText, FileType, PencilLine, ArrowRight, ArrowLeft } from "lucide-react";

const TOOL_CARDS: { id: ToolId; icon: typeof Files }[] = [
  { id: "merge", icon: Files },
  { id: "organize", icon: LayoutGrid },
  { id: "split", icon: Scissors },
  { id: "images-to-pdf", icon: ImagePlus },
  { id: "pdf-to-images", icon: Images },
  { id: "pdf-to-word", icon: FileText },
  { id: "word-to-pdf", icon: FileType },
  { id: "edit", icon: PencilLine },
  { id: "compress", icon: Minimize2 },
  { id: "sign", icon: PenTool },
  { id: "redact", icon: EyeOff },
  { id: "metadata", icon: FileSearch },
];

export default function Home() {
  const { t, i18n } = useTranslation();
  const setActiveTool = useAppStore((s) => s.setActiveTool);
  const isAr = i18n.language === "ar";
  const Arrow = isAr ? ArrowLeft : ArrowRight;

  return (
    <div className="mx-auto max-w-6xl">
      <section className="relative overflow-hidden rounded-[28px] border border-[var(--line)] bg-[var(--surface)] px-6 py-8 sm:px-10 sm:py-10">
        <div className="absolute -top-24 end-[-60px] h-64 w-64 rounded-full border border-[var(--line)] bg-[var(--surface-2)]" aria-hidden="true" />
        <div className="absolute -bottom-16 start-[35%] h-40 w-40 rounded-full border border-[var(--line)]" aria-hidden="true" />
        <div className="relative grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-end">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-2)] px-3 py-1 text-xs font-medium tracking-wide text-[var(--fg-muted)]">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
              {t("app.privacy")}
            </p>
            <h1 className="mt-5 max-w-3xl font-display text-4xl font-extrabold leading-[1.05] tracking-tight text-[var(--fg)] sm:text-5xl lg:text-6xl">
              {t("app.tagline")}
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-[var(--fg-muted)] sm:text-lg">
              {isAr
                ? "ادمج، قسّم، عدّل، حوّل إلى Word، وقّع، واحجب ملفات PDF مباشرة في المتصفح. بدون رفع ملفات. بدون حساب."
                : "Merge, split, edit, convert to Word, sign and redact PDFs right in your browser. No uploads. No account."}
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <button
                onClick={() => setActiveTool("merge")}
                className="inline-flex items-center gap-2 rounded-xl bg-[var(--signal)] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--signal-dark)]"
              >
                {t("tools.merge")}
                <Arrow size={16} />
              </button>
              <span className="text-sm text-[var(--fg-muted)]">
                {isAr ? "أو اختر أداة من الأسفل." : "Or pick a tool below."}
              </span>
            </div>
          </div>

          <div className="relative">
            <div className="rounded-2xl border border-dashed border-[#c9c9c2] bg-[var(--bg)] p-6 sm:p-8 dark:border-[#4a505a]">
              <div className="mx-auto flex max-w-sm flex-col items-center text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--surface)] text-[var(--signal)] shadow-[0_1px_2px_rgba(0,0,0,0.04)] ring-1 ring-[var(--line)]">
                  <Files size={28} />
                </div>
                <p className="mt-5 font-display text-2xl font-bold tracking-tight text-[var(--fg)]">
                  {t("app.dropTitle")}
                </p>
                <p className="mt-2 text-sm leading-6 text-[var(--fg-muted)]">
                  {t("app.dropSubtitle")}
                </p>
                <button
                  onClick={() => setActiveTool("merge")}
                  className="mt-6 inline-flex items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--fg)] hover:bg-[var(--surface-2)]"
                >
                  {t("app.openFiles")}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="mt-10">
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-[var(--fg-muted)]">
              {isAr ? "الأدوات" : "Tools"}
            </p>
            <h2 className="mt-2 font-display text-2xl font-bold tracking-tight text-[var(--fg)] sm:text-3xl">
              {isAr ? "ماذا تريد أن تفعل بالـ PDF؟" : "What do you need to do?"}
            </h2>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {TOOL_CARDS.map(({ id, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setActiveTool(id)}
              className="group flex min-h-[132px] flex-col rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 text-start transition-all hover:-translate-y-0.5 hover:border-[#d4d4ce] hover:shadow-[0_8px_24px_rgba(22,24,29,0.06)] dark:hover:border-[#4a505a]"
            >
              <div className="flex items-start justify-between gap-4">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--fg)] ring-1 ring-[var(--line)]">
                  <Icon size={22} />
                </div>
                <Arrow size={18} className="mt-1 text-[var(--fg-muted)] transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
              </div>
              <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-[var(--fg)]">
                {t(`tools.${toolKey(id)}`)}
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-[var(--fg-muted)]">
                {t(`descriptions.${toolKey(id)}`)}
              </p>
            </button>
          ))}
        </div>
      </section>

      <footer className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] pt-5 text-sm text-[var(--fg-muted)]">
        <p>© 2026 Ahmed Alghazali. MIT License.</p>
        <p className="flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 rounded-full bg-[var(--success)]" />
          {isAr ? "لا رفع. لا تتبع. لا حسابات." : "No uploads. No tracking. No accounts."}
        </p>
      </footer>
    </div>
  );
}
