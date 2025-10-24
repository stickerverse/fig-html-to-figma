const Yoga = require('yoga-layout-prebuilt');

export interface YogaNodeData {
  element: any;
  computedStyle: any;
  bounds: { x: number; y: number; width: number; height: number };
  yogaNode: any;
  children: YogaNodeData[];
}

export interface LayoutCalculationResult {
  x: number;
  y: number;
  width: number;
  height: number;
  children: LayoutCalculationResult[];
}

/**
 * Creates a Yoga node tree from DOM element data
 */
export function createYogaTree(elementData: any): YogaNodeData {
  const yogaNode = Yoga.Node.create();
  const styles = elementData.styles || {};
  
  // Configure Yoga node based on computed styles
  configureYogaNode(yogaNode, styles, elementData.bounds);
  
  const yogaData: YogaNodeData = {
    element: elementData,
    computedStyle: styles,
    bounds: elementData.bounds,
    yogaNode: yogaNode,
    children: []
  };
  
  // Process children recursively
  if (elementData.children && elementData.children.length > 0) {
    for (const child of elementData.children) {
      const childYogaData = createYogaTree(child);
      yogaData.children.push(childYogaData);
      yogaNode.insertChild(childYogaData.yogaNode, yogaNode.getChildCount());
    }
  }
  
  return yogaData;
}

/**
 * Configures a Yoga node based on CSS computed styles
 */
function configureYogaNode(yogaNode: any, styles: any, bounds: any) {
  // Set display type
  if (styles.display === 'flex') {
    yogaNode.setDisplay(Yoga.DISPLAY_FLEX);
  } else if (styles.display === 'none') {
    yogaNode.setDisplay(Yoga.DISPLAY_NONE);
  } else {
    yogaNode.setDisplay(Yoga.DISPLAY_FLEX); // Default to flex for layout calculation
  }
  
  // Flex direction
  if (styles.flexDirection === 'column' || styles.flexDirection === 'column-reverse') {
    yogaNode.setFlexDirection(
      styles.flexDirection === 'column-reverse' 
        ? Yoga.FLEX_DIRECTION_COLUMN_REVERSE 
        : Yoga.FLEX_DIRECTION_COLUMN
    );
  } else {
    yogaNode.setFlexDirection(
      styles.flexDirection === 'row-reverse'
        ? Yoga.FLEX_DIRECTION_ROW_REVERSE
        : Yoga.FLEX_DIRECTION_ROW
    );
  }
  
  // Justify content (main axis alignment)
  switch (styles.justifyContent) {
    case 'flex-start':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_FLEX_START);
      break;
    case 'flex-end':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_FLEX_END);
      break;
    case 'center':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_CENTER);
      break;
    case 'space-between':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_SPACE_BETWEEN);
      break;
    case 'space-around':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_SPACE_AROUND);
      break;
    case 'space-evenly':
      yogaNode.setJustifyContent(Yoga.JUSTIFY_SPACE_EVENLY);
      break;
    default:
      yogaNode.setJustifyContent(Yoga.JUSTIFY_FLEX_START);
  }
  
  // Align items (cross axis alignment)
  switch (styles.alignItems) {
    case 'flex-start':
      yogaNode.setAlignItems(Yoga.ALIGN_FLEX_START);
      break;
    case 'flex-end':
      yogaNode.setAlignItems(Yoga.ALIGN_FLEX_END);
      break;
    case 'center':
      yogaNode.setAlignItems(Yoga.ALIGN_CENTER);
      break;
    case 'baseline':
      yogaNode.setAlignItems(Yoga.ALIGN_BASELINE);
      break;
    case 'stretch':
      yogaNode.setAlignItems(Yoga.ALIGN_STRETCH);
      break;
    default:
      yogaNode.setAlignItems(Yoga.ALIGN_STRETCH);
  }
  
  // Flex wrap
  if (styles.flexWrap === 'wrap') {
    yogaNode.setFlexWrap(Yoga.WRAP_WRAP);
  } else if (styles.flexWrap === 'wrap-reverse') {
    yogaNode.setFlexWrap(Yoga.WRAP_WRAP_REVERSE);
  } else {
    yogaNode.setFlexWrap(Yoga.WRAP_NO_WRAP);
  }
  
  // Flex properties
  if (styles.flex) {
    const flexValue = parseFloat(styles.flex);
    if (!isNaN(flexValue)) {
      yogaNode.setFlex(flexValue);
    }
  }
  
  if (styles.flexGrow) {
    const flexGrow = parseFloat(styles.flexGrow);
    if (!isNaN(flexGrow)) {
      yogaNode.setFlexGrow(flexGrow);
    }
  }
  
  if (styles.flexShrink) {
    const flexShrink = parseFloat(styles.flexShrink);
    if (!isNaN(flexShrink)) {
      yogaNode.setFlexShrink(flexShrink);
    }
  }
  
  // Dimensions
  const width = parseFloat(styles.width) || bounds.width;
  const height = parseFloat(styles.height) || bounds.height;
  
  if (width && width > 0) {
    yogaNode.setWidth(width);
  }
  
  if (height && height > 0) {
    yogaNode.setHeight(height);
  }
  
  // Min/Max dimensions
  if (styles.minWidth) {
    const minWidth = parseFloat(styles.minWidth);
    if (!isNaN(minWidth)) {
      yogaNode.setMinWidth(minWidth);
    }
  }
  
  if (styles.minHeight) {
    const minHeight = parseFloat(styles.minHeight);
    if (!isNaN(minHeight)) {
      yogaNode.setMinHeight(minHeight);
    }
  }
  
  if (styles.maxWidth) {
    const maxWidth = parseFloat(styles.maxWidth);
    if (!isNaN(maxWidth)) {
      yogaNode.setMaxWidth(maxWidth);
    }
  }
  
  if (styles.maxHeight) {
    const maxHeight = parseFloat(styles.maxHeight);
    if (!isNaN(maxHeight)) {
      yogaNode.setMaxHeight(maxHeight);
    }
  }
  
  // Padding
  setPadding(yogaNode, styles);
  
  // Margin
  setMargin(yogaNode, styles);
  
  // Note: Gap properties may not be available in yoga-layout-prebuilt
  // Using margin as spacing instead for compatibility
  if (styles.gap) {
    const gap = parseFloat(styles.gap);
    if (!isNaN(gap)) {
      // Use margin for spacing simulation
      const halfGap = gap / 2;
      yogaNode.setMargin(Yoga.EDGE_ALL, halfGap);
    }
  }
}

