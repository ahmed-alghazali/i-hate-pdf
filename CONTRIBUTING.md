# Contributing

Thanks for your interest in I Hate PDF.

## Development

```bash
npm install
npm run dev
```

## Before opening a pull request

- Keep the app fully offline. Do not add CDN links, remote fonts, analytics, or network calls.
- Keep the production build as a single `dist/index.html` that works from `file://`.
- Put PDF logic in `src/core/` as pure functions when possible, and add tests in `tests/unit/`.
- Run the checks:

```bash
npm run lint
npm test
npm run build
npx playwright install chromium   # first time only
npm run test:e2e
```

## Adding a tool

1. Add the core logic in `src/core/`.
2. Add a UI in `src/tools/<tool-name>/`.
3. Register it in `src/App.tsx`, `src/tools/home/Home.tsx` and `ToolId` in `src/store/appStore.ts`. Tool ids are kebab-case (`images-to-pdf`); their translation keys in `src/i18n/*.json` are the camelCase form (`imagesToPdf`), via `toolKey()`.
4. Add or update tests and sample data if needed.

## License

By contributing, you agree that your contributions will be licensed under the MIT License.
