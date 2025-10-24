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

The service listens on `http://localhost:8787` with two endpoints:

### HTML/URL Rendering
`POST /render` accepts a JSON body:

```json
{
  "url": "https://example.com",
  "viewport": { "width": 1440, "height": 1024 }
}
```

You may also send raw HTML via the `html` field. The response includes the normalized tree suitable for Figma ingestion.

### Image Import with OCR
`POST /render-image` accepts a JSON body:

```json
{
  "image": "data:image/png;base64,...",
  "runOcr": true,
  "analysis": {
    "elements": [
      {
        "type": "button",
        "bounds": {"x": 100, "y": 200, "width": 120, "height": 40},
        "text": "Submit",
        "style": {"backgroundColor": "#007AFF", "textColor": "#FFFFFF"}
      }
    ]
  }
}
```

- `image`: Base64-encoded data URL of the screenshot
- `runOcr`: Whether to run OCR text detection (default: true)
- `analysis`: Optional pre-analyzed UI elements (for AI-based detection)

## Using the Figma plugin

1. Run `npm run build` to compile the TypeScript sources (copies `dist/plugin/main.js` into `plugin/main.js` for the manifest).
2. In Figma, choose **Plugins → Development → Import plugin from manifest…** and select `plugin/manifest.json`.
3. Launch the plugin. The UI provides two import methods:
   - **HTML/URL Import**: Paste HTML source or a URL, then click **Import HTML / URL**
   - **Image Import**: Select a PNG/JPEG/WebP file, optionally enable OCR, then click **Import Image**
   
Make sure the Node service is running first (`npm run dev`).

## Implementation notes

### HTML/URL Import
- Fonts must exist on the machine running the Figma plugin; otherwise Figma will substitute fallbacks and spacing may drift.
- Box shadows, radii, background fills, and auto layout directions are mapped directly from computed CSS.
- Non-flex and absolutely positioned DOM subtrees are kept as absolute frames for fidelity.

### Image Import
- **Computer Vision Detection**: Automatically detects UI elements using edge detection and shape analysis
  - Buttons: Identified by aspect ratio, size, and contrast patterns
  - Input fields: Detected based on rectangular shape and typical dimensions
  - Images: Recognized by high entropy content
  - Containers: Larger rectangular regions that contain other elements
- **Color Extraction**: Extracts dominant colors and background colors for each detected element
- **Shape Analysis**: Detects rounded corners and estimates border radius
- **Hierarchy Building**: Automatically nests child elements within parent containers
- **OCR Text Detection**: Uses Tesseract.js with 60% confidence threshold
  - Creates editable text layers overlaid on the screenshot
  - Text sizing estimated from bounding box height (fontSize ≈ height × 0.72)
- **AI Integration Ready**: Supports pre-analyzed UI elements from vision models (Claude, GPT-4V)
