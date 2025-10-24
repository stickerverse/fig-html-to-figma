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

type ImageElementStyleJSON = {
  backgroundColor?: string;
  textColor?: string;
  cornerRadius?: number;
  fontSize?: number;
  fontFamily?: string;
  opacity?: number;
};

type ImageAnalysisElementJSON = {
  type: "text" | "button" | "image" | "container" | "icon";
  bounds: { x: number; y: number; width: number; height: number };
  text?: string;
  imageDataURL?: string;
  style?: ImageElementStyleJSON;
  children?: ImageAnalysisElementJSON[];
};

type ImageAnalysisJSON = {
  elements: ImageAnalysisElementJSON[];
};

type ImportHtmlMessage = {
  type: "IMPORT_HTML";
  html?: string;
  url?: string;
};

type ImportImageMessage = {
  type: "IMPORT_IMAGE";
  image: string;
  runOcr?: boolean;
  analysis?: ImageAnalysisJSON;
};

type ImportFromExtensionMessage = {
  type: "IMPORT_FROM_EXTENSION";
  data: {
    pageInfo: {
      url: string;
      title: string;
      domain: string;
      viewport: { width: number; height: number };
      scroll: { x: number; y: number };
      timestamp: string;
    };
    elements: any[];
    html: string;
    scanOptions: any;
    elementCount: number;
  };
};

type PluginMessage = ImportHtmlMessage | ImportImageMessage | ImportFromExtensionMessage;

figma.showUI(__html__, { width: 420, height: 360 });

// Global plugin state
let isPluginReady = true;
let lastConnectionTest = 0;

// Listen for connection test messages from Chrome extension
figma.ui.onmessage = async (msg: any) => {
  // Handle connection test messages
  if (msg.type === 'PLUGIN_CONNECTION_TEST') {
    console.log('Plugin main thread received connection test:', msg);
    lastConnectionTest = Date.now();
    
    const response = {
      type: 'PLUGIN_CONNECTION_RESPONSE',
      testId: msg.testId,
      timestamp: Date.now(),
      pluginReady: isPluginReady
    };
    
    console.log('Plugin main thread sending response:', response);
    figma.ui.postMessage(response);
    return;
  }
  
  // Handle standard plugin messages
  if ('type' in msg) {
    await handlePluginMessage(msg as PluginMessage);
  }
};

