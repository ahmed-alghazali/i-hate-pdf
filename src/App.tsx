import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { toolKey, useAppStore, type ToolId } from "./store/appStore";
import {
  Files,
  Scissors,
  LayoutGrid,
  ImagePlus,
  Images,
  Minimize2,
  PenTool,
  EyeOff,
  FileSearch,
  FileText,
  FileType,
  PencilLine,
  House,
  Moon,
  Sun,
  Monitor,
  Languages,
} from "lucide-react";
import Home from "./tools/home/Home";
import MergeTool from "./tools/merge/MergeTool";
import OrganizeTool from "./tools/organize/OrganizeTool";
import SplitTool from "./tools/split/SplitTool";
import ImagesToPdfTool from "./tools/images-to-pdf/ImagesToPdfTool";
import PdfToImagesTool from "./tools/pdf-to-images/PdfToImagesTool";
import PdfToWordTool from "./tools/pdf-to-word/PdfToWordTool";
import WordToPdfTool from "./tools/word-to-pdf/WordToPdfTool";
import EditTool from "./tools/edit/EditTool";
import CompressTool from "./tools/compress/CompressTool";
import SignTool from "./tools/sign/SignTool";
import RedactTool from "./tools/redact/RedactTool";
import MetadataTool from "./tools/metadata/MetadataTool";

const TOOLS: { id: ToolId; icon: typeof Files }[] = [
  { id: "home", icon: House },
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

function Logo({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} dir="ltr" className="flex items-center gap-2 text-left" aria-label="I Hate PDF home">
      <span className="font-display text-[1.6rem] leading-none font-extrabold tracking-tight text-[var(--fg)]">
        I Hate
      </span>
      <span className="relative inline-block font-display text-[1.6rem] leading-none font-extrabold tracking-tight text-[var(--fg)]">
        PDF
        <span
          aria-hidden="true"
          className="absolute left-[-4%] top-[52%] h-[4px] w-[108%] -rotate-[10deg] rounded-full bg-[var(--signal)]"
        />
      </span>
    </button>
  );
}

export default function App() {
  const { t, i18n } = useTranslation();
  const { activeTool, setActiveTool, lang, setLang, theme, setTheme } = useAppStore();

  useEffect(() => {
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
    void i18n.changeLanguage(lang);
  }, [lang, i18n]);

  useEffect(() => {
    const root = document.documentElement;
    const apply = () => {
      const dark =
        theme === "dark" ||
        (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      root.classList.toggle("dark", dark);
    };
    apply();
    const mql = window.matchMedia("(prefers-color-scheme: dark)");
    mql.addEventListener("change", apply);
    return () => mql.removeEventListener("change", apply);
  }, [theme]);

  const renderTool = () => {
    switch (activeTool) {
      case "home": return <Home />;
      case "merge": return <MergeTool />;
      case "organize": return <OrganizeTool />;
      case "split": return <SplitTool />;
      case "images-to-pdf": return <ImagesToPdfTool />;
      case "pdf-to-images": return <PdfToImagesTool />;
      case "pdf-to-word": return <PdfToWordTool />;
      case "word-to-pdf": return <WordToPdfTool />;
      case "edit": return <EditTool />;
      case "compress": return <CompressTool />;
      case "sign": return <SignTool />;
      case "redact": return <RedactTool />;
      case "metadata": return <MetadataTool />;
      default: return <Home />;
    }
  };

  return (
    <div className="min-h-full bg-[var(--bg)] text-[var(--fg)]">
      <div className="mx-auto flex min-h-screen max-w-[1680px] flex-col lg:flex-row">
        <aside className="flex w-full shrink-0 flex-col border-b border-[var(--line)] bg-[var(--bg)] px-4 py-4 lg:sticky lg:top-0 lg:h-screen lg:w-[260px] lg:border-b-0 lg:border-e lg:px-5 lg:py-6">
          <div className="flex items-center justify-between gap-4 lg:block">
            <Logo onClick={() => setActiveTool("home")} />
            <p className="hidden text-sm leading-6 text-[var(--fg-muted)] lg:mt-3 lg:block">
              {t("app.tagline")}
            </p>
          </div>

          <nav className="mt-4 flex gap-1 overflow-x-auto pb-1 lg:mt-8 lg:flex-col lg:overflow-visible lg:pb-0" aria-label="Tools">
            {TOOLS.map(({ id, icon: Icon }) => {
              const active = activeTool === id;
              return (
                <button
                  key={id}
                  onClick={() => setActiveTool(id)}
                  className={`flex items-center gap-3 whitespace-nowrap rounded-xl px-3 py-2.5 text-sm font-medium transition-colors ${
                    active
                      ? "bg-[var(--fg)] text-[var(--bg)]"
                      : "text-[var(--fg-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--fg)]"
                  }`}
                  aria-current={active ? "page" : undefined}
                >
                  <Icon size={18} className={active ? "text-[var(--signal)]" : ""} />
                  <span>{t(`tools.${toolKey(id)}`)}</span>
                </button>
              );
            })}
          </nav>

          <div className="mt-auto hidden pt-8 lg:block">
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
              <p className="text-xs font-medium uppercase tracking-[0.14em] text-[var(--fg-muted)]">{t("app.language")}</p>
              <div className="mt-3 flex gap-2">
                <button
                  onClick={() => setLang("en")}
                  className={`rounded-lg px-3 py-2 text-sm ${lang === "en" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}
                >EN</button>
                <button
                  onClick={() => setLang("ar")}
                  className={`rounded-lg px-3 py-2 text-sm ${lang === "ar" ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}
                >عربي</button>
              </div>
              <p className="mt-4 text-xs font-medium uppercase tracking-[0.14em] text-[var(--fg-muted)]">{t("app.theme")}</p>
              <div className="mt-3 flex gap-2">
                {([
                  ["system", Monitor],
                  ["light", Sun],
                  ["dark", Moon],
                ] as const).map(([value, Icon]) => (
                  <button
                    key={value}
                    onClick={() => setTheme(value)}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm ${theme === value ? "bg-[var(--fg)] text-[var(--bg)]" : "bg-[var(--surface-2)] text-[var(--fg)]"}`}
                    aria-label={value}
                    title={value}
                  >
                    <Icon size={15} />
                  </button>
                ))}
              </div>
            </div>
            <p className="mt-4 flex items-start gap-2 text-xs leading-5 text-[var(--fg-muted)]">
              <span className="mt-0.5 inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--success)]" />
              <span>{t("app.privacy")}</span>
            </p>
          </div>
        </aside>

        <main className="min-w-0 flex-1 px-4 py-5 sm:px-6 lg:px-10 lg:py-8">
          <div className="mb-4 flex items-center justify-between gap-3 lg:hidden">
            <div className="flex items-center gap-2">
              <button
                onClick={() => setLang(lang === "en" ? "ar" : "en")}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm"
              >
                <Languages size={16} />
                {lang === "en" ? "عربي" : "EN"}
              </button>
              <button
                onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
                className="inline-flex items-center rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm"
                aria-label="Toggle theme"
              >
                {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
              </button>
            </div>
            <p className="text-xs text-[var(--fg-muted)]">{t("app.privacy")}</p>
          </div>
          {renderTool()}
        </main>
      </div>
    </div>
  );
}
