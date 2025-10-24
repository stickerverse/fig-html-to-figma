# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

This is a comprehensive web-to-Figma conversion system with three main components:

1. **Node.js Server (`server/`)** - Headless browser automation service using Playwright
2. **Figma Plugin (`plugin/`)** - Native Figma plugin for importing web content
3. **Chrome Extension (`chrome-extension/`)** - Browser extension for direct webpage scanning

The system converts live websites into Figma designs by extracting DOM structure, computed styles, and layout information.

## Build Commands

```bash
# Install dependencies (includes Playwright browsers)
npm install

# Start development server (localhost:8787)
npm run dev

# Build Figma plugin for distribution
npm run build

# Start production server
npm start
```

**Critical**: The build process includes a post-build script that copies `dist/plugin/main.js` to `plugin/main.js` for Figma compatibility.

## Architecture

### Server Component (`server/index.ts`)
- **Browser Automation**: Uses Playwright's Chromium for headless rendering
- **Two Main Endpoints**:
  - `POST /render` - HTML/URL processing with full DOM analysis
  - `POST /render-image` - Image analysis with OCR and computer vision
- **Style Extraction**: Comprehensive `getComputedStyle()` and `getBoundingClientRect()` analysis
- **Vision Processing**: Custom UI element detection in `server/vision.ts` using Sharp for image processing

### Figma Plugin (`plugin/`)
- **main.ts**: Plugin logic handling three import types:
  - `IMPORT_HTML` - Direct HTML/URL import
  - `IMPORT_IMAGE` - Screenshot import with OCR
  - `IMPORT_FROM_EXTENSION` - Data from Chrome extension
- **ui.html**: Plugin interface with options for different import methods
- **Key Functions**: `buildTree()` recursively converts server JSON to Figma nodes

### Chrome Extension (`chrome-extension/`)
- **manifest.json**: Manifest v3 with `<all_urls>` permissions for universal scanning
- **content.js**: Injected script performing comprehensive DOM analysis
- **popup.js**: Extension UI with scanning options and server communication
- **background.js**: Service worker handling tab management and data processing

## Data Flow Architecture

1. **Chrome Extension** → Scans live DOM → Extracts computed styles/layout
2. **Local Server** → Receives data → Processes with Playwright → Returns Figma JSON
3. **Figma Plugin** → Receives JSON → Builds native Figma nodes → Renders in canvas

## Communication Protocols

### Extension ↔ Server
- Extension sends: `{ html, pageInfo, elements, scanOptions }`
- Server responds: `{ ok: true, tree: FigmaNodeJSON }`

### Server ↔ Plugin
- Plugin sends: `{ html?, url?, metadata? }`
- Server processes via Playwright evaluation
- Returns: Structured `FigmaNodeJSON` tree

## Key Technical Details

### Style Data Extraction
The server's browser evaluation extracts comprehensive computed styles including:
- Layout properties (position, display, flexbox)
- Typography (fontFamily, fontSize, lineHeight, letterSpacing)
- Visual effects (backgroundColor, borderRadius, boxShadow, opacity)
- Spacing (margin, padding with individual sides)

### Figma Node Mapping
- **TEXT nodes**: Single text content with font properties
- **RECTANGLE nodes**: Images and basic shapes
- **FRAME nodes**: Containers with auto-layout support
- **Auto-layout**: Mapped from CSS flexbox properties

### Browser Compatibility
- Chrome extension uses Manifest V3
- Content scripts run at `document_idle` for complete DOM analysis
- Service worker handles cross-tab communication and data persistence

## Development Workflow

1. Start server: `npm run dev` (required for all plugin functionality)
2. Build plugin: `npm run build` (after any TypeScript changes)
3. Load plugin in Figma via **Plugins → Development → Import plugin from manifest**
4. Install Chrome extension in developer mode for browser scanning

## Error Handling

- Server validates HTML/image data before processing
- Plugin shows user notifications for import status
- Chrome extension includes fallback communication methods
- All components gracefully handle server unavailability

## Network Configuration

- **Development**: Server runs on `localhost:8787`
- **Figma Plugin**: Allows `devAllowedDomains: ["http://localhost:8787"]`
- **Chrome Extension**: Requires `host_permissions: ["http://localhost:8787/*", "<all_urls>"]`
- **CORS**: Server configured for cross-origin requests from Figma and Chrome extension

## Critical Dependencies

- **Playwright**: Browser automation (requires `npx playwright install chromium`)
- **Tesseract.js**: OCR text extraction from images
- **Sharp**: Image processing for computer vision analysis
- **Color-thief-node**: Dominant color extraction from UI elements