/**
 * Sets padding on a Yoga node from CSS styles
 */
function setPadding(yogaNode: any, styles: any) {
  // Individual padding values
  if (styles.paddingTop) {
    const value = parseFloat(styles.paddingTop);
    if (!isNaN(value)) yogaNode.setPadding(Yoga.EDGE_TOP, value);
  }
  
  if (styles.paddingRight) {
    const value = parseFloat(styles.paddingRight);
    if (!isNaN(value)) yogaNode.setPadding(Yoga.EDGE_RIGHT, value);
  }
  
  if (styles.paddingBottom) {
    const value = parseFloat(styles.paddingBottom);
    if (!isNaN(value)) yogaNode.setPadding(Yoga.EDGE_BOTTOM, value);
  }
  
  if (styles.paddingLeft) {
    const value = parseFloat(styles.paddingLeft);
    if (!isNaN(value)) yogaNode.setPadding(Yoga.EDGE_LEFT, value);
  }
  
  // Shorthand padding
  if (styles.padding && !styles.paddingTop) {
    const paddingValues = parsePaddingMargin(styles.padding);
    yogaNode.setPadding(Yoga.EDGE_TOP, paddingValues.top);
    yogaNode.setPadding(Yoga.EDGE_RIGHT, paddingValues.right);
    yogaNode.setPadding(Yoga.EDGE_BOTTOM, paddingValues.bottom);
    yogaNode.setPadding(Yoga.EDGE_LEFT, paddingValues.left);
  }
}

/**
 * Sets margin on a Yoga node from CSS styles
 */
function setMargin(yogaNode: any, styles: any) {
  // Individual margin values
  if (styles.marginTop) {
    const value = parseFloat(styles.marginTop);
    if (!isNaN(value)) yogaNode.setMargin(Yoga.EDGE_TOP, value);
  }
  
  if (styles.marginRight) {
    const value = parseFloat(styles.marginRight);
    if (!isNaN(value)) yogaNode.setMargin(Yoga.EDGE_RIGHT, value);
  }
  
  if (styles.marginBottom) {
    const value = parseFloat(styles.marginBottom);
    if (!isNaN(value)) yogaNode.setMargin(Yoga.EDGE_BOTTOM, value);
  }
  
  if (styles.marginLeft) {
    const value = parseFloat(styles.marginLeft);
    if (!isNaN(value)) yogaNode.setMargin(Yoga.EDGE_LEFT, value);
  }
  
  // Shorthand margin
  if (styles.margin && !styles.marginTop) {
    const marginValues = parsePaddingMargin(styles.margin);
    yogaNode.setMargin(Yoga.EDGE_TOP, marginValues.top);
    yogaNode.setMargin(Yoga.EDGE_RIGHT, marginValues.right);
    yogaNode.setMargin(Yoga.EDGE_BOTTOM, marginValues.bottom);
    yogaNode.setMargin(Yoga.EDGE_LEFT, marginValues.left);
  }
}

