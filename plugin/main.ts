type DropShadowEffectJSON = {
  type: "DROP_SHADOW";
  x: number;
  y: number;
  blur: number;
  spread?: number;
  color: { r: number; g: number; b: number; a: number };
};

type PaintJSON =
  | { type: "SOLID"; color: { r: number; g: number; b: number }; opacity?: number }
  | { type: "IMAGE"; dataURL: string; scaleMode?: "FILL" | "FIT" | "TILE" | "STRETCH" }
  | {
      type: "GRADIENT_LINEAR";
      gradientStops: { position: number; color: { r: number; g: number; b: number; a?: number } }[];
      rotation?: number;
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
  strokes?: PaintJSON[];
  fills?: PaintJSON[];
  effects?: DropShadowEffectJSON[];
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

figma.showUI(__html__, { width: 420, height: 280 });

figma.ui.onmessage = async (msg) => {
  if (msg.type !== "IMPORT") return;
  const { html, url } = msg as { html?: string; url?: string };

  const response = await fetch("http://localhost:8787/render", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ html, url }),
  });

  if (!response.ok) {
    figma.notify("Render service failed — check server logs.");
    return;
  }

  const { tree } = (await response.json()) as { tree: FigmaNodeJSON };
  const createdNode = await buildTree(tree, null);
  figma.viewport.scrollAndZoomIntoView([createdNode]);
};

async function buildTree(node: FigmaNodeJSON, parent: FrameNode | GroupNode | PageNode | null): Promise<SceneNode> {
  let created: SceneNode;

  if (node.type === "TEXT" && node.text) {
    await ensureFont(node.text.fontFamily, node.text.fontWeight);
    const text = figma.createText();
    text.characters = node.text.content;
    text.fontName = {
      family: node.text.fontFamily,
      style: toFigmaWeight(node.text.fontWeight),
    };
    text.fontSize = node.text.fontSize;
    if (node.text.lineHeightPx) {
      text.lineHeight = { unit: "PIXELS", value: node.text.lineHeightPx };
    }
    if (node.text.letterSpacingPx) {
      text.letterSpacing = {
        unit: "PERCENT",
        value: (node.text.letterSpacingPx / node.text.fontSize) * 100,
      };
    }
    if (node.text.textCase === "UPPER") text.textCase = "UPPER";
    if (node.text.textCase === "LOWER") text.textCase = "LOWER";
    created = text;
  } else if (node.type === "RECTANGLE") {
    const rectangle = figma.createRectangle();
    applyCornerRadius(rectangle, node.cornerRadius);
    if (node.fills) rectangle.fills = convertPaints(node.fills);
    if (node.effects) rectangle.effects = node.effects as unknown as readonly Effect[];
    created = rectangle;
  } else if (node.type === "VECTOR") {
    const vector = figma.createVector();
    created = vector;
  } else {
    const frame = figma.createFrame();
    frame.clipsContent = true;
    if (node.autolayout && node.autolayout.enabled) {
      frame.layoutMode = node.autolayout.direction;
      frame.itemSpacing = node.autolayout.gap;
      frame.paddingTop = node.autolayout.padding.t;
      frame.paddingRight = node.autolayout.padding.r;
      frame.paddingBottom = node.autolayout.padding.b;
      frame.paddingLeft = node.autolayout.padding.l;
      frame.primaryAxisAlignItems = "MIN";
      frame.counterAxisAlignItems = "MIN";
    }
    if (node.fills) frame.fills = convertPaints(node.fills);
    if (node.effects) frame.effects = node.effects as unknown as readonly Effect[];
    created = frame;
  }

  created.name = node.name;
  created.x = node.x;
  created.y = node.y;

  if ("opacity" in created) {
    const opacity = node.opacity === undefined || node.opacity === null ? 1 : node.opacity;
    (created as unknown as { opacity: number }).opacity = opacity;
  }

  if ("resizeWithoutConstraints" in created) {
    (created as unknown as LayoutMixin).resizeWithoutConstraints(
      Math.max(1, node.width),
      Math.max(1, node.height)
    );
  }

  if (parent) {
    parent.appendChild(created);
  } else {
    figma.currentPage.appendChild(created);
  }

  if (node.children && node.children.length > 0 && "appendChild" in created) {
    for (const child of node.children) {
      await buildTree(child, created as unknown as FrameNode | GroupNode | PageNode);
    }
  }

  return created;
}

function toFigmaWeight(weight: number): string {
  if (weight >= 900) return "Black";
  if (weight >= 800) return "Extra Bold";
  if (weight >= 700) return "Bold";
  if (weight >= 600) return "Semibold";
  if (weight >= 500) return "Medium";
  if (weight >= 400) return "Regular";
  if (weight >= 300) return "Light";
  if (weight >= 200) return "Extra Light";
  return "Regular";
}

async function ensureFont(family: string, weight: number) {
  const style = toFigmaWeight(weight);
  await figma.loadFontAsync({ family, style });
}

function convertPaints(fills: PaintJSON[]): Paint[] {
  return fills.map((fill) => {
    if (fill.type === "SOLID") {
      const paint: SolidPaint = {
        type: "SOLID",
        color: fill.color,
        opacity: fill.opacity === undefined || fill.opacity === null ? 1 : fill.opacity,
      };
      return paint;
    }
    if (fill.type === "IMAGE") {
      const imageBytes = Uint8Array.from(
        atob(fill.dataURL.split(",")[1]),
        (c) => c.charCodeAt(0)
      );
      const image = figma.createImage(imageBytes);
      const scaleMode =
        fill.scaleMode === "STRETCH" ? "FILL" : (fill.scaleMode as ImagePaint["scaleMode"] | undefined);
      const paint: ImagePaint = {
        type: "IMAGE",
        imageHash: image.hash,
        scaleMode: scaleMode === undefined ? "FILL" : scaleMode,
      };
      return paint;
    }
    if (fill.type === "GRADIENT_LINEAR") {
      const paint: GradientPaint = {
        type: "GRADIENT_LINEAR",
        gradientStops: fill.gradientStops.map((stop) => ({
          position: stop.position,
          color: {
            r: stop.color.r,
            g: stop.color.g,
            b: stop.color.b,
            a: stop.color.a === undefined || stop.color.a === null ? 1 : stop.color.a,
          },
        })),
        gradientTransform: [
          [1, 0, 0],
          [0, 1, 0],
        ],
      };
      return paint;
    }
    return {
      type: "SOLID",
      color: { r: 1, g: 0, b: 1 },
    } as SolidPaint;
  });
}

function applyCornerRadius(node: RectangleNode, radius?: number | { tl: number; tr: number; br: number; bl: number }) {
  if (radius === undefined) return;
  if (typeof radius === "number") {
    node.cornerRadius = radius;
  } else {
    node.topLeftRadius = radius.tl;
    node.topRightRadius = radius.tr;
    node.bottomRightRadius = radius.br;
    node.bottomLeftRadius = radius.bl;
  }
}
