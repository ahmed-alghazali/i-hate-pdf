import { chromium, type Page } from "@playwright/test";
import path from "node:path";
import fs from "node:fs/promises";
import { pathToFileURL } from "node:url";

const dist = path.resolve("dist/index.html");
const samples = path.resolve("sample-data");
const outDir = path.resolve("docs/screenshots");

async function ensureOut() { await fs.mkdir(outDir, { recursive: true }); }

async function shot(page: Page, name: string) {
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(outDir, name), fullPage: false });
  console.log("saved", name);
}

async function main() {
  await ensureOut();
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const url = pathToFileURL(dist).href;

  await page.goto(url);
  await page.waitForLoadState("networkidle").catch(()=>{});
  await page.waitForTimeout(800);
  await shot(page, "01-home.png");

  // Merge
  await page.getByRole("button", { name: "Merge", exact: true }).first().click();
  await page.waitForTimeout(300);
  const mergeInput = page.locator('input[type="file"][accept*="pdf"]').first();
  await mergeInput.setInputFiles([path.join(samples,"invoice.pdf"), path.join(samples,"contract.pdf"), path.join(samples,"report.pdf")]);
  await page.getByText("3 files", { exact: true }).waitFor({ timeout: 30000 });
  await shot(page, "02-merge.png");

  // Organize
  await page.getByRole("button", { name: "Organize", exact: true }).first().click();
  await page.waitForTimeout(300);
  const orgInput = page.locator('input[type="file"][accept*="pdf"]').first();
  await orgInput.setInputFiles(path.join(samples,"report.pdf"));
  // Wait for every thumbnail to render, then rotate just one page and select another.
  await page.locator("main img[alt^='Page ']").nth(5).waitFor({ state: "visible", timeout: 30000 });
  // Nearest ancestor of the page's checkbox that also holds its rotate buttons = that page's card.
  const card = (n: number) =>
    page
      .getByRole("checkbox", { name: `Select page ${n}`, exact: true })
      .locator("xpath=ancestor::div[.//button[@aria-label='Rotate right']][1]");
  await card(2).getByRole("button", { name: "Rotate right", exact: true }).click();
  await page.getByRole("checkbox", { name: "Select page 4", exact: true }).check();
  await page.waitForTimeout(400);
  await shot(page, "03-organize.png");

  // Sign
  await page.getByRole("button", { name: "Sign", exact: true }).first().click();
  await page.waitForTimeout(300);
  const signInput = page.locator('input[type="file"][accept*="pdf"]').first();
  await signInput.setInputFiles(path.join(samples,"contract.pdf"));
  await page.waitForTimeout(1200);
  // type signature
  const typeBtn = page.getByRole("button", { name: "Type", exact: true }).first();
  if (await typeBtn.isVisible().catch(()=>false)) {
    await typeBtn.click();
    const nameInput = page.getByPlaceholder(/Type your name/i).first();
    if (await nameInput.isVisible().catch(()=>false)) { await nameInput.fill("Alex Morgan"); }
    const useBtn = page.getByRole("button", { name: /Use signature/i }).first();
    if (await useBtn.isVisible().catch(()=>false)) await useBtn.click();
    await page.waitForTimeout(400);
  }
  await shot(page, "04-sign.png");

  // Redact
  await page.getByRole("button", { name: "Redact", exact: true }).first().click();
  await page.waitForTimeout(300);
  const redactInput = page.locator('input[type="file"][accept*="pdf"]').first();
  await redactInput.setInputFiles(path.join(samples,"contract.pdf"));
  await page.locator("div.touch-none img").waitFor({ state: "visible", timeout: 30000 });
  // draw a redaction box over the email/phone area by dragging on the overlay
  const overlay = page.locator('div.touch-none').first();
  if (await overlay.isVisible().catch(()=>false)) {
    const box = await overlay.boundingBox();
    if (box) {
      // Fractions of the rendered contract.pdf page (US Letter): email value, then phone value.
      const drag = async (x0: number, y0: number, x1: number, y1: number) => {
        await page.mouse.move(box.x + box.width * x0, box.y + box.height * y0);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width * x1, box.y + box.height * y1, { steps: 4 });
        await page.mouse.up();
      };
      await drag(0.2, 0.174, 0.45, 0.196);
      await drag(0.14, 0.198, 0.31, 0.22);
      await page.waitForTimeout(300);
    }
  }
  await shot(page, "05-redact.png");

  // Edit PDF: change a line in place and add a new note
  await page.getByRole("button", { name: "Edit PDF", exact: true }).first().click();
  await page.locator('input[type="file"][accept*="pdf"]').first().setInputFiles(path.join(samples, "invoice.pdf"));
  await page.getByRole("img", { name: "Page 1" }).waitFor({ timeout: 30000 });
  await page.getByRole("button", { name: "Edit line: Bill to: Alex Morgan" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("Bill to: Jordan Lee");
  await page.getByRole("textbox", { name: "Text" }).press("Enter");
  await page.getByRole("button", { name: "Edit line: Total: $99.00" }).click();
  await page.getByRole("textbox", { name: "Text" }).fill("Total: $120.00");
  await shot(page, "07-edit.png");
  await page.getByRole("textbox", { name: "Text" }).press("Enter");

  // Word to PDF preview
  await page.getByRole("button", { name: "Word to PDF", exact: true }).first().click();
  await page.locator('input[type="file"][accept*="docx"]').first().setInputFiles(path.join(samples, "proposal.docx"));
  await page.frameLocator("iframe[title='Document preview']").getByRole("heading", { name: "Project proposal" }).waitFor({ timeout: 30000 });
  await shot(page, "08-word-to-pdf.png");

  // Arabic RTL (optional)
  await page.getByRole("button", { name: "Home", exact: true }).first().click().catch(()=>{});
  // switch language
  const arBtn = page.getByRole("button", { name: "عربي" }).first();
  if (await arBtn.isVisible().catch(()=>false)) {
    await arBtn.click();
    await page.waitForTimeout(600);
    await shot(page, "06-arabic-rtl.png");
  }

  await context.close();
  await browser.close();
  console.log("Done.");
}

main().catch((e) => { console.error(e); process.exit(1); });
