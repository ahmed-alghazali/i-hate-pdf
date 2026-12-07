import { DEFAULT_PLACEMENT, type SignaturePlacement } from "../core/sign";

/**
 * The saved signature lives in this browser's localStorage, on this computer only.
 * Storage can be unavailable (private windows, blocked site data), so every access is guarded
 * and the app works without it.
 */
const KEY = "ihp.savedSignature.v1";

export interface SavedSignature {
  dataUrl: string; // PNG data URL
  placement: SignaturePlacement;
  savedAt: string;
}

function isPlacement(p: unknown): p is SignaturePlacement {
  if (!p || typeof p !== "object") return false;
  const { box, target } = p as SignaturePlacement;
  const nums = box && [box.x, box.y, box.w, box.h].every((n) => typeof n === "number" && n >= 0 && n <= 1);
  const okTarget = target === "first" || target === "last" || target === "all" || typeof target === "number";
  return Boolean(nums && okTarget);
}

export function loadSavedSignature(): SavedSignature | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedSignature>;
    if (typeof parsed.dataUrl !== "string" || !parsed.dataUrl.startsWith("data:image/")) return null;
    return {
      dataUrl: parsed.dataUrl,
      placement: isPlacement(parsed.placement) ? parsed.placement : DEFAULT_PLACEMENT,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

/** Returns false when the browser refused to store it (e.g. storage disabled or full). */
export function storeSavedSignature(sig: SavedSignature): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(sig));
    return true;
  } catch {
    return false;
  }
}

export function clearSavedSignature(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

/**
 * Normalize any uploaded/drawn image into a compact PNG (max 1200px wide) so it fits
 * comfortably in localStorage and embeds losslessly with transparency.
 */
export async function normalizeSignatureImage(src: string, maxWidth = 1200): Promise<string> {
  const img = new Image();
  img.src = src;
  await img.decode();
  const scale = Math.min(1, maxWidth / img.naturalWidth);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}