async function handlePluginMessage(msg: PluginMessage) {
  if (msg.type === "IMPORT_HTML") {
    const tree = await requestTree("http://localhost:8787/render", {
      html: msg.html,
      url: msg.url,
    });
    if (!tree) return;
    const created = await buildTree(tree, null);
    figma.viewport.scrollAndZoomIntoView([created]);
    return;
  }

  if (msg.type === "IMPORT_IMAGE") {
    const tree = await requestTree("http://localhost:8787/render-image", {
      image: msg.image,
      runOcr: msg.runOcr,
      analysis: msg.analysis,
    });
    if (!tree) return;
    const created = await buildTree(tree, null);
    figma.viewport.scrollAndZoomIntoView([created]);
    return;
  }

  if (msg.type === "IMPORT_FROM_EXTENSION") {
    figma.notify("Importing webpage from Chrome extension...");
    
    try {
      // Create a main frame for the page
      const pageFrame = figma.createFrame();
      pageFrame.name = `${msg.data.pageInfo.title} (${msg.data.pageInfo.domain})`;
      pageFrame.layoutMode = "VERTICAL";
      pageFrame.itemSpacing = 32;
      pageFrame.paddingTop = pageFrame.paddingBottom = pageFrame.paddingLeft = pageFrame.paddingRight = 32;
      pageFrame.fills = [{ type: "SOLID", color: { r: 0.98, g: 0.98, b: 0.98 } }];
      
      figma.currentPage.appendChild(pageFrame);
      
      // Process the Chrome extension data directly
      const processedData = await processExtensionData(msg.data);
      
      // Create components from the processed data
      const components = await createComponentsFromData(processedData, pageFrame);
      
      // Create a component library section
      if (components.length > 0) {
        const libraryFrame = figma.createFrame();
        libraryFrame.name = "Component Library";
        libraryFrame.layoutMode = "VERTICAL";
        libraryFrame.itemSpacing = 16;
        libraryFrame.paddingTop = libraryFrame.paddingBottom = libraryFrame.paddingLeft = libraryFrame.paddingRight = 24;
        libraryFrame.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
        
        // Add title
        await ensureFont("Inter", 600);
        const title = figma.createText();
        title.characters = "Extracted Components";
        title.fontName = { family: "Inter", style: "Semibold" };
        title.fontSize = 24;
        title.fills = [{ type: "SOLID", color: { r: 0.1, g: 0.1, b: 0.1 } }];
        
        libraryFrame.appendChild(title);
        
        // Add components to library
        for (const component of components) {
          libraryFrame.appendChild(component);
        }
        
        pageFrame.appendChild(libraryFrame);
      }
      
      // Create Yoga-enhanced layout from Chrome extension data
      const tree = await requestTree("http://localhost:8787/render-yoga", {
        elements: msg.data.elements,
        pageInfo: msg.data.pageInfo,
        viewport: msg.data.pageInfo.viewport,
        scanOptions: msg.data.scanOptions
      });
      
      if (tree) {
        const originalLayout = await buildTree(tree, null);
        originalLayout.name = "Original Layout";
        pageFrame.appendChild(originalLayout);
      }
      
      figma.viewport.scrollAndZoomIntoView([pageFrame]);
      figma.notify(`✅ Created ${components.length} components from ${msg.data.pageInfo.domain}`);
      
    } catch (error) {
      console.error("Error processing extension data:", error);
      figma.notify("Failed to process webpage data", { error: true });
    }
    
    return;
  }
};

async function requestTree(endpoint: string, payload: unknown): Promise<FigmaNodeJSON | null> {
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const errorText = await response.text().catch(() => "");
      figma.notify(`Render service failed (${response.status}). See console.`);
      console.warn("Renderer error:", errorText);
      return null;
    }
    const { tree } = (await response.json()) as { tree: FigmaNodeJSON };
    return tree;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    figma.notify("Unable to reach render service.");
    console.error("Renderer request failed:", message);
    return null;
  }
}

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
    if (node.fills) {
      text.fills = convertPaints(node.fills);
    }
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

// Process Chrome extension data into component-ready format
async function processExtensionData(data: any) {
  const components: any[] = [];
  
  // Extract reusable components based on patterns
  const elementsByType: Record<string, any[]> = {};
  
  function categorizeElements(elements: any[]) {
    for (const element of elements) {
      // Categorize by tag name and characteristics
      const category = getElementCategory(element);
      if (!elementsByType[category]) {
        elementsByType[category] = [];
      }
      elementsByType[category].push(element);
      
      // Recursively process children
      if (element.children && element.children.length > 0) {
        categorizeElements(element.children);
      }
    }
  }
  
  categorizeElements(data.elements);
  
  // Create component definitions for each category
  for (const [category, elements] of Object.entries(elementsByType)) {
    if (elements.length > 1 && shouldCreateComponent(category, elements)) {
      components.push({
        category,
        elements,
        templateElement: findBestTemplate(elements)
      });
    }
  }
  
  return { components, elementsByType, originalData: data };
}

