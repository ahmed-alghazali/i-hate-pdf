import { test, expect } from "@playwright/test";
import path from "node:path";
import fs from "node:fs";
import { pathToFileURL } from "node:url";
import { unzipSync, strFromU8 } from "fflate";
import { Document, Packer, Paragraph } from "docx";
import { PDFDocument } from "pdf-lib";

const dist = path.resolve("dist/index.html");
const samples = path.resolve("sample-data");

function fileUrl() {
  return pathToFileURL(dist).href;
}

test.beforeEach(async ({ page: _page }, testInfo) => {
  void _page;
  testInfo.setTimeout(120000);
  if (!fs.existsSync(dist)) throw new Error("dist/index.html missing. Run npm run build first.");
});

test("merge two PDFs and download result", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Merge", exact: true }).first().click();
  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  await input.setInputFiles([path.join(samples, "invoice.pdf"), path.join(samples, "contract.pdf")]);
  await expect(page.getByText("2 files", { exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Merge 2 files/i }).click(),
  ]);
  const suggested = download.suggestedFilename();
  expect(suggested).toMatch(/merged.*\.pdf/i);
  const savePath = path.resolve("test-results", suggested);
  await fs.promises.mkdir(path.dirname(savePath), { recursive: true });
  await download.saveAs(savePath);
  const bytes = await fs.promises.readFile(savePath);
  expect(bytes.length).toBeGreaterThan(1000);
});

test("organize: delete a page and export", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Organize", exact: true }).first().click();
  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  await input.setInputFiles(path.join(samples, "report.pdf"));
  await expect(page.getByText("6 pages", { exact: true })).toBeVisible();
  // Thumbnails must actually render (regression guard for the pdf.js worker under file://).
  await expect(page.locator("main img[alt^='Page ']")).toHaveCount(6);
  const deleteButtons = page.getByRole("button", { name: "Delete page" });
  await expect(deleteButtons.first()).toBeVisible();
  await deleteButtons.first().click();
  await expect(page.getByText("5 pages", { exact: true })).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Export PDF/i }).click(),
  ]);
  const savePath = path.resolve("test-results", download.suggestedFilename());
  await fs.promises.mkdir(path.dirname(savePath), { recursive: true });
  await download.saveAs(savePath);
  const bytes = await fs.promises.readFile(savePath);
  expect(bytes.length).toBeGreaterThan(1000);
});

test("split into ZIP", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Split", exact: true }).first().click();
  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  await input.setInputFiles(path.join(samples, "report.pdf"));
  await expect(page.getByText("This file has 6 pages.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Each page" }).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: /Split & download/i }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/\.zip$/i);
  const savePath = path.resolve("test-results", download.suggestedFilename());
  await fs.promises.mkdir(path.dirname(savePath), { recursive: true });
  await download.saveAs(savePath);
  const bytes = await fs.promises.readFile(savePath);
  expect(bytes.length).toBeGreaterThan(100);
});

test("redact and verify text is gone", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Redact", exact: true }).first().click();
  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  await input.setInputFiles(path.join(samples, "contract.pdf"));
  await expect(page.getByText(/Page 1 of 2/i)).toBeVisible();

  const overlay = page.locator("div.touch-none").first();
  await expect(overlay.getByRole("img", { name: "Page 1" })).toBeVisible();
  const box = await overlay.boundingBox();
  if (!box) throw new Error("No overlay box");
  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.30);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.72, box.y + box.height * 0.34);
  await page.mouse.up();
  await page.mouse.move(box.x + box.width * 0.18, box.y + box.height * 0.35);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.55, box.y + box.height * 0.39);
  await page.mouse.up();

  await expect(page.locator("dd").first()).toHaveText("2");
  await page.getByRole("button", { name: "Next" }).click();
  await expect(overlay.getByRole("img", { name: "Page 2" })).toBeVisible();
  const box2 = await overlay.boundingBox();
  if (!box2) throw new Error("No overlay box on page 2");
  await page.mouse.move(box2.x + box2.width * 0.18, box2.y + box2.height * 0.24);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width * 0.75, box2.y + box2.height * 0.28);
  await page.mouse.up();
  await page.mouse.move(box2.x + box2.width * 0.18, box2.y + box2.height * 0.28);
  await page.mouse.down();
  await page.mouse.move(box2.x + box2.width * 0.60, box2.y + box2.height * 0.32);
  await page.mouse.up();

  await expect(page.locator("dd").first()).toHaveText("4");
  const downloadPromise = page.waitForEvent("download", { timeout: 60000 });
  await page.getByRole("button", { name: /Apply redaction & download/i }).click();
  const download = await downloadPromise;
  const savePath = path.resolve("test-results", download.suggestedFilename());
  await fs.promises.mkdir(path.dirname(savePath), { recursive: true });
  await download.saveAs(savePath);
  const bytes = await fs.promises.readFile(savePath);
  const latin = bytes.toString("latin1");
  expect(latin).not.toContain("alex.morgan@example.com");
  expect(latin).not.toContain("555-013-2048");
  expect(latin).not.toContain("alex.backup@example.com");
  expect(bytes.length).toBeGreaterThan(1000);
});

