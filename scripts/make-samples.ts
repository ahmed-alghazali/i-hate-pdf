import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import fs from "node:fs/promises";
import path from "node:path";
import {
  AlignmentType,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from "docx";

const outDir = path.resolve("sample-data");

async function ensureDir() {
  await fs.mkdir(outDir, { recursive: true });
}

async function makeInvoice() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const page = doc.addPage([595.28, 841.89]); // A4
  const { height } = page.getSize();
  page.drawText("INVOICE", { x: 50, y: height - 70, size: 28, font: bold, color: rgb(0.09,0.1,0.11) });
  page.drawText("I Hate PDF Supplies", { x: 50, y: height - 100, size: 12, font, color: rgb(0.3,0.3,0.3) });
  page.drawText("Bill to: Alex Morgan", { x: 50, y: height - 150, size: 12, font });
  page.drawText("Invoice #1042", { x: 400, y: height - 150, size: 12, font: bold });
  page.drawText("Date: 2026-12-07", { x: 400, y: height - 168, size: 11, font });
  const rows = [
    ["PDF cleanup service", "1", "$49.00"],
    ["Document redaction", "2", "$38.00"],
    ["Compression pass", "1", "$12.00"],
  ];
  let y = height - 230;
  page.drawText("Item", { x: 50, y, size: 11, font: bold });
  page.drawText("Qty", { x: 350, y, size: 11, font: bold });
  page.drawText("Price", { x: 450, y, size: 11, font: bold });
  y -= 18;
  page.drawLine({ start: {x:50,y:y+10}, end:{x:545,y:y+10}, thickness:1, color: rgb(0.85,0.85,0.85) });
  for (const [item, qty, price] of rows) {
    page.drawText(item, { x: 50, y, size: 11, font });
    page.drawText(qty, { x: 350, y, size: 11, font });
    page.drawText(price, { x: 450, y, size: 11, font });
    y -= 24;
  }
  page.drawLine({ start: {x:350,y:y+10}, end:{x:545,y:y+10}, thickness:1, color: rgb(0.85,0.85,0.85) });
  page.drawText("Total: $99.00", { x: 400, y: y-10, size: 13, font: bold });
  page.drawText("Thank you for keeping your files on your own computer.", { x: 50, y: 90, size: 10, font, color: rgb(0.4,0.4,0.4) });
  const bytes = await doc.save();
  await fs.writeFile(path.join(outDir, "invoice.pdf"), bytes);
}

async function makeContract() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const makePage = (title: string, lines: string[]) => {
    const page = doc.addPage([595.28, 841.89]);
    const { height } = page.getSize();
    page.drawText(title, { x: 50, y: height - 70, size: 22, font: bold });
    let y = height - 120;
    for (const line of lines) {
      page.drawText(line, { x: 50, y, size: 11, font });
      y -= 20;
    }
    return page;
  };
  makePage("Service agreement", [
    "This agreement is between I Hate PDF and Alex Morgan.",
    "",
    "Contact email: alex.morgan@example.com",
    "Phone: +1 (555) 013-2048",
    "",
    "1. The service will be performed privately on the client's device.",
    "2. No files will be uploaded to any server.",
    "3. Payment is due within 14 days of invoice.",
    "",
    "Signature: _______________________",
  ]);
  makePage("Confidential notes (page 2)", [
    "Internal notes:",
    "- Client requested redaction of email and phone number.",
    "- Backup contact: alex.backup@example.com",
    "- Emergency phone: +1 (555) 019-9988",
    "",
    "This page exists so you can test multi-page organize/split.",
  ]);
  const bytes = await doc.save();
  await fs.writeFile(path.join(outDir, "contract.pdf"), bytes);
}

async function makeReport() {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  for (let i = 1; i <= 6; i++) {
    const page = doc.addPage([595.28, 841.89]);
    const { width, height } = page.getSize();
    page.drawRectangle({ x: 0, y: height - 90, width, height: 90, color: rgb(0.98,0.98,0.97) });
    page.drawText("Quarterly report", { x: 50, y: height - 55, size: 24, font: bold });
    page.drawText(`Page ${i} of 6`, { x: width - 110, y: height - 55, size: 11, font, color: rgb(0.4,0.4,0.4) });
    page.drawText(`Section ${i}`, { x: 50, y: height - 140, size: 16, font: bold });
    const body = [
      "This sample PDF is generated for demos and tests.",
      "It contains multiple pages so you can try organize, split,",
      "compress, and PDF-to-images without using any private files.",
      "",
      "Tip: try rotating this page, deleting it, or exporting a range."
    ];
    let y = height - 180;
    for (const line of body) { page.drawText(line, { x: 50, y, size: 12, font }); y -= 22; }
    page.drawText("I Hate PDF — offline PDF toolkit", { x: 50, y: 60, size: 10, font, color: rgb(0.45,0.45,0.45) });
  }
  const bytes = await doc.save();
  await fs.writeFile(path.join(outDir, "report.pdf"), bytes);
}

