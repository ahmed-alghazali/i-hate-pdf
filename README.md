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

1. Go to the [Releases page](../../releases/latest) and download `i-hate-pdf.html`.
2. Double-click the file. It opens in your browser.
3. Drop in a PDF and pick a tool.

That's it. There is nothing to install.

## Tools

| Tool | What it does |
|---|---|
| Merge | Combine several PDFs into one, in the order you choose |
| Split | Extract page ranges or split every N pages |
| Organize | Reorder, rotate and delete pages with drag and drop |
| Compress | Shrink large PDFs (image-based, with a quality slider) |
| Sign | Draw or upload a signature and place it on any page |
| Redact | Permanently black out sensitive text (pages are flattened so the text cannot be recovered) |
| Images to PDF | Turn JPG and PNG photos into one PDF |
| PDF to images | Export every page as PNG or JPG in a ZIP |
| Clean metadata | Remove author, creator and other hidden details |

Available in English and Arabic (right-to-left supported).

## Screenshots

| Merge | Organize pages |
|---|---|
| ![Merge](docs/screenshots/02-merge.png) | ![Organize](docs/screenshots/03-organize.png) |

| Sign | Redact |
|---|---|
| ![Sign](docs/screenshots/04-sign.png) | ![Redact](docs/screenshots/05-redact.png) |

## Privacy

- All processing happens in your browser with JavaScript.
- No network requests are made after the page loads. There are no analytics, fonts or scripts loaded from other sites.
- Files are never stored. Close the tab and they are gone.

## Build from source

Requires Node.js 20 or newer.

```bash
git clone https://github.com/YOUR-USERNAME/i-hate-pdf.git
cd i-hate-pdf
npm install
npm run dev        # development server
npm run build      # creates dist/index.html (single file, works offline)
npm test           # unit tests
npm run screenshots  # regenerates docs/screenshots
```

## Built with

React, TypeScript, Vite, Tailwind CSS, [pdf-lib](https://pdf-lib.js.org/), [PDF.js](https://mozilla.github.io/pdf.js/), dnd-kit, fflate, Vitest and Playwright.

## Limitations

- Password-protected PDFs cannot be opened or created yet.
- Compress and Redact turn pages into images, so text in those pages is no longer selectable. This is what makes redaction permanent.
- Very large files (over roughly 300 MB) may be slow, depending on your computer's memory.

## Roadmap

- [ ] Add and remove PDF passwords
- [ ] Page numbers and watermarks
- [ ] OCR for scanned documents
- [ ] Desktop app version

## License

MIT License. Copyright (c) 2026 YOUR FULL NAME. See [LICENSE](LICENSE).