test("no external network requests from the built app", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.startsWith("http://") || url.startsWith("https://")) requests.push(url);
  });
  await page.goto(fileUrl());
  await page.waitForTimeout(1000);
  expect(requests).toEqual([]);
});

test("sidebar shows translated tool names, not raw i18n keys", async ({ page }) => {
  await page.goto(fileUrl());
  const nav = page.getByRole("navigation", { name: "Tools" });
  await expect(nav.getByRole("button", { name: "Images to PDF", exact: true })).toBeVisible();
  await expect(nav.getByRole("button", { name: "PDF to images", exact: true })).toBeVisible();
  await expect(page.getByText(/^(tools|descriptions)\./)).toHaveCount(0);
});

test("saved signature is remembered and signs several PDFs in one click", async ({ page }) => {
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=",
    "base64",
  );
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Sign", exact: true }).first().click();
  await page.getByLabel("Upload signature PNG").setInputFiles({ name: "my-signature.png", mimeType: "image/png", buffer: png });
  await expect(page.getByRole("heading", { name: "Your saved signature" })).toBeVisible();

  // Reopen the app: the signature must still be there.
  await page.reload();
  await page.getByRole("button", { name: "Sign", exact: true }).first().click();
  await expect(page.getByRole("heading", { name: "Your saved signature" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign instantly" })).toHaveAttribute("aria-pressed", "true");

  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    input.setInputFiles([path.join(samples, "invoice.pdf"), path.join(samples, "contract.pdf")]),
  ]);
  expect(download.suggestedFilename()).toBe("signed-pdfs.zip");
  await expect(page.getByText("Signed 2 files.")).toBeVisible();

  // Forget removes it.
  await page.getByRole("button", { name: "Forget" }).click();
  await expect(page.getByRole("heading", { name: "Save your signature once" })).toBeVisible();
});

test("PDF to Word produces an editable .docx with the document text", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "PDF to Word", exact: true }).first().click();
  const input = page.locator("input[type=\"file\"][accept*=\"pdf\"]").first();
  const [download] = await Promise.all([page.waitForEvent("download"), input.setInputFiles(path.join(samples, "report.pdf"))]);
  expect(download.suggestedFilename()).toBe("report.docx");
  const savePath = path.resolve("test-results", "report.docx");
  await download.saveAs(savePath);
  const xml = strFromU8(unzipSync(new Uint8Array(await fs.promises.readFile(savePath)))["word/document.xml"]);
  expect(xml).toContain("Quarterly report");
  expect(xml).toContain("Section 6");
  await expect(page.getByText(/6 pages, \d+ paragraphs/)).toBeVisible();
});

test("Word to PDF previews the document and downloads a rendered PDF", async ({ page }) => {
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Word to PDF", exact: true }).first().click();
  await page.locator("input[type=\"file\"][accept*=\"docx\"]").first().setInputFiles(path.join(samples, "proposal.docx"));
  const preview = page.frameLocator("iframe[title='Document preview']");
  await expect(preview.getByRole("heading", { name: "Project proposal" })).toBeVisible();
  await expect(preview.getByText("مقترح المشروع")).toBeVisible();
  // Arabic paragraphs get right-to-left direction automatically
  const dir = await preview.getByText("يعمل هذا التطبيق").evaluate((el) => getComputedStyle(el).direction);
  expect(dir).toBe("rtl");

  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  expect(download.suggestedFilename()).toBe("proposal.pdf");
  const savePath = path.resolve("test-results", "proposal.pdf");
  await download.saveAs(savePath);
  const bytes = await fs.promises.readFile(savePath);
  expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
  // A blank white A4 page compresses to a few tens of KB; real rendered content is much larger.
  expect(bytes.length).toBeGreaterThan(60_000);
  await expect(page.getByText("PDF downloaded.")).toBeVisible();
});