function getElementCategory(element: any): string {
  const tag = element.tagName ? element.tagName.toLowerCase() : 'div';
  const hasText = element.textContent && element.textContent.trim().length > 0;
  const isInteractive = ['button', 'a', 'input', 'select', 'textarea'].includes(tag);
  
  // Enhanced categorization
  if (isInteractive) {
    if (tag === 'button' || (tag === 'a' && hasText)) {
      return 'button';
    }
    if (['input', 'select', 'textarea'].includes(tag)) {
      return 'input';
    }
  }
  
  if (hasText && ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tag)) {
    return 'heading';
  }
  
  if (hasText && ['p', 'span', 'div'].includes(tag) && element.bounds.height < 100) {
    return 'text';
  }
  
  if (tag === 'img' || element.imageData) {
    return 'image';
  }
  
  if ((element.styles && element.styles.display === 'flex') || (element.children && element.children.length > 2)) {
    return 'container';
  }
  
  return 'element';
}

function shouldCreateComponent(category: string, elements: any[]): boolean {
  // Only create components for categories that make sense
  const componentCategories = ['button', 'input', 'heading', 'card', 'container'];
  return componentCategories.includes(category) && elements.length >= 2;
}

function findBestTemplate(elements: any[]): any {
  // Find the most representative element (e.g., largest, most common properties)
  return elements.reduce((best, current) => {
    const bestArea = (best.bounds ? best.bounds.width || 0 : 0) * (best.bounds ? best.bounds.height || 0 : 0);
    const currentArea = (current.bounds ? current.bounds.width || 0 : 0) * (current.bounds ? current.bounds.height || 0 : 0);
    return currentArea > bestArea ? current : best;
  });
}

// Create actual Figma components from processed data
async function createComponentsFromData(processedData: any, parentFrame: FrameNode): Promise<ComponentNode[]> {
  const createdComponents: ComponentNode[] = [];
  
  for (const componentData of processedData.components) {
    try {
      const component = await createFigmaComponent(componentData);
      if (component) {
        createdComponents.push(component);
      }
    } catch (error) {
      console.error(`Error creating component for ${componentData.category}:`, error);
    }
  }
  
  return createdComponents;
}

async function createFigmaComponent(componentData: any): Promise<ComponentNode | null> {
  const { category, templateElement, elements } = componentData;
  
  // Create main component (ComponentSet not available in all Figma API versions)
  const component = figma.createComponent();
  component.name = `${category.charAt(0).toUpperCase() + category.slice(1)} Component`;
  
  // Set component size based on template
  const width = Math.max(100, templateElement.bounds ? templateElement.bounds.width || 120 : 120);
  const height = Math.max(40, templateElement.bounds ? templateElement.bounds.height || 40 : 40);
  component.resizeWithoutConstraints(width, height);
  
  // Apply styles based on category
  await applyComponentStyles(component, category, templateElement);
  
  // Create internal structure
  await createComponentContent(component, category, templateElement);
  
  return component;
}

async function createComponentVariants(category: string, elements: any[], templateElement: any): Promise<ComponentNode[]> {
  const variants: ComponentNode[] = [];
  
  if (category === 'button') {
    // Create button variants: Default, Hover, Pressed
    const states = [
      { name: 'Default', opacity: 1, brightness: 1 },
      { name: 'Hover', opacity: 0.8, brightness: 1.1 },
      { name: 'Pressed', opacity: 0.6, brightness: 0.9 }
    ];
    
    for (const state of states) {
      const variant = await createButtonVariant(templateElement, state);
      variant.name = `State=${state.name}`;
      variants.push(variant);
    }
    
  } else if (category === 'input') {
    // Create input variants: Empty, Filled, Focused, Error
    const states = [
      { name: 'Empty', text: 'Placeholder text', focused: false, error: false },
      { name: 'Filled', text: 'Sample input text', focused: false, error: false },
      { name: 'Focused', text: 'Sample input text', focused: true, error: false },
      { name: 'Error', text: 'Invalid input', focused: false, error: true }
    ];
    
    for (const state of states) {
      const variant = await createInputVariant(templateElement, state);
      variant.name = `State=${state.name}`;
      variants.push(variant);
    }
    
  } else {
    // Create a single default variant for other categories
    const variant = await createDefaultVariant(category, templateElement);
    variant.name = `State=Default`;
    variants.push(variant);
  }
  
  return variants;
}

