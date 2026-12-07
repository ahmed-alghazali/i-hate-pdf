import { ASCENT, LINE_HEIGHT, type TextStyle } from "../core/edit";

export const CSS_FONTS: Record<TextStyle["font"], string> = {
  sans: 'Arial, Helvetica, "Segoe UI", Tahoma, "Noto Sans", "Noto Sans Arabic", sans-serif',
  serif: '"Times New Roman", Times, "Noto Serif", "Noto Naskh Arabic", serif',
  mono: '"Courier New", Courier, monospace',
};

/** Pixels per PDF point in the rendered image (sharp when printed). */
const SCALE = 4;

/**
 * Draw text with the browser (which shapes Arabic and other complex scripts correctly) and
 * return it as a transparent PNG sized in PDF points.
 */
export async function renderTextImage(text: string, style: TextStyle, rtl: boolean) {
  const lines = text.replace(/\t/g, "    ").split(/\r?\n/);
  const font = `${style.italic ? "italic " : ""}${style.bold ? "bold " : ""}${style.size * SCALE}px ${CSS_FONTS[style.font]}`;
  const probe = document.createElement("canvas").getContext("2d");
  if (!probe) throw new Error("Canvas not available");
  probe.font = font;
  const widthPt = Math.max(1, ...lines.map((l) => probe.measureText(l).width / SCALE)) + style.size * 0.1;
  const heightPt = ((lines.length - 1) * LINE_HEIGHT + ASCENT + 0.35) * style.size;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(widthPt * SCALE);
  canvas.height = Math.ceil(heightPt * SCALE);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.font = font;
  ctx.fillStyle = style.color;
  ctx.textBaseline = "alphabetic";
  ctx.direction = rtl ? "rtl" : "ltr";
  ctx.textAlign = rtl ? "right" : "left";
  lines.forEach((l, i) => {
    ctx.fillText(l, rtl ? canvas.width : 0, (ASCENT + i * LINE_HEIGHT) * style.size * SCALE);
  });
  const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Render failed"))), "image/png"));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width / SCALE, height: canvas.height / SCALE };
}
