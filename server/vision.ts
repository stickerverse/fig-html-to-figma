import sharp from "sharp";
import ColorThief from "color-thief-node";
import { ImageAnalysisElement } from "./index";

interface Rectangle {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DetectedElement extends Rectangle {
  type: "button" | "input" | "container" | "image";
  confidence: number;
  dominantColor?: string;
  hasRoundedCorners?: boolean;
  borderRadius?: number;
  backgroundColor?: string;
  hasBorder?: boolean;
  borderColor?: string;
}

export async function detectUIElements(imageBuffer: Buffer): Promise<ImageAnalysisElement[]> {
  const metadata = await sharp(imageBuffer).metadata();
  if (!metadata.width || !metadata.height) {
    throw new Error("Unable to get image dimensions");
  }

  const elements: DetectedElement[] = [];
  
  // Detect edges to find UI element boundaries
  const edges = await detectEdges(imageBuffer);
  const rectangles = await findRectangles(edges, metadata.width, metadata.height);
  
  // Analyze each detected rectangle
  for (const rect of rectangles) {
    const element = await analyzeRectangle(imageBuffer, rect, metadata);
    if (element) {
      elements.push(element);
    }
  }

  // Group elements into hierarchy
  const hierarchy = buildElementHierarchy(elements);
  
  return hierarchy;
}

async function detectEdges(imageBuffer: Buffer): Promise<Buffer> {
  // Convert to grayscale and apply edge detection
  return sharp(imageBuffer)
    .grayscale()
    .convolve({
      width: 3,
      height: 3,
      kernel: [-1, -1, -1, -1, 8, -1, -1, -1, -1], // Laplacian edge detection
    })
    .threshold(30)
    .toBuffer();
}

async function findRectangles(edgeBuffer: Buffer, width: number, height: number): Promise<Rectangle[]> {
  const rectangles: Rectangle[] = [];
  const { data, info } = await sharp(edgeBuffer)
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Simple connected component analysis to find rectangular regions
  const visited = new Set<string>();
  
  for (let y = 0; y < height; y += 5) { // Sample every 5 pixels for performance
    for (let x = 0; x < width; x += 5) {
      const key = `${x},${y}`;
      if (visited.has(key)) continue;
      
      const idx = (y * width + x);
      if (data[idx] > 128) { // If it's an edge pixel
        const rect = floodFillRectangle(data, width, height, x, y, visited);
        if (rect && rect.width > 20 && rect.height > 20) { // Minimum size threshold
          rectangles.push(rect);
        }
      }
    }
  }
  
  // Merge overlapping rectangles
  return mergeOverlappingRectangles(rectangles);
}

function floodFillRectangle(
  data: Buffer,
  width: number,
  height: number,
  startX: number,
  startY: number,
  visited: Set<string>
): Rectangle | null {
  let minX = startX, maxX = startX;
  let minY = startY, maxY = startY;
  
  const stack = [[startX, startY]];
  
  while (stack.length > 0) {
    const [x, y] = stack.pop()!;
    const key = `${x},${y}`;
    
    if (visited.has(key) || x < 0 || x >= width || y < 0 || y >= height) {
      continue;
    }
    
    visited.add(key);
    const idx = y * width + x;
    
    if (data[idx] > 128) {
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      
      // Check 8 neighbors
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (dx === 0 && dy === 0) continue;
          stack.push([x + dx, y + dy]);
        }
      }
    }
  }
  
  return {
    x: minX,
    y: minY,
    width: maxX - minX + 1,
    height: maxY - minY + 1,
  };
}

function mergeOverlappingRectangles(rectangles: Rectangle[]): Rectangle[] {
  const merged: Rectangle[] = [];
  const used = new Set<number>();
  
  for (let i = 0; i < rectangles.length; i++) {
    if (used.has(i)) continue;
    
    let current = { ...rectangles[i] };
    let changed = true;
    
    while (changed) {
      changed = false;
      for (let j = 0; j < rectangles.length; j++) {
        if (i === j || used.has(j)) continue;
        
        if (rectanglesOverlap(current, rectangles[j])) {
          current = mergeRectangles(current, rectangles[j]);
          used.add(j);
          changed = true;
        }
      }
    }
    
    merged.push(current);
  }
  
  return merged;
}

function rectanglesOverlap(a: Rectangle, b: Rectangle): boolean {
  return !(
    a.x + a.width < b.x ||
    b.x + b.width < a.x ||
    a.y + a.height < b.y ||
    b.y + b.height < a.y
  );
}