async function createButtonVariant(templateElement: any, state: any): Promise<ComponentNode> {
  const component = figma.createComponent();
  
  const width = Math.max(100, templateElement.bounds ? templateElement.bounds.width || 120 : 120);
  const height = Math.max(40, templateElement.bounds ? templateElement.bounds.height || 40 : 40);
  component.resizeWithoutConstraints(width, height);
  
  // Apply base styles
  const styles = templateElement.styles || {};
  const bgColor = parseColorString(styles.backgroundColor) || { color: { r: 0.2, g: 0.4, b: 1 }, opacity: 1 };
  
  // Modify color based on state
  component.fills = [{
    type: "SOLID",
    color: {
      r: Math.min(1, bgColor.color.r * state.brightness),
      g: Math.min(1, bgColor.color.g * state.brightness),
      b: Math.min(1, bgColor.color.b * state.brightness)
    },
    opacity: bgColor.opacity * state.opacity
  }];
  
  // Apply border radius
  if (styles.borderRadius) {
    const radius = parseFloat(styles.borderRadius);
    if (!isNaN(radius)) {
      component.cornerRadius = radius;
    }
  }
  
  // Add text
  await ensureFont("Inter", 500);
  const buttonText = figma.createText();
  buttonText.characters = templateElement.textContent || "Button";
  buttonText.fontName = { family: "Inter", style: "Medium" };
  buttonText.fontSize = Math.min(16, height * 0.4 || 14);
  buttonText.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
  
  // Center the text
  buttonText.x = (width - buttonText.width) / 2;
  buttonText.y = (height - buttonText.height) / 2;
  
  component.appendChild(buttonText);
  
  return component;
}

async function createInputVariant(templateElement: any, state: any): Promise<ComponentNode> {
  const component = figma.createComponent();
  
  const width = Math.max(200, templateElement.bounds ? templateElement.bounds.width || 240 : 240);
  const height = Math.max(40, templateElement.bounds ? templateElement.bounds.height || 40 : 40);
  component.resizeWithoutConstraints(width, height);
  
  // Base input styling
  component.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
  
  // Border color based on state
  let borderColor = { r: 0.8, g: 0.8, b: 0.8 };
  if (state.focused) {
    borderColor = { r: 0.2, g: 0.4, b: 1 };
  } else if (state.error) {
    borderColor = { r: 1, g: 0.2, b: 0.2 };
  }
  
  component.strokes = [{ type: "SOLID", color: borderColor }];
  component.strokeWeight = state.focused ? 2 : 1;
  component.cornerRadius = 4;
  
  // Add text
  await ensureFont("Inter", 400);
  const inputText = figma.createText();
  inputText.characters = state.text;
  inputText.fontName = { family: "Inter", style: "Regular" };
  inputText.fontSize = 14;
  
  // Text color based on state
  let textColor = { r: 0, g: 0, b: 0 };
  if (state.name === 'Empty') {
    textColor = { r: 0.6, g: 0.6, b: 0.6 };
  } else if (state.error) {
    textColor = { r: 1, g: 0.2, b: 0.2 };
  }
  
  inputText.fills = [{ type: "SOLID", color: textColor }];
  inputText.x = 12;
  inputText.y = (height - inputText.height) / 2;
  
  component.appendChild(inputText);
  
  return component;
}

async function createDefaultVariant(category: string, templateElement: any): Promise<ComponentNode> {
  const component = figma.createComponent();
  
  const width = Math.max(100, templateElement.bounds ? templateElement.bounds.width || 120 : 120);
  const height = Math.max(40, templateElement.bounds ? templateElement.bounds.height || 40 : 40);
  component.resizeWithoutConstraints(width, height);
  
  await applyComponentStyles(component, category, templateElement);
  await createComponentContent(component, category, templateElement);
  
  return component;
}

