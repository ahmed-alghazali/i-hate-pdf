# I Hate PDF

**Every PDF job, done privately on your own computer.**
Merge, split, reorder, compress, sign, redact and convert PDFs. No upload, no account, no internet needed.

![License: MIT](https://img.shields.io/badge/license-MIT-blue)
![Works offline](https://img.shields.io/badge/works-offline-brightgreen)
![No tracking](https://img.shields.io/badge/tracking-none-lightgrey)

![I Hate PDF home screen](docs/screenshots/01-home.png)

## Why this exists

Most free PDF websites ask you to upload contracts, invoices and ID scans to a server you know nothing about. I Hate PDF runs entirely inside your browser. Your files never leave your computer, and you can turn off your Wi-Fi and it still works.

## Download and use (30 seconds)

1. Go to the [Releases page](https://github.com/ahmed-idriss-alghazali/i-hate-pdf/releases/latest) and download `i-hate-pdf.html`.
2. Double-click the file. It opens in your browser.
3. Drop in a PDF and pick a tool.

That's it. There is nothing to install.

## Tools

| Tool | What it does |
|---|---|
| Merge | Combine several PDFs into one, in the order you choose |
| Split | Extract page ranges, split every N pages, or export each page |
| Organize | Reorder, rotate, delete and export pages with drag and drop |
| Compress | Shrink PDFs by rebuilding pages as images (quality slider) |
| Edit PDF | Click any line to change its text, add new text anywhere (English or Arabic), white-out content, optionally flatten edited pages |
| PDF to Word | Turn a PDF into an editable Word .docx (paragraphs, headings, bold/italic, Arabic right-to-left) |
| Word to PDF | Preview a .docx and download it as a PDF in one click, or print / save as PDF for selectable text |
| Sign | Draw, type, or upload a signature and place it on pages. Save your signature once and sign one or many PDFs with a single click |
| Redact | Permanently black out sensitive content (pages are flattened so text cannot be recovered) |
| Images to PDF | Turn JPG and PNG images into one PDF |
| PDF to images | Export pages as PNG or JPG and download as a ZIP |
| Clean metadata | View and remove author, title, creator, producer and dates |

Available in English and Arabic (full right-to-left layout). Light and dark themes follow your system setting by default, or can be picked manually.

## Screenshots

| Merge | Organize pages |
|---|---|
| ![Merge](docs/screenshots/02-merge.png) | ![Organize](docs/screenshots/03-organize.png) |

| Sign | Redact |
|---|---|
| ![Sign](docs/screenshots/04-sign.png) | ![Redact](docs/screenshots/05-redact.png) |

| Edit PDF | Word to PDF |
|---|---|
| ![Edit PDF](docs/screenshots/07-edit.png) | ![Word to PDF](docs/screenshots/08-word-to-pdf.png) |

| Arabic (right-to-left) |
|---|
| ![Arabic right-to-left layout](docs/screenshots/06-arabic-rtl.png) |

## Privacy

- All processing happens in your browser with JavaScript.
- The built app makes no network requests (no analytics, no remote fonts, no CDN scripts).
- Files are held in memory only. Close the tab and they are gone.

## Build from source

Requires Node.js 20.19 or newer (22 LTS recommended).

```bash
git clone https://github.com/ahmed-idriss-alghazali/i-hate-pdf.git
cd i-hate-pdf
npm install
npm run dev          # development server
npm run build        # creates dist/index.html (single file, works offline)
npm test             # unit tests
npm run test:e2e     # Playwright end-to-end tests (build first)
npm run samples      # regenerate sample PDFs/images
npm run screenshots  # regenerate docs/screenshots (build + samples first)
```

## Releasing

Releases are built by GitHub Actions when a `v*` tag is pushed. The workflow runs lint, unit and E2E tests, builds `dist/index.html`, renames it to `i-hate-pdf.html` and attaches it to a **draft** GitHub Release for review.

```bash
npm run release:artifact   # local build -> ./i-hate-pdf.html
git tag v1.0.0
git push origin v1.0.0     # triggers .github/workflows/release.yml
```

Then open the draft on the Releases page, check the notes, and publish.

## Built with

React, TypeScript, Vite, Tailwind CSS, [pdf-lib](https://pdf-lib.js.org/), [PDF.js](https://mozilla.github.io/pdf.js/), dnd-kit, fflate, [docx](https://docx.js.org/), [mammoth](https://github.com/mwilliamson/mammoth.js), Zustand, i18next, Vitest and Playwright.

## Limitations

- Password-protected PDFs cannot be opened or created yet.
- Compress and Redact rebuild pages as images, so text in those pages is no longer selectable/searchable. This is intentional for redaction (it makes removal permanent).
- Edit PDF redraws changed lines with a standard font (Helvetica, Times or Courier), so they may look slightly different from the original font. Arabic and other non-Latin text is placed as a high-resolution image. Unless you tick "Flatten edited pages", the original text remains in the file under a white box.
- PDF to Word rebuilds paragraphs from the text on each page. Tables, columns and exact positioning are not reproduced; scanned pages become images (no OCR).
- Word to PDF supports .docx only (not the old .doc). Its one-click download saves pages as images; use "Print / Save as PDF" for selectable text. Layout is close to Word but not identical (headers, footers and exact spacing may differ).
- The saved signature is kept in this browser's local storage on your computer. Clearing site data, or opening the file in another browser, forgets it.
- Very large files can be slow or memory-heavy depending on your device.
- The built single-file app is large (~4.5 MB, ~2.1 MB gzipped) because the PDF engine and fonts are bundled for offline use.
- Tested in Chromium-based browsers (Chrome, Edge). Opening the file directly (`file://`) is supported; the PDF engine runs in an inline classic Web Worker so no server is needed.

## Roadmap

- [ ] Open and create password-protected PDFs
- [ ] Page numbers and watermarks
- [ ] OCR for scanned documents

## License

MIT License. Copyright (c) 2026 Ahmed Alghazali. See [LICENSE](LICENSE).