function mergeRectangles(a: Rectangle, b: Rectangle): Rectangle {
  const minX = Math.min(a.x, b.x);
  const minY = Math.min(a.y, b.y);
  const maxX = Math.max(a.x + a.width, b.x + b.width);
  const maxY = Math.max(a.y + a.height, b.y + b.height);
  
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

async function analyzeRectangle(
  imageBuffer: Buffer,
  rect: Rectangle,
  metadata: sharp.Metadata
): Promise<DetectedElement | null> {
  try {
    // Extract the region
    const region = await sharp(imageBuffer)
      .extract({
        left: Math.max(0, rect.x),
        top: Math.max(0, rect.y),
        width: Math.min(rect.width, metadata.width! - rect.x),
        height: Math.min(rect.height, metadata.height! - rect.y),
      })
      .toBuffer();

    // Get dominant colors
    const colorThief = new ColorThief();
    const dominantColor = await colorThief.getColor(region);
    const palette = await colorThief.getPalette(region, 5);

    // Analyze shape characteristics
    const stats = await sharp(region).stats();
    const hasHighContrast = (stats.channels[0].max - stats.channels[0].min) > 100;
    
    // Detect if it's likely a button (medium size, high contrast, possibly rounded)
    const aspectRatio = rect.width / rect.height;
    const area = rect.width * rect.height;
    
    let type: DetectedElement["type"] = "container";
    let confidence = 0.5;
    
    if (area < 10000 && aspectRatio > 1.5 && aspectRatio < 5 && hasHighContrast) {
      type = "button";
      confidence = 0.8;
    } else if (aspectRatio > 3 && rect.height < 60 && rect.height > 25) {
      type = "input";
      confidence = 0.7;
    } else if (stats.entropy > 6) {
      // High entropy suggests an image
      type = "image";
      confidence = 0.75;
    }

    // Check for rounded corners by analyzing corner pixels
    const cornerRadius = await detectCornerRadius(region, rect.width, rect.height);
    
    return {
      ...rect,
      type,
      confidence,
      dominantColor: rgbToHex(dominantColor[0], dominantColor[1], dominantColor[2]),
      backgroundColor: rgbToHex(palette[0][0], palette[0][1], palette[0][2]),
      hasRoundedCorners: cornerRadius > 0,
      borderRadius: cornerRadius,
      hasBorder: hasHighContrast,
    };
  } catch (error) {
    console.warn("Error analyzing rectangle:", error);
    return null;
  }
}

async function detectCornerRadius(regionBuffer: Buffer, width: number, height: number): Promise<number> {
  // Simple corner analysis - check if corners are transparent or different from edges
  try {
    const { data } = await sharp(regionBuffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    
    // Check top-left corner for transparency pattern
    let radius = 0;
    const channels = 4; // RGBA
    
    for (let i = 0; i < Math.min(20, width / 2, height / 2); i++) {
      const idx = (0 * width + i) * channels + 3; // Alpha channel
      if (data[idx] < 255) {
        radius = i;
      } else {
        break;
      }
    }
    
    return radius;
  } catch {
    return 0;
  }
}

function buildElementHierarchy(elements: DetectedElement[]): ImageAnalysisElement[] {
  // Sort by area (largest first) to build hierarchy
  const sorted = [...elements].sort((a, b) => 
    (b.width * b.height) - (a.width * a.height)
  );
  
  const hierarchy: ImageAnalysisElement[] = [];
  const used = new Set<number>();
  
  for (let i = 0; i < sorted.length; i++) {
    if (used.has(i)) continue;
    
    const parent = sorted[i];
    const element: ImageAnalysisElement = {
      type: parent.type as any,
      bounds: {
        x: parent.x,
        y: parent.y,
        width: parent.width,
        height: parent.height,
      },
      style: {
        backgroundColor: parent.backgroundColor,
        cornerRadius: parent.borderRadius,
      },
      children: [],
    };
    
    // Find children (elements contained within this one)
    for (let j = i + 1; j < sorted.length; j++) {
      if (used.has(j)) continue;
      
      const child = sorted[j];
      if (isContainedWithin(child, parent)) {
        element.children!.push({
          type: child.type as any,
          bounds: {
            x: child.x - parent.x, // Relative to parent
            y: child.y - parent.y,
            width: child.width,
            height: child.height,
          },
          style: {
            backgroundColor: child.backgroundColor,
            cornerRadius: child.borderRadius,
          },
        });
        used.add(j);
      }
    }
    
    hierarchy.push(element);
  }
  
  return hierarchy;
}

function isContainedWithin(child: Rectangle, parent: Rectangle): boolean {
  return (
    child.x >= parent.x &&
    child.y >= parent.y &&
    child.x + child.width <= parent.x + parent.width &&
    child.y + child.height <= parent.y + parent.height
  );
}

function rgbToHex(r: number, g: number, b: number): string {
  return "#" + [r, g, b].map(x => x.toString(16).padStart(2, "0")).join("");
}