test("Word to PDF splits a long document across several A4 pages", async ({ page }) => {
  const paras = Array.from({ length: 150 }, (_, i) => new Paragraph(`Paragraph ${i + 1}: offline conversion keeps every line of a long document.`));
  const buffer = Buffer.from(await Packer.toArrayBuffer(new Document({ sections: [{ children: paras }] })));
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Word to PDF", exact: true }).first().click();
  await page.locator("input[type=\"file\"][accept*=\"docx\"]").first().setInputFiles({ name: "long.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer });
  await expect(page.frameLocator("iframe[title='Document preview']").getByText("Paragraph 150:")).toBeAttached();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download PDF" }).click()]);
  const pdf = await PDFDocument.load(await fs.promises.readFile(await download.path()));
  expect(pdf.getPageCount()).toBeGreaterThanOrEqual(3);
});

/** Inflated content streams of one page, for checking what was drawn. */
async function pageContent(bytes: Uint8Array, index: number): Promise<string> {
  const { unzlibSync } = await import("fflate");
  const doc = await PDFDocument.load(bytes);
  const node = doc.getPage(index).node;
  const contents = node.Contents();
  const refs: unknown[] = contents && "asArray" in contents ? (contents as unknown as { asArray(): unknown[] }).asArray() : [contents];
  return refs
    .map((r) => {
      const s = (r && typeof r === "object" && "getContents" in r ? r : doc.context.lookup(r as never)) as unknown as { getContents(): Uint8Array; dict: { toString(): string } };
      const raw = s.getContents();
      return Buffer.from(/FlateDecode/.test(s.dict.toString()) ? unzlibSync(raw) : raw).toString("latin1");
    })
    .join("\n");
}

function hexOf(text: string) {
  return Buffer.from(text, "latin1").toString("hex").toUpperCase();
}

test("Edit PDF replaces a line, adds Arabic text and can flatten the page", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 1400 }); // the whole page fits, so every point can be clicked
  await page.goto(fileUrl());
  await page.getByRole("button", { name: "Edit PDF", exact: true }).first().click();
  await page.locator("input[type=\"file\"][accept*=\"pdf\"]").first().setInputFiles(path.join(samples, "invoice.pdf"));
  await expect(page.getByRole("img", { name: "Page 1" })).toBeVisible();

  // edit an existing line in place
  await page.getByRole("button", { name: "Edit line: Bill to: Alex Morgan" }).click();
  const box = page.getByRole("textbox", { name: "Text" });
  await expect(box).toHaveValue("Bill to: Alex Morgan");
  await box.fill("Bill to: Jordan Lee");
  await box.press("Enter");
  await expect(page.getByTestId("edit-text-item")).toHaveText("Bill to: Jordan Lee");

  // add Arabic text somewhere empty
  await page.getByRole("button", { name: "Add text" }).click();
  const surface = page.getByTestId("edit-page");
  const sb = await surface.boundingBox();
  if (!sb) throw new Error("no page box");
  await page.mouse.click(sb.x + sb.width * 0.15, sb.y + sb.height * 0.6);
  await page.getByRole("textbox", { name: "Text" }).fill("تمت المراجعة");
  await page.getByRole("textbox", { name: "Text" }).press("Enter");

  // white-out a region
  await page.getByRole("button", { name: "White-out" }).click();
  await page.mouse.move(sb.x + sb.width * 0.6, sb.y + sb.height * 0.75);
  await page.mouse.down();
  await page.mouse.move(sb.x + sb.width * 0.9, sb.y + sb.height * 0.8);
  await page.mouse.up();
  await expect(page.getByTestId("edit-count")).toHaveText("3");

  const save = async () => {
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save & download" }).click()]);
    expect(download.suggestedFilename()).toBe("invoice-edited.pdf");
    const p = path.resolve("test-results", `edit-${Date.now()}.pdf`);
    await fs.promises.mkdir(path.dirname(p), { recursive: true });
    await download.saveAs(p);
    return new Uint8Array(await fs.promises.readFile(p));
  };

  const edited = await save();
  const content = await pageContent(edited, 0);
  expect(content).toContain(`<${hexOf("Bill to: Jordan Lee")}>`);
  expect(content).toMatch(/\/Image-\d+ Do/); // the Arabic text, rendered by the browser
  expect((content.match(/1 1 1 rg/g) ?? []).length).toBeGreaterThanOrEqual(2); // cover + white-out

  await page.getByRole("checkbox", { name: /Flatten edited pages/ }).check();
  const flat = await save();
  const flatContent = await pageContent(flat, 0);
  expect(flatContent).not.toContain("Tj");
  expect(flatContent).toMatch(/Do/);
  expect((await PDFDocument.load(flat)).getPageCount()).toBe(1);
});
