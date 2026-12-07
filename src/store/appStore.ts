import { create } from "zustand";

export type ToolId =
  | "home"
  | "merge"
  | "organize"
  | "split"
  | "images-to-pdf"
  | "pdf-to-images"
  | "pdf-to-word"
  | "word-to-pdf"
  | "edit"
  | "compress"
  | "sign"
  | "redact"
  | "metadata";

/** Translation key segment for a tool id ("images-to-pdf" -> "imagesToPdf"). */
export function toolKey(id: ToolId): string {
  return id.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
}

export type ThemeMode = "system" | "light" | "dark";

interface AppState {
  activeTool: ToolId;
  setActiveTool: (tool: ToolId) => void;
  lang: "en" | "ar";
  setLang: (lang: "en" | "ar") => void;
  theme: ThemeMode;
  setTheme: (theme: ThemeMode) => void;
}

export const useAppStore = create<AppState>((set) => ({
  activeTool: "home",
  setActiveTool: (activeTool) => set({ activeTool }),
  lang: "en",
  setLang: (lang) => set({ lang }),
  theme: "system",
  setTheme: (theme) => set({ theme }),
}));
