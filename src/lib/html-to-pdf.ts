import { PDFDocument } from "pdf-lib";
import { DOC_CSS } from "../core/word-to-html";

// A4 at 96 CSS px per inch, with 0.75in margins.
export const A4 = { widthPt: 595.28, heightPt: 841.89, widthPx: 794, heightPx: 1123, marginPx: 72 };
const CONTENT_W = A4.widthPx - A4.marginPx * 2;
const CONTENT_H = A4.heightPx - A4.marginPx * 2;

/** Full standalone HTML document used for the preview iframe and the browser's print/"Save as PDF". */
export function printableDocument(bodyHtml: string, title: string): string {
  const safeTitle = title.replace(/[<>&"]/g, "");
  return `<!doctype html><html><head><meta charset="utf-8"><title>${safeTitle}</title><style>
    @page { size: A4; margin: 19mm; }
    html, body { margin: 0; background: #fff; }
    body { padding: 19mm; }
    @media print { body { padding: 0; } }
    ${DOC_CSS}
  </style></head><body><div class="ihp-doc">${bodyHtml}</div></body></html>`;
}

/** Split an element that is taller than a page into smaller pieces (table rows, list items). */
function splitTall(el: Element): Element[] {
  const tag = el.tagName.toLowerCase();
  if (tag === "table") {
    const rows = Array.from(el.querySelectorAll(":scope > thead > tr, :scope > tbody > tr, :scope > tr"));
    return rows.map((row) => {
      const t = el.cloneNode(false) as HTMLTableElement;
      const body = document.createElement("tbody");
      body.appendChild(row.cloneNode(true));
      t.appendChild(body);
      return t;
    });
  }
  if (tag === "ul" || tag === "ol") {
    const items = Array.from(el.children);
    let n = Number((el as HTMLOListElement).start) || 1;
    return items.map((li) => {
      const list = el.cloneNode(false) as HTMLOListElement;
      if (tag === "ol") list.start = n++;
      list.appendChild(li.cloneNode(true));
      return list;
    });
  }
  return [el];
}

/**
 * Lay the document out at A4 width and pack whole blocks into pages.
 * Returns the XHTML of each page's content.
 */
export function paginate(bodyHtml: string): string[] {
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = `position:fixed;left:-10000px;top:0;width:${CONTENT_W}px;visibility:hidden;pointer-events:none;`;
  host.innerHTML = `<style>${DOC_CSS} .ihp-blk{display:flow-root}</style><div class="ihp-doc"></div>`;
  document.body.appendChild(host);
  try {
    const doc = host.querySelector(".ihp-doc") as HTMLElement;
    const tpl = document.createElement("template");
    tpl.innerHTML = bodyHtml;

    // wrap each top-level block so its margins count toward its measured height
    const measure = (el: Node) => {
      const wrap = document.createElement("div");
      wrap.className = "ihp-blk";
      wrap.appendChild(el);
      doc.appendChild(wrap);
      return wrap;
    };
    const blocks: HTMLElement[] = [];
    for (const node of Array.from(tpl.content.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE && !node.textContent?.trim()) continue;
      const wrap = measure(node);
      if (wrap.offsetHeight > CONTENT_H && node instanceof Element) {
        wrap.remove();
        for (const piece of splitTall(node)) blocks.push(measure(piece));
      } else {
        blocks.push(wrap);
      }
    }

    const serializer = new XMLSerializer();
    const pages: string[] = [];
    let cur: string[] = [];
    let used = 0;
    for (const b of blocks) {
      const h = b.offsetHeight;
      if (cur.length && used + h > CONTENT_H) {
        pages.push(cur.join(""));
        cur = [];
        used = 0;
      }
      cur.push(serializer.serializeToString(b));
      used += h;
    }
    if (cur.length || pages.length === 0) pages.push(cur.join(""));
    return pages;
  } finally {
    host.remove();
  }
}

/** Draw one page of XHTML onto a canvas through an SVG foreignObject (the browser does the text shaping). */
async function renderPage(xhtml: string, scale: number): Promise<HTMLCanvasElement> {
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${A4.widthPx}" height="${A4.heightPx}">` +
    `<foreignObject x="0" y="0" width="${A4.widthPx}" height="${A4.heightPx}">` +
    `<div xmlns="http://www.w3.org/1999/xhtml" style="width:${A4.widthPx}px;height:${A4.heightPx}px;background:#fff;box-sizing:border-box;padding:${A4.marginPx}px;">` +
    `<style>${DOC_CSS} .ihp-blk{display:flow-root}</style><div class="ihp-doc">${xhtml}</div></div>` +
    `</foreignObject></svg>`;
  const img = new Image();
  img.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(A4.widthPx * scale);
  canvas.height = Math.round(A4.heightPx * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

/** Render HTML to an A4 PDF where each page is an image of the browser-rendered page. */
export async function htmlToImagePdf(
  bodyHtml: string,
  onProgress?: (done: number, total: number) => void,
): Promise<{ bytes: Uint8Array; pages: number }> {
  const pages = paginate(bodyHtml);
  const out = await PDFDocument.create();
  for (let i = 0; i < pages.length; i++) {
    const canvas = await renderPage(pages[i], 2);
    const blob = await new Promise<Blob>((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error("Render failed"))), "image/jpeg", 0.92));
    const jpg = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const page = out.addPage([A4.widthPt, A4.heightPt]);
    page.drawImage(jpg, { x: 0, y: 0, width: A4.widthPt, height: A4.heightPt });
    onProgress?.(i + 1, pages.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  out.setProducer("I Hate PDF");
  out.setCreator("I Hate PDF");
  return { bytes: await out.save(), pages: pages.length };
}