async function makeImages() {
  // small PNGs via raw creation using zlib
  const zlib = await import("node:zlib");
  function png(w:number,h:number,r:number,g:number,b:number){
    const signature = Uint8Array.from([137,80,78,71,13,10,26,10]);
    function chunk(type:string,data:Uint8Array){
      const buf = new Uint8Array(8+data.length+4); const view=new DataView(buf.buffer);
      view.setUint32(0,data.length); for(let i=0;i<4;i++) buf[4+i]=type.charCodeAt(i); buf.set(data,8);
      // crc
      let crc=0xffffffff; const table=(function(){const t=new Uint32Array(256); for(let n=0;n<256;n++){let c=n; for(let k=0;k<8;k++) c=c&1?0xedb88320^(c>>>1):c>>>1; t[n]=c;} return t;})();
      for(let i=4;i<8+data.length;i++) crc=table[(crc^buf[i])&0xff]^(crc>>>8);
      view.setUint32(8+data.length,(crc^0xffffffff)>>>0); return buf;
    }
    const ihdr=new Uint8Array(13); const dv=new DataView(ihdr.buffer); dv.setUint32(0,w); dv.setUint32(4,h); ihdr[8]=8; ihdr[9]=2;
    const raw=new Uint8Array(h*(1+w*3));
    for(let y=0;y<h;y++){ raw[y*(1+w*3)]=0; for(let x=0;x<w;x++){ const off=y*(1+w*3)+1+x*3; raw[off]=r; raw[off+1]=g; raw[off+2]=b; } }
    // simple label band
    const bandY = Math.floor(h*0.75);
    for(let y=bandY;y<Math.min(h,bandY+40);y++){ for(let x=0;x<w;x++){ const off=y*(1+w*3)+1+x*3; raw[off]=250; raw[off+1]=250; raw[off+2]=247; } }
    const idat=new Uint8Array(zlib.deflateSync(raw));
    const parts=[signature,chunk("IHDR",ihdr),chunk("IDAT",idat),chunk("IEND",new Uint8Array(0))];
    const total=parts.reduce((s,p)=>s+p.length,0); const out=new Uint8Array(total); let o=0; for(const p of parts){ out.set(p,o); o+=p.length; } return out;
  }
  await fs.writeFile(path.join(outDir,"photo-1.png"), png(800,600,230,240,250));
  await fs.writeFile(path.join(outDir,"photo-2.png"), png(800,600,250,235,235));
}

/** Bilingual Word document for the Word to PDF tool (English + Arabic, list, table). */
async function makeLetterDocx() {
  const cell = (text: string, bold = false, rtl = false) =>
    new TableCell({
      width: { size: 50, type: WidthType.PERCENTAGE },
      children: [new Paragraph({ bidirectional: rtl, children: [new TextRun({ text, bold, rightToLeft: rtl })] })],
    });
  const doc = new Document({
    creator: "I Hate PDF",
    sections: [
      {
        children: [
          new Paragraph({ text: "Project proposal", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({
            children: [
              new TextRun("This sample Word document shows how "),
              new TextRun({ text: "I Hate PDF", bold: true }),
              new TextRun(" converts headings, "),
              new TextRun({ text: "formatting", italics: true }),
              new TextRun(", lists and tables into a PDF, entirely offline."),
            ],
          }),
          new Paragraph({ text: "Deliverables", heading: HeadingLevel.HEADING_2 }),
          new Paragraph({ text: "Offline PDF toolkit in a single HTML file", bullet: { level: 0 } }),
          new Paragraph({ text: "English and Arabic interface", bullet: { level: 0 } }),
          new Paragraph({ text: "No uploads, no accounts", bullet: { level: 0 } }),
          new Paragraph({ text: "مقترح المشروع", heading: HeadingLevel.HEADING_2, bidirectional: true }),
          new Paragraph({
            bidirectional: true,
            alignment: AlignmentType.START,
            children: [new TextRun({ text: "يعمل هذا التطبيق بالكامل داخل المتصفح، ولا يتم رفع أي ملف إلى الإنترنت.", rightToLeft: true })],
          }),
          new Table({
            width: { size: 100, type: WidthType.PERCENTAGE },
            rows: [
              new TableRow({ children: [cell("Item", true), cell("البند", true, true)] }),
              new TableRow({ children: [cell("Merge and split"), cell("دمج وتقسيم", false, true)] }),
              new TableRow({ children: [cell("Sign and redact"), cell("توقيع وحجب", false, true)] }),
            ],
          }),
          new Paragraph({ text: "Contact: alex.morgan@example.com" }),
        ],
      },
    ],
  });
  await fs.writeFile(path.join(outDir, "proposal.docx"), new Uint8Array(await Packer.toArrayBuffer(doc)));
}

async function main() {
  await ensureDir();
  await makeInvoice();
  await makeContract();
  await makeReport();
  await makeImages();
  await makeLetterDocx();
  console.log("Sample files written to sample-data/");
}

main().catch((e) => { console.error(e); process.exit(1); });
