import express, { Request, Response } from "express";
import { chromium, ChromiumBrowser } from "playwright";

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

let browserPromise: Promise<ChromiumBrowser> | null = null;

const getBrowser = async () => {
  if (!browserPromise) {
    browserPromise = chromium.launch({ headless: true });
  }
  return browserPromise;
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
      const toRGB = (color: string) => {
        const match = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
        if (!match) return null;
        const [, r, g, b, a] = match;
        return {
          r: Number(r) / 255,
          g: Number(g) / 255,
          b: Number(b) / 255,
          a: a ? Number(a) : 1,
        };
      };

      const parseShadow = (shadow: string) => {
        const match = shadow.match(
          /(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px(?:\s+(-?[\d.]+)px)?\s+(rgba?\([^)]+\))/
        );
        if (!match) return null;
        const [, offsetX, offsetY, blurRadius, spread, color] = match;
        const rgb = toRGB(color);
        if (!rgb) return null;
        return {
          type: "DROP_SHADOW" as const,
          x: parseFloat(offsetX),
          y: parseFloat(offsetY),
          blur: parseFloat(blurRadius),
          spread: spread ? parseFloat(spread) : 0,
          color: { r: rgb.r, g: rgb.g, b: rgb.b, a: rgb.a ?? 1 },
        };
      };

      const elToNode = (element: Element): FigmaNodeJSON | null => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) return null;

        const style = getComputedStyle(element as HTMLElement);
        const name =
          element.id ||
          element.getAttribute("data-testid") ||
          element.getAttribute("aria-label") ||
          element.tagName;

        const base: FigmaNodeJSON = {
          id: (globalThis.crypto ?? (window as any).crypto).randomUUID(),
          name: String(name),
          type: "RECTANGLE",
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.max(1, Math.round(rect.width)),
          height: Math.max(1, Math.round(rect.height)),
          opacity: parseFloat(style.opacity) || 1,
        };

        const fills: NodePaint[] = [];
        const bgColor = style.backgroundColor;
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

        const radii = [
          style.borderTopLeftRadius,
          style.borderTopRightRadius,
          style.borderBottomRightRadius,
          style.borderBottomLeftRadius,
        ]
          .map((value) => parseFloat(value || "0"))
          .map((value) => Math.round(value));

        if (radii.some((value) => value > 0)) {
          const [tl, tr, br, bl] = radii;
          base.cornerRadius =
            tl === tr && tr === br && br === bl
              ? tl
              : { tl, tr, br, bl };
        }

        const shadow = style.boxShadow;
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
            textPayload = {
              content: element.textContent ?? "",
              fontFamily: style.fontFamily.replaceAll('"', ""),
              fontSize: parseFloat(style.fontSize),
              fontWeight: parseInt(style.fontWeight, 10) || 400,
              lineHeightPx: style.lineHeight.endsWith("px")
                ? parseFloat(style.lineHeight)
                : undefined,
              letterSpacingPx: style.letterSpacing.endsWith("px")
                ? parseFloat(style.letterSpacing)
                : undefined,
              textCase:
                style.textTransform === "uppercase"
                  ? "UPPER"
                  : style.textTransform === "lowercase"
                  ? "LOWER"
                  : undefined,
            };
          } else {
            derivedType = "FRAME";
          }
        }

        const children: FigmaNodeJSON[] = [];
        if (derivedType !== "TEXT") {
          element.childNodes.forEach((child) => {
            if (child.nodeType === Node.ELEMENT_NODE) {
              const next = elToNode(child as Element);
              if (next) children.push(next);
            }
          });
        }

        const display = style.display;
        const isFlex = display.includes("flex");
        const flexDirection = (style as any).flexDirection === "row" ? "HORIZONTAL" : "VERTICAL";
        const gap = parseFloat((style as any).gap || "0");
        const padding = {
          t: parseFloat(style.paddingTop),
          r: parseFloat(style.paddingRight),
          b: parseFloat(style.paddingBottom),
          l: parseFloat(style.paddingLeft),
        };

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
                  align: "START",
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

const PORT = process.env.PORT ? Number(process.env.PORT) : 8787;
app.listen(PORT, () => {
  console.log(`Renderer listening on http://localhost:${PORT}`);
});
