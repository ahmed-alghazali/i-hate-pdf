import mammoth from "mammoth";

export interface WordHtml {
  /** Body HTML (no <html>/<head>); images are inlined as data: URLs. */
  html: string;
  /** Human-readable notes about content that could not be converted. */
  warnings: string[];
}

const BLOCK_TAGS = /<(p|h[1-6]|li|ul|ol|td|th|blockquote)(\s|>)/gi;

/**
 * Give every block `dir="auto"` so the browser picks the direction (and alignment) of each
 * paragraph from its own text: Arabic paragraphs become right-to-left, English left-to-right.
 */
export function addAutoDirection(html: string): string {
  return html.replace(BLOCK_TAGS, (_m, tag: string, after: string) => `<${tag} dir="auto"${after}`);
}

/** Remove anything active from converted HTML. Mammoth does not emit scripts, but links can carry javascript: URLs. */
export function stripActiveContent(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*"\s*javascript:[^"]*"/gi, '$1="#"');
}

export async function docxToHtml(data: ArrayBuffer): Promise<WordHtml> {
  // The browser build of mammoth reads an ArrayBuffer; its Node build (used by unit tests) needs a Buffer.
  const NodeBuffer = (globalThis as { Buffer?: { from(d: ArrayBuffer): Buffer } }).Buffer;
  const input = NodeBuffer ? { buffer: NodeBuffer.from(data) } : { arrayBuffer: data };
  const result = await mammoth.convertToHtml(
    input,
    {
      styleMap: ["p[style-name='Title'] => h1.title:fresh", "p[style-name='Subtitle'] => p.subtitle:fresh"],
      // Never follow links to images outside the .docx (would read local files).
      externalFileAccess: false,
    },
  );
  const warnings = Array.from(new Set(result.messages.filter((m) => m.type === "warning").map((m) => m.message)));
  return { html: addAutoDirection(stripActiveContent(result.value)), warnings };
}

/** Shared stylesheet for the preview, the print view and the rendered PDF pages (A4). */
export const DOC_CSS = `
  .ihp-doc { font-family: Calibri, Carlito, "Segoe UI", Arial, Tahoma, "Noto Sans", "Noto Sans Arabic", sans-serif;
    font-size: 11pt; line-height: 1.45; color: #111; overflow-wrap: anywhere; }
  .ihp-doc p { margin: 0 0 8pt; }
  .ihp-doc [dir="auto"] { text-align: start; }
  .ihp-doc h1 { font-size: 20pt; margin: 14pt 0 8pt; line-height: 1.2; }
  .ihp-doc h2 { font-size: 16pt; margin: 12pt 0 6pt; line-height: 1.25; }
  .ihp-doc h3 { font-size: 13pt; margin: 10pt 0 6pt; }
  .ihp-doc h4, .ihp-doc h5, .ihp-doc h6 { font-size: 11pt; margin: 8pt 0 4pt; }
  .ihp-doc h1.title { font-size: 26pt; }
  .ihp-doc p.subtitle { font-size: 14pt; color: #555; }
  .ihp-doc ul, .ihp-doc ol { margin: 0 0 8pt; padding-inline-start: 22pt; }
  .ihp-doc li { margin: 0 0 3pt; }
  .ihp-doc table { border-collapse: collapse; width: 100%; margin: 0 0 10pt; }
  .ihp-doc td, .ihp-doc th { border: 1px solid #999; padding: 4pt 6pt; vertical-align: top; }
  .ihp-doc td p, .ihp-doc th p { margin: 0; }
  .ihp-doc img { max-width: 100%; max-height: 800px; height: auto; }
  .ihp-doc a { color: #1a56db; }
`;
