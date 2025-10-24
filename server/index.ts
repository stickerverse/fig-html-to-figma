import express, { Request, Response } from "express";
import { chromium, ChromiumBrowser } from "playwright";
import { createWorker, Worker as TesseractWorker } from "tesseract.js";
import { imageSize } from "image-size";
import { randomUUID } from "crypto";
import { detectUIElements } from "./vision";
import { 
  createYogaTree, 
  calculateYogaLayout, 
  applyYogaLayoutToFigmaNode, 
  cleanupYogaTree,
  convertToFigmaAutoLayout,
  type YogaNodeData 
} from "./yoga-layout";

const app = express();
app.use(express.json({ limit: "50mb" }));

app.use((req, res, next) => {
  res.header("Access-Control-Allow-Origin", "*");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.header("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  if (req.method === "OPTIONS") {
    res.sendStatus(204);
    return;
  }
  next();
});

type SolidPaint = {
  type: "SOLID";
  color: { r: number; g: number; b: number };
  opacity?: number;
};

type ImagePaint = {
  type: "IMAGE";
  dataURL: string;
  scaleMode?: "FILL" | "FIT" | "TILE" | "STRETCH";
};

type GradientPaint = {
  type: "GRADIENT_LINEAR";
  gradientStops: {
    position: number;
    color: { r: number; g: number; b: number; a?: number };
  }[];
  rotation?: number;
};

type NodePaint = SolidPaint | ImagePaint | GradientPaint;

type DropShadowEffect = {
  type: "DROP_SHADOW";
  x: number;
  y: number;
  blur: number;
  spread?: number;
  color: { r: number; g: number; b: number; a: number };
};

type FigmaNodeJSON = {
  id: string;
  type: "FRAME" | "RECTANGLE" | "TEXT" | "VECTOR" | "GROUP";
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  opacity?: number;
  cornerRadius?: number | { tl: number; tr: number; br: number; bl: number };
  strokes?: NodePaint[];
  fills?: NodePaint[];
  effects?: DropShadowEffect[];
  text?: {
    content: string;
    fontFamily: string;
    fontSize: number;
    fontWeight: number;
    lineHeightPx?: number;
    letterSpacingPx?: number;
    textCase?: "UPPER" | "LOWER" | "TITLE";
  };
  children?: FigmaNodeJSON[];
  autolayout?: {
    enabled: boolean;
    direction: "HORIZONTAL" | "VERTICAL";
    gap: number;
    padding: { t: number; r: number; b: number; l: number };
    align: "START" | "CENTER" | "END" | "SPACE_BETWEEN";
  };
};

type RenderRequestBody = {
  html?: string;
  url?: string;
  viewport?: { width: number; height: number };
};

type Bounds = { x: number; y: number; width: number; height: number };

type ImageElementStyle = {
  backgroundColor?: string;
  textColor?: string;
  cornerRadius?: number;
  fontSize?: number;
  fontFamily?: string;
  opacity?: number;
};

export type ImageAnalysisElement = {
  type: "text" | "button" | "image" | "container" | "icon";
  bounds: Bounds;
  text?: string;
  imageDataURL?: string;
  style?: ImageElementStyle;
  children?: ImageAnalysisElement[];
};

type ImageAnalysis = {
  elements: ImageAnalysisElement[];
};

type ImageRenderRequestBody = {
  image?: string;
  analysis?: ImageAnalysis;
  runOcr?: boolean;
};

type TesseractLine = {
  text: string;
  confidence: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
};

let browserPromise: Promise<ChromiumBrowser> | null = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
};

let ocrWorkerPromise: Promise<TesseractWorker> | null = null;

const getOcrWorker = async () => {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const worker = await createWorker("eng");
      await worker.load();
      await worker.reinitialize("eng");
      await worker.setParameters({ preserve_interword_spaces: "1" });
      return worker;
    })();
  }
  return ocrWorkerPromise;
};