function arrangeVariantsInSet(componentSet: ComponentSetNode) {
  const variants = componentSet.children as ComponentNode[];
  const spacing = 16;
  let currentX = 0;
  
  for (const variant of variants) {
    variant.x = currentX;
    variant.y = 0;
    currentX += variant.width + spacing;
  }
  
  // Resize the component set to fit all variants
  const totalWidth = currentX - spacing;
  const maxHeight = Math.max(...variants.map(v => v.height));
  componentSet.resizeWithoutConstraints(totalWidth, maxHeight);
}

async function applyComponentStyles(component: ComponentNode, category: string, templateElement: any) {
  const styles = templateElement.styles || {};
  
  // Parse background color
  if (styles.backgroundColor && styles.backgroundColor !== 'transparent') {
    const bgColor = parseColorString(styles.backgroundColor);
    if (bgColor) {
      component.fills = [{ type: "SOLID", color: bgColor.color, opacity: bgColor.opacity }];
    }
  }
  
  // Apply border radius
  if (styles.borderRadius) {
    const radius = parseFloat(styles.borderRadius);
    if (!isNaN(radius)) {
      component.cornerRadius = radius;
    }
  }
  
  // Set up auto-layout for containers
  if (category === 'container' && styles.display === 'flex') {
    component.layoutMode = styles.flexDirection === 'column' ? 'VERTICAL' : 'HORIZONTAL';
    component.itemSpacing = parseFloat(styles.gap) || 8;
    
    // Set padding
    const padding = parseFloat(styles.padding) || 16;
    component.paddingTop = component.paddingBottom = component.paddingLeft = component.paddingRight = padding;
  }
}

async function createComponentContent(component: ComponentNode, category: string, templateElement: any) {
  const styles = templateElement.styles || {};
  
  if (category === 'button') {
    // Create button with text
    await ensureFont("Inter", 500);
    const buttonText = figma.createText();
    buttonText.characters = templateElement.textContent || "Button";
    buttonText.fontName = { family: "Inter", style: "Medium" };
    buttonText.fontSize = Math.min(16, templateElement.bounds ? (templateElement.bounds.height * 0.4) || 14 : 14);
    buttonText.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    
    // Center the text
    buttonText.x = (component.width - buttonText.width) / 2;
    buttonText.y = (component.height - buttonText.height) / 2;
    
    component.appendChild(buttonText);
    
  } else if (category === 'heading') {
    await ensureFont("Inter", 600);
    const heading = figma.createText();
    heading.characters = templateElement.textContent || "Heading";
    heading.fontName = { family: "Inter", style: "Semibold" };
    heading.fontSize = Math.max(18, parseFloat(styles.fontSize) || 24);
    
    const textColor = parseColorString(styles.color);
    if (textColor) {
      heading.fills = [{ type: "SOLID", color: textColor.color, opacity: textColor.opacity }];
    }
    
    component.appendChild(heading);
    
  } else if (category === 'input') {
    // Create input field
    component.fills = [{ type: "SOLID", color: { r: 1, g: 1, b: 1 } }];
    component.strokes = [{ type: "SOLID", color: { r: 0.8, g: 0.8, b: 0.8 } }];
    component.strokeWeight = 1;
    component.cornerRadius = 4;
    
    await ensureFont("Inter", 400);
    const placeholder = figma.createText();
    placeholder.characters = "Placeholder text";
    placeholder.fontName = { family: "Inter", style: "Regular" };
    placeholder.fontSize = 14;
    placeholder.fills = [{ type: "SOLID", color: { r: 0.6, g: 0.6, b: 0.6 } }];
    
    placeholder.x = 12;
    placeholder.y = (component.height - placeholder.height) / 2;
    
    component.appendChild(placeholder);
  }
}

function parseColorString(colorStr: string): { color: RGB; opacity: number } | null {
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