/**
 * Parses CSS padding/margin shorthand values
 */
function parsePaddingMargin(value: string): { top: number; right: number; bottom: number; left: number } {
  const values = value.split(/\s+/).map(v => parseFloat(v)).filter(v => !isNaN(v));
  
  switch (values.length) {
    case 1:
      return { top: values[0], right: values[0], bottom: values[0], left: values[0] };
    case 2:
      return { top: values[0], right: values[1], bottom: values[0], left: values[1] };
    case 3:
      return { top: values[0], right: values[1], bottom: values[2], left: values[1] };
    case 4:
      return { top: values[0], right: values[1], bottom: values[2], left: values[3] };
    default:
      return { top: 0, right: 0, bottom: 0, left: 0 };
  }
}

/**
 * Calculates layout using Yoga and returns the results
 */
export function calculateYogaLayout(yogaData: YogaNodeData, containerWidth?: number, containerHeight?: number): LayoutCalculationResult {
  // Calculate layout
  yogaData.yogaNode.calculateLayout(
    containerWidth || yogaData.bounds.width,
    containerHeight || yogaData.bounds.height,
    Yoga.DIRECTION_LTR
  );
  
  // Extract layout results
  return extractLayoutResults(yogaData);
}

/**
 * Extracts layout calculation results from Yoga nodes
 */
function extractLayoutResults(yogaData: YogaNodeData): LayoutCalculationResult {
  const node = yogaData.yogaNode;
  
  const result: LayoutCalculationResult = {
    x: node.getComputedLeft(),
    y: node.getComputedTop(),
    width: node.getComputedWidth(),
    height: node.getComputedHeight(),
    children: []
  };
  
  // Process children
  for (const child of yogaData.children) {
    result.children.push(extractLayoutResults(child));
  }
  
  return result;
}

/**
 * Applies Yoga layout results to Figma node structure
 */
export function applyYogaLayoutToFigmaNode(figmaNode: any, layoutResult: LayoutCalculationResult): void {
  // Update position and size
  figmaNode.x = Math.round(layoutResult.x);
  figmaNode.y = Math.round(layoutResult.y);
  figmaNode.width = Math.max(1, Math.round(layoutResult.width));
  figmaNode.height = Math.max(1, Math.round(layoutResult.height));
  
  // Apply to children if they exist
  if (figmaNode.children && layoutResult.children) {
    for (let i = 0; i < Math.min(figmaNode.children.length, layoutResult.children.length); i++) {
      applyYogaLayoutToFigmaNode(figmaNode.children[i], layoutResult.children[i]);
    }
  }
}

/**
 * Cleans up Yoga nodes to prevent memory leaks
 */
export function cleanupYogaTree(yogaData: YogaNodeData): void {
  // Clean up children first
  for (const child of yogaData.children) {
    cleanupYogaTree(child);
  }
  
  // Free the node
  yogaData.yogaNode.freeRecursive();
}

/**
 * Converts DOM flexbox properties to Figma auto-layout properties using Yoga calculations
 */
export function convertToFigmaAutoLayout(yogaData: YogaNodeData): any {
  const styles = yogaData.computedStyle;
  const node = yogaData.yogaNode;
  
  if (styles.display !== 'flex') {
    return undefined;
  }
  
  return {
    enabled: true,
    direction: node.getFlexDirection() === Yoga.FLEX_DIRECTION_COLUMN ? 'VERTICAL' : 'HORIZONTAL',
    gap: 0, // Gap not supported in prebuilt version
    padding: {
      t: 0, // Simplified for compatibility
      r: 0,
      b: 0,
      l: 0,
    },
    align: convertYogaAlignToFigma(node.getJustifyContent(), node.getAlignItems())
  };
}

/**
 * Converts Yoga alignment values to Figma alignment
 */
function convertYogaAlignToFigma(justifyContent: any, alignItems: any): string {
  // Map Yoga alignment to Figma alignment
  if (justifyContent === Yoga.JUSTIFY_CENTER) {
    return 'CENTER';
  } else if (justifyContent === Yoga.JUSTIFY_FLEX_END) {
    return 'END';
  } else if (justifyContent === Yoga.JUSTIFY_SPACE_BETWEEN) {
    return 'SPACE_BETWEEN';
  } else {
    return 'START';
  }
}