app.post("/render", async (req: Request<unknown, unknown, RenderRequestBody>, res: Response) => {
  const { html, url, viewport = { width: 1440, height: 1024 } } = req.body;

  if (!html && !url) {
    res.status(400).json({ error: "Provide html or url" });
    return;
  }

  const browser = await getBrowser();
  const page = await browser.newPage({ viewport });

  try {
    if (html) {
      await page.setContent(html, { waitUntil: "load" });
    } else if (url) {
      await page.goto(url, { waitUntil: "networkidle" });
    }

    await page.addStyleTag({
      content: `*{animation:none!important;transition:none!important}`,
    });

    const tree = await page.evaluate(() => {
      function toRGB(color: any) {
        var match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (!match) return null;
        return {
          r: Number(match[1]) / 255,
          g: Number(match[2]) / 255,
          b: Number(match[3]) / 255,
          a: match[4] ? Number(match[4]) : 1,
        };
      }

      function parseShadow(shadow: any) {
        var match = shadow.match(/(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+(-?[\d.]+)px)?\s+(rgba?\([^)]+\))/);
        if (!match) return null;
        var offsetX = match[1], offsetY = match[2], blurRadius = match[3], spread = match[4], color = match[5];
        var rgb = toRGB(color);
        if (!rgb) return null;
        return {
          type: "DROP_SHADOW",
          x: parseFloat(offsetX),
          y: parseFloat(offsetY),
          blur: parseFloat(blurRadius),
          spread: spread ? parseFloat(spread) : 0,
          color: { r: rgb.r, g: rgb.g, b: rgb.b, a: rgb.a || 1 },
        };
      }

      function elToNode(element: any): any {
        // Get computed bounding box using getBoundingClientRect()
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;

        // Get all computed styles using getComputedStyle()
        const style = getComputedStyle(element as HTMLElement);
        
        // Enhanced element identification
        const name =
          element.id ||
          element.getAttribute("data-testid") ||
          element.getAttribute("aria-label") ||
          element.className ||
          element.tagName;

        // Extract comprehensive style data
        const computedData = {
          // Layout properties
          position: style.position,
          zIndex: style.zIndex,
          overflow: style.overflow,
          
          // Typography
          fontFamily: style.fontFamily,
          fontSize: parseFloat(style.fontSize),
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          lineHeight: style.lineHeight,
          letterSpacing: style.letterSpacing,
          textAlign: style.textAlign,
          textDecoration: style.textDecoration,
          textTransform: style.textTransform,
          color: style.color,
          
          // Background and borders
          backgroundColor: style.backgroundColor,
          backgroundImage: style.backgroundImage,
          backgroundSize: style.backgroundSize,
          backgroundPosition: style.backgroundPosition,
          backgroundRepeat: style.backgroundRepeat,
          borderColor: style.borderColor,
          borderWidth: style.borderWidth,
          borderStyle: style.borderStyle,
          borderRadius: style.borderRadius,
          
          // Spacing
          margin: style.margin,
          marginTop: style.marginTop,
          marginRight: style.marginRight,
          marginBottom: style.marginBottom,
          marginLeft: style.marginLeft,
          padding: style.padding,
          paddingTop: style.paddingTop,
          paddingRight: style.paddingRight,
          paddingBottom: style.paddingBottom,
          paddingLeft: style.paddingLeft,
          
          // Display and flexbox
          display: style.display,
          flexDirection: style.flexDirection,
          justifyContent: style.justifyContent,
          alignItems: style.alignItems,
          flexWrap: style.flexWrap,
          gap: style.gap,
          
          // Visual effects
          opacity: style.opacity,
          boxShadow: style.boxShadow,
          filter: style.filter,
          transform: style.transform,
          
          // Dimensions
          width: style.width,
          height: style.height,
          minWidth: style.minWidth,
          minHeight: style.minHeight,
          maxWidth: style.maxWidth,
          maxHeight: style.maxHeight,
        };

        const base: any = {
          id: (typeof crypto !== 'undefined' ? crypto.randomUUID() : Math.random().toString(36)),
          name: String(name),
          type: "RECTANGLE",
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.max(1, Math.round(rect.width)),
          height: Math.max(1, Math.round(rect.height)),
          opacity: parseFloat(computedData.opacity) || 1,
        };

        const fills: NodePaint[] = [];
        
        // Enhanced background handling
        const bgColor = computedData.backgroundColor;
        const bgImage = computedData.backgroundImage;
        
        // Handle background image first
        if (bgImage && bgImage !== "none" && bgImage.includes("url(")) {
          // Extract URL and create image fill if possible
          const urlMatch = bgImage.match(/url\(["']?([^"')]+)["']?\)/);
          if (urlMatch) {
            // Note: In production, you'd need to fetch and convert the image to base64
            console.log("Background image detected:", urlMatch[1]);
          }
        }
        
        // Handle solid background color
        if (
          bgColor &&
          bgColor !== "rgba(0, 0, 0, 0)" &&
          bgColor !== "transparent"
        ) {
          const rgb = toRGB(bgColor);
          if (rgb) {
            fills.push({
              type: "SOLID",
              color: { r: rgb.r, g: rgb.g, b: rgb.b },
              opacity: rgb.a,
            });
          }
        }

        // Enhanced border radius handling using computed styles
        const borderRadius = computedData.borderRadius;
        let radii: number[];
        
        if (borderRadius.includes('/')) {
          // Handle elliptical border radius (use horizontal values)
          radii = borderRadius.split('/')[0].split(' ').map(v => parseFloat(v || "0"));
        } else {
          radii = borderRadius.split(' ').map(v => parseFloat(v || "0"));
        }
        
        // Pad array to 4 values if needed
        while (radii.length < 4) {
          radii.push(radii[radii.length - 1] || 0);
        }
        
        radii = radii.map(value => Math.round(value));

        if (radii.some((value) => value > 0)) {
          const [tl, tr, br, bl] = radii;
          base.cornerRadius =
            tl === tr && tr === br && br === bl
              ? tl
              : { tl, tr, br, bl };
        }

        // Enhanced shadow handling
        const shadow = computedData.boxShadow;
        if (shadow && shadow !== "none") {
          const effect = parseShadow(shadow);
          if (effect) {
            base.effects = [effect];
          }
        }

        let derivedType: FigmaNodeJSON["type"] = "FRAME";
        let textPayload: FigmaNodeJSON["text"] | undefined;

        if (element.tagName === "IMG") {
          derivedType = "RECTANGLE";
        } else if (element.tagName === "SVG") {
          derivedType = "VECTOR";
        } else {
          const onlyText =
            element.childNodes.length === 1 &&
            element.childNodes[0].nodeType === Node.TEXT_NODE &&
            element.textContent?.trim();
          if (onlyText) {
            derivedType = "TEXT";
            
            // Enhanced text properties using comprehensive computed data
            const fontWeight = computedData.fontWeight;
            const lineHeight = computedData.lineHeight;
            const letterSpacing = computedData.letterSpacing;
            
            // Normalize font family (remove quotes and fallbacks)
            const fontFamily = computedData.fontFamily
              .split(',')[0]
              .trim()
              .replace(/['"]/g, '');
            
            // Convert line height to pixels if it's a number or percentage
            let lineHeightPx: number | undefined;
            if (lineHeight !== "normal") {
              if (lineHeight.endsWith("px")) {
                lineHeightPx = parseFloat(lineHeight);
              } else if (!isNaN(parseFloat(lineHeight))) {
                // Line height as a multiplier
                lineHeightPx = parseFloat(lineHeight) * computedData.fontSize;
              }
            }
            
            // Convert letter spacing to pixels
            let letterSpacingPx: number | undefined;
            if (letterSpacing !== "normal") {
              if (letterSpacing.endsWith("px")) {
                letterSpacingPx = parseFloat(letterSpacing);
              } else if (letterSpacing.endsWith("em")) {
                letterSpacingPx = parseFloat(letterSpacing) * computedData.fontSize;
              }
            }
            
            textPayload = {
              content: element.textContent ?? "",
              fontFamily: fontFamily,
              fontSize: computedData.fontSize,
              fontWeight: parseInt(String(fontWeight), 10) || 400,
              lineHeightPx: lineHeightPx,
              letterSpacingPx: letterSpacingPx,
              textCase:
                computedData.textTransform === "uppercase"
                  ? "UPPER"
                  : computedData.textTransform === "lowercase"
                  ? "LOWER"
                  : undefined,
            };
            
            // Add text color as fill
            const textColor = toRGB(computedData.color);
            if (textColor) {
              fills.push({
                type: "SOLID",
                color: { r: textColor.r, g: textColor.g, b: textColor.b },
                opacity: textColor.a,
              });
            }
          } else {
            derivedType = "FRAME";
          }
        }

        const children: any[] = [];
        if (derivedType !== "TEXT") {
          element.childNodes.forEach((child: any) => {
            if (child.nodeType === Node.ELEMENT_NODE) {
              const next = elToNode(child);
              if (next) children.push(next);
            }
          });
        }

        // Enhanced flexbox/autolayout detection using computed styles
        const display = computedData.display;
        const isFlex = display.includes("flex");
        const flexDirection: "HORIZONTAL" | "VERTICAL" = computedData.flexDirection === "row" ? "HORIZONTAL" : "VERTICAL";
        const gap = parseFloat(computedData.gap || "0");
        
        // Enhanced padding extraction
        const padding = {
          t: parseFloat(computedData.paddingTop || "0"),
          r: parseFloat(computedData.paddingRight || "0"),
          b: parseFloat(computedData.paddingBottom || "0"),
          l: parseFloat(computedData.paddingLeft || "0"),
        };
        
        // Enhanced alignment mapping
        let alignItems: "START" | "CENTER" | "END" | "SPACE_BETWEEN" = "START";
        const justifyContent = computedData.justifyContent;
        const alignItemsValue = computedData.alignItems;
        
        if (justifyContent === "center" || alignItemsValue === "center") {
          alignItems = "CENTER";
        } else if (justifyContent === "flex-end" || alignItemsValue === "flex-end") {
          alignItems = "END";
        } else if (justifyContent === "space-between") {
          alignItems = "SPACE_BETWEEN";
        }

        return {
          ...base,
          type: derivedType,
          fills: fills.length ? fills : undefined,
          text: textPayload,
          children: children.length ? children : undefined,
          autolayout:
            derivedType === "FRAME" && isFlex
              ? {
                  enabled: true,
                  direction: flexDirection,
                  gap,
                  padding,
                  align: alignItems,
                }
              : undefined,
        };
      };

      return elToNode(document.documentElement as Element);
    });

    res.json({ ok: true, tree });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    res.status(500).json({ error: message });
  } finally {
    await page.close();
  }
});

app.post("/render-yoga", async (req: Request<unknown, unknown, any>, res: Response) => {
  const { elements, pageInfo, viewport } = req.body;
  
  if (!elements || !Array.isArray(elements)) {
    res.status(400).json({ error: "Provide elements array from Chrome extension" });
    return;
  }
  
  try {
    // Process elements with Yoga layout engine
    const rootElement = {
      bounds: { x: 0, y: 0, width: viewport?.width || 1440, height: viewport?.height || 1024 },
      styles: { display: 'flex', flexDirection: 'column' },
      children: elements
    };
    
    // Create Yoga tree
    const yogaTree = createYogaTree(rootElement);
    
    // Calculate layout
    const layoutResult = calculateYogaLayout(yogaTree, viewport?.width, viewport?.height);
    
    // Convert to Figma structure
    const figmaTree = convertYogaLayoutToFigma(yogaTree, layoutResult, pageInfo);
    
    // Clean up Yoga nodes
    cleanupYogaTree(yogaTree);
    
    res.json({ ok: true, tree: figmaTree, layoutCalculated: true });
    
  } catch (error) {
    const message = error instanceof Error ? error.message : "Yoga layout calculation failed";
    res.status(500).json({ error: message });
  }
});

app.post("/render-image", async (req: Request<unknown, unknown, ImageRenderRequestBody>, res: Response) => {
  const { image, analysis, runOcr = true } = req.body;

  if (!image) {
    res.status(400).json({ error: "Provide image as a data URL" });
    return;
  }

  let buffer: Buffer;
  try {
    buffer = extractImageBuffer(image);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Invalid image payload";
    res.status(400).json({ error: message });
    return;
  }

  const size = imageSize(buffer);
  if (!size.width || !size.height) {
    res.status(400).json({ error: "Unable to determine image dimensions" });
    return;
  }

  const width = Math.round(size.width);
  const height = Math.round(size.height);

  const children: FigmaNodeJSON[] = [createScreenshotNode(image, width, height)];

  if (analysis && analysis.elements?.length) {
    children.push(...analysis.elements.map((element) => convertAnalysisElement(element)));
  } else {
    // Run computer vision to detect UI elements
    try {
      const detectedElements = await detectUIElements(buffer);
      children.push(...detectedElements.map((element) => convertAnalysisElement(element)));
    } catch (error) {
      const message = error instanceof Error ? error.message : "Vision detection failed";
      console.warn("Vision detection error:", message);
    }
    
    // Run OCR to detect text (if enabled)
    if (runOcr) {
      try {
        const ocrNodes = await runOcrOnImage(buffer);
        children.push(...ocrNodes);
      } catch (error) {
        const message = error instanceof Error ? error.message : "OCR failed";
        console.warn("OCR error:", message);
      }
    }
  }

  const root: FigmaNodeJSON = {
    id: randomUUID(),
    type: "FRAME",
    name: "Image Import",
    x: 0,
    y: 0,
    width,
    height,
    children,
    opacity: 1,
  };

  res.json({ ok: true, tree: root });
});

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787;
const HOST = '0.0.0.0'; // Bind to all interfaces

app.listen(PORT, HOST, () => {
  console.log(`Renderer listening on http://localhost:${PORT}`);
  console.log(`Server bound to ${HOST}:${PORT}`);
});

const shutdown = async () => {
  if (ocrWorkerPromise) {
    try {
      const worker = await ocrWorkerPromise;
      await worker.terminate();
    } catch (error) {
      console.warn("Failed to terminate OCR worker:", error);
    } finally {
      ocrWorkerPromise = null;
    }
  }
  if (browserPromise) {
    try {
      const browser = await browserPromise;
      await browser.close();
    } catch (error) {
      console.warn("Failed to close browser:", error);
    } finally {
      browserPromise = null;
    }
  }
};

process.once("SIGINT", () => {
  shutdown().finally(() => process.exit(0));
});

process.once("SIGTERM", () => {
  shutdown().finally(() => process.exit(0));
});

process.once("beforeExit", () => {
  shutdown().catch((error) => console.warn("Shutdown error:", error));
});

function extractImageBuffer(dataUrl: string): Buffer {
  const match = dataUrl.match(/^data:(?<mime>[\w/+.-]+);base64,(?<data>.+)$/);
  if (!match || !match.groups?.data) {
    throw new Error("Image must be a base64 data URL (data:image/png;base64,...)");
  }
  return Buffer.from(match.groups.data, "base64");
}

function createScreenshotNode(dataUrl: string, width: number, height: number): FigmaNodeJSON {
  return {
    id: randomUUID(),
    type: "RECTANGLE",
    name: "Screenshot",
    x: 0,
    y: 0,
    width,
    height,
    fills: [
      {
        type: "IMAGE",
        dataURL: dataUrl,
        scaleMode: "FILL",
      },
    ],
  };
}

function convertAnalysisElement(element: ImageAnalysisElement): FigmaNodeJSON {
  const { bounds, style, type } = element;
  const width = Math.max(1, Math.round(bounds.width));
  const height = Math.max(1, Math.round(bounds.height));
  const x = Math.round(bounds.x);
  const y = Math.round(bounds.y);
  const opacity = style?.opacity;

  const base: FigmaNodeJSON = {
    id: randomUUID(),
    name: element.text ? element.text.slice(0, 48) : type.toUpperCase(),
    type: "FRAME",
    x,
    y,
    width,
    height,
    opacity: opacity === undefined ? undefined : opacity,
  };

  let fills: NodePaint[] | undefined;
  if (style?.backgroundColor) {
    const fillColor = hexToSolidPaint(style.backgroundColor, opacity);
    if (fillColor) {
      fills = [fillColor];
    }
  }

  let node: FigmaNodeJSON;

  if (type === "text") {
    node = {
      ...base,
      type: "TEXT",
      text: {
        content: element.text ?? "",
        fontFamily: style?.fontFamily ?? "Inter",
        fontSize: style?.fontSize ?? Math.max(12, Math.round(height * 0.72)),
        fontWeight: 400,
      },
      fills,
    };
  } else if (type === "image") {
    node = {
      ...base,
      type: "RECTANGLE",
      fills:
        element.imageDataURL && element.imageDataURL.startsWith("data:")
          ? [
              {
                type: "IMAGE",
                dataURL: element.imageDataURL,
                scaleMode: "FILL",
              },
            ]
          : fills,
    };
  } else if (type === "icon") {
    node = {
      ...base,
      type: "RECTANGLE",
      cornerRadius: style?.cornerRadius,
      fills,
    };
  } else {
    node = {
      ...base,
      type: "FRAME",
      cornerRadius: style?.cornerRadius,
      fills,
    };
  }

  if (element.children && element.children.length > 0) {
    node.children = element.children.map((child) => convertAnalysisElement(child));
  }

  return node;
}

async function runOcrOnImage(buffer: Buffer): Promise<FigmaNodeJSON[]> {
  const worker = await getOcrWorker();
  const result = await worker.recognize(buffer);
  const lines = ((result.data as any).lines ?? []) as TesseractLine[];

  return lines
    .filter((line) => line.text && line.text.trim().length > 0 && line.confidence >= 60)
    .map((line) => {
      const text = normalizeWhitespace(line.text);
      const width = Math.max(1, Math.round(line.bbox.x1 - line.bbox.x0));
      const height = Math.max(1, Math.round(line.bbox.y1 - line.bbox.y0));
      const fontSize = Math.max(10, Math.round(height * 0.72));
      return {
        id: randomUUID(),
        type: "TEXT",
        name: `Text: ${truncate(text, 32)}`,
        x: Math.round(line.bbox.x0),
        y: Math.round(line.bbox.y0),
        width,
        height,
        text: {
          content: text,
          fontFamily: "Inter",
          fontSize,
          fontWeight: 400,
        },
        fills: [
          {
            type: "SOLID",
            color: { r: 0, g: 0, b: 0 },
            opacity: 1,
          },
        ],
      };
    });
}

function hexToSolidPaint(hex: string, opacity?: number): NodePaint | undefined {
  const rgb = hexToRgb(hex);
  if (!rgb) return undefined;
  const { r, g, b } = rgb;
  return {
    type: "SOLID",
    color: { r, g, b },
    opacity: opacity === undefined || opacity === null ? 1 : opacity,
  };
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const normalized = hex.trim().replace("#", "");
  if (![3, 6].includes(normalized.length)) return null;
  const expanded =
    normalized.length === 3
      ? normalized
          .split("")
          .map((char) => char + char)
          .join("")
      : normalized;
  const int = Number.parseInt(expanded, 16);
  if (Number.isNaN(int)) return null;
  return {
    r: ((int >> 16) & 255) / 255,
    g: ((int >> 8) & 255) / 255,
    b: (int & 255) / 255,
  };
}

function truncate(value: string, maxLength: number): string {
  if (value.length <= maxLength) return value;
  return `${value.slice(0, maxLength - 1)}…`;
}

function normalizeWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

function convertYogaLayoutToFigma(yogaTree: YogaNodeData, layoutResult: any, pageInfo: any): FigmaNodeJSON {
  const element = yogaTree.element;
  const styles = yogaTree.computedStyle;
  
  // Create base Figma node
  const figmaNode: FigmaNodeJSON = {
    id: randomUUID(),
    name: pageInfo?.title || "Yoga Layout",
    type: "FRAME",
    x: Math.round(layoutResult.x),
    y: Math.round(layoutResult.y),
    width: Math.max(1, Math.round(layoutResult.width)),
    height: Math.max(1, Math.round(layoutResult.height)),
    opacity: 1
  };
  
  // Determine node type based on element data
  if (element.tagName === "IMG" || element.imageData) {
    figmaNode.type = "RECTANGLE";
    
    // Add image fill if available
    if (element.imageData?.src) {
      figmaNode.fills = [{
        type: "IMAGE",
        dataURL: element.imageData.src,
        scaleMode: "FILL"
      }];
    }
  } else if (element.textContent && element.textContent.trim()) {
    figmaNode.type = "TEXT";
    figmaNode.text = {
      content: element.textContent.trim(),
      fontFamily: (styles?.fontFamily || "Inter").split(',')[0].replace(/['"]/g, ''),
      fontSize: parseFloat(styles?.fontSize) || 14,
      fontWeight: parseInt(styles?.fontWeight) || 400
    };
  } else {
    figmaNode.type = "FRAME";
  }
  
  // Add background fills
  if (styles?.backgroundColor && styles.backgroundColor !== 'transparent') {
    const bgColor = parseColorFromStyle(styles.backgroundColor);
    if (bgColor) {
      figmaNode.fills = [{
        type: "SOLID",
        color: bgColor.color,
        opacity: bgColor.opacity
      }];
    }
  }
  
  // Add border radius
  if (styles?.borderRadius) {
    const radius = parseFloat(styles.borderRadius);
    if (!isNaN(radius) && radius > 0) {
      figmaNode.cornerRadius = Math.round(radius);
    }
  }
  
  // Add auto-layout using Yoga calculations
  if (styles?.display === 'flex') {
    figmaNode.autolayout = convertToFigmaAutoLayout(yogaTree);
  }
  
  // Process children
  if (layoutResult.children && layoutResult.children.length > 0) {
    figmaNode.children = [];
    
    for (let i = 0; i < Math.min(yogaTree.children.length, layoutResult.children.length); i++) {
      const childYogaData = yogaTree.children[i];
      const childLayoutResult = layoutResult.children[i];
      
      const childFigmaNode = convertYogaLayoutToFigma(childYogaData, childLayoutResult, null);
      figmaNode.children.push(childFigmaNode);
    }
  }
  
  return figmaNode;
}

function parseColorFromStyle(colorStr: string): { color: { r: number; g: number; b: number }; opacity: number } | null {
  if (!colorStr || colorStr === 'transparent') return null;
  
  // Handle rgb/rgba
  const rgbaMatch = colorStr.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
  if (rgbaMatch) {
    return {
      color: {
        r: Number(rgbaMatch[1]) / 255,
        g: Number(rgbaMatch[2]) / 255,
        b: Number(rgbaMatch[3]) / 255,
      },
      opacity: rgbaMatch[4] ? Number(rgbaMatch[4]) : 1
    };
  }
  
  // Handle hex colors
  if (colorStr.startsWith('#')) {
    const hex = colorStr.slice(1);
    if (hex.length === 3 || hex.length === 6) {
      const expandedHex = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex;
      return {
        color: {
          r: parseInt(expandedHex.slice(0, 2), 16) / 255,
          g: parseInt(expandedHex.slice(2, 4), 16) / 255,
          b: parseInt(expandedHex.slice(4, 6), 16) / 255,
        },
        opacity: 1
      };
    }
  }
  
  return null;
}
