# HTML → Figma Renderer

This repo contains a two-part pipeline that recreates live web layouts inside Figma by treating the browser DOM as the source of truth.

- `server/` – Node/Playwright service that renders a page headlessly, extracts computed layout/styles, and emits a Figma-friendly JSON tree.
- `plugin/` – Figma plugin that posts HTML/URL input to the service and builds the returned scene nodes (frames, text, rectangles, etc.).

## Prerequisites

- Node.js 18+
- Playwright browser binaries (`npx playwright install chromium`) after installing dependencies

## Running the renderer service

```sh
npm install
npm run dev
```

The service listens on `http://localhost:8787/render` and accepts a JSON body:

```json
{
  "url": "https://example.com",
  "viewport": { "width": 1440, "height": 1024 }
}
```

You may also send raw HTML via the `html` field. The response includes the normalized tree suitable for Figma ingestion.

## Using the Figma plugin

1. Run `npm run build` to compile the TypeScript sources (copies `dist/plugin/main.js` into `plugin/main.js` for the manifest).
2. In Figma, choose **Plugins → Development → Import plugin from manifest…** and select `plugin/manifest.json`.
3. Launch the plugin. Paste HTML source or a URL, then click **Import**. Make sure the Node service is running first.

## Implementation notes

- Fonts must exist on the machine running the Figma plugin; otherwise Figma will substitute fallbacks and spacing may drift.
- Box shadows, radii, background fills, and auto layout directions are mapped directly from computed CSS.
- Non-flex and absolutely positioned DOM subtrees are kept as absolute frames for fidelity.
