import { describe, it, expect } from "vitest";
import { Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun } from "docx";
import { addAutoDirection, docxToHtml, stripActiveContent } from "../../src/core/word-to-html";

async function sampleDocx(): Promise<ArrayBuffer> {
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({ text: "Service agreement", heading: HeadingLevel.HEADING_1 }),
          new Paragraph({ children: [new TextRun({ text: "Total: ", bold: true }), new TextRun("$120")] }),
          new Paragraph({ bidirectional: true, children: [new TextRun({ text: "هذا عقد خدمة", rightToLeft: true })] }),
          new Table({
            rows: [
              new TableRow({ children: [new TableCell({ children: [new Paragraph("Item")] }), new TableCell({ children: [new Paragraph("Price")] })] }),
              new TableRow({ children: [new TableCell({ children: [new Paragraph("Design")] }), new TableCell({ children: [new Paragraph("$120")] })] }),
            ],
          }),
        ],
      },
    ],
  });
  return Packer.toArrayBuffer(doc);
}

describe("docxToHtml", () => {
  it("keeps headings, bold, Arabic text and tables, with automatic direction on blocks", async () => {
    const { html } = await docxToHtml(await sampleDocx());
    expect(html).toContain('<h1 dir="auto">Service agreement</h1>');
    expect(html).toContain("<strong>Total: </strong>$120");
    expect(html).toContain("هذا عقد خدمة");
    expect(html).toMatch(/<table>[\s\S]*Design[\s\S]*<\/table>/);
    expect(html).toContain('<td dir="auto">');
  });

  it("rejects files that are not .docx", async () => {
    await expect(docxToHtml(new TextEncoder().encode("plain text").buffer as ArrayBuffer)).rejects.toThrow();
  });
});

describe("html helpers", () => {
  it("adds dir=auto only to block elements", () => {
    expect(addAutoDirection('<p>a</p><strong>b</strong><li class="x">c</li>')).toBe('<p dir="auto">a</p><strong>b</strong><li dir="auto" class="x">c</li>');
  });
  it("strips scripts, event handlers and javascript: links", () => {
    const out = stripActiveContent('<p onclick="x()">a</p><script>alert(1)</script><a href="javascript:alert(1)">l</a>');
    expect(out).toBe('<p>a</p><a href="#">l</a>');
  });
});
