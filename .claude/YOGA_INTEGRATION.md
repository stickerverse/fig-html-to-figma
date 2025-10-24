# Yoga Layout Engine Integration

This document describes the integration of Facebook's Yoga layout engine into the Web-to-Figma conversion pipeline for enhanced flexbox layout accuracy.

## Overview

[Yoga](https://github.com/facebook/yoga) is a cross-platform layout engine that implements the Flexbox specification. By integrating Yoga, our system can:

- **Calculate precise flexbox layouts** beyond browser inconsistencies
- **Ensure consistent rendering** across different environments
- **Provide accurate spacing** and alignment calculations
- **Support complex nested flexbox** structures

## Architecture

### Data Flow with Yoga

```
Chrome Extension → DOM Analysis → Yoga Layout Calculation → Figma Components
```

1. **Chrome Extension** extracts computed styles and element hierarchy
2. **Server** creates Yoga node tree from DOM data
3. **Yoga Engine** calculates optimal layout positions and sizes
4. **Figma Plugin** receives Yoga-enhanced layout data
5. **Components** are created with precise auto-layout properties

## Integration Points

### 1. Server Endpoint: `/render-yoga`

New endpoint that processes Chrome extension data using Yoga:

```typescript
POST /render-yoga
{
  "elements": [...],        // DOM element hierarchy
  "pageInfo": {...},        // Page metadata
  "viewport": {...},        // Browser viewport dimensions
  "scanOptions": {...}      // User preferences
}
```

**Response:**
```typescript
{
  "ok": true,
  "tree": FigmaNodeJSON,    // Yoga-calculated layout
  "layoutCalculated": true   // Indicates Yoga processing
}
```

### 2. Yoga Layout Processing (`server/yoga-layout.ts`)

Core functions for Yoga integration:

#### `createYogaTree(elementData)`
Converts DOM element data into Yoga node hierarchy:
- Maps CSS flexbox properties to Yoga properties
- Handles nested element structures
- Preserves original styling information

#### `calculateYogaLayout(yogaTree, containerWidth?, containerHeight?)`
Performs layout calculation using Yoga engine:
- Processes flexbox containers and items
- Calculates final positions and dimensions
- Returns optimized layout results

#### `convertToFigmaAutoLayout(yogaData)`
Converts Yoga layout to Figma auto-layout properties:
- Maps flex directions (row/column)
- Translates alignment properties
- Preserves spacing and padding

### 3. Enhanced Chrome Extension

The extension now collects additional data for Yoga processing:

```javascript
// Enhanced style extraction for Yoga
const extractedStyles = {
  // Flexbox properties
  display: computedStyle.display,
  flexDirection: computedStyle.flexDirection,
  justifyContent: computedStyle.justifyContent,
  alignItems: computedStyle.alignItems,
  flexWrap: computedStyle.flexWrap,
  
  // Sizing properties
  width: computedStyle.width,
  height: computedStyle.height,
  minWidth: computedStyle.minWidth,
  maxWidth: computedStyle.maxWidth,
  
  // Spacing properties
  margin: computedStyle.margin,
  padding: computedStyle.padding,
  gap: computedStyle.gap,
  
  // Visual properties
  backgroundColor: computedStyle.backgroundColor,
  borderRadius: computedStyle.borderRadius
};
```

## CSS to Yoga Property Mapping

| CSS Property | Yoga Equivalent | Notes |
|--------------|-----------------|-------|
| `display: flex` | `setDisplay(DISPLAY_FLEX)` | Enables flexbox layout |
| `flex-direction: row` | `setFlexDirection(FLEX_DIRECTION_ROW)` | Main axis direction |
| `justify-content: center` | `setJustifyContent(JUSTIFY_CENTER)` | Main axis alignment |
| `align-items: center` | `setAlignItems(ALIGN_CENTER)` | Cross axis alignment |
| `flex-wrap: wrap` | `setFlexWrap(WRAP_WRAP)` | Wrapping behavior |
| `width: 100px` | `setWidth(100)` | Fixed dimensions |
| `padding: 16px` | `setPadding(EDGE_ALL, 16)` | Inner spacing |
| `margin: 8px` | `setMargin(EDGE_ALL, 8)` | Outer spacing |

## Benefits

### 1. **Layout Accuracy**
- Yoga provides consistent flexbox calculations across platforms
- Eliminates browser-specific layout inconsistencies
- Ensures pixel-perfect component positioning

### 2. **Figma Auto-layout Compatibility**
- Direct mapping from Yoga calculations to Figma auto-layout
- Preserves responsive behavior in Figma
- Maintains design system consistency

### 3. **Performance Optimization**
- Yoga performs layout calculations more efficiently than browser engines
- Reduces server-side browser automation overhead
- Faster processing of complex nested layouts

### 4. **Enhanced Component Creation**
Components created with Yoga calculations include:
- **Precise auto-layout settings** with correct direction and alignment
- **Accurate spacing** between child elements
- **Responsive behavior** that matches original web layouts
- **Nested component support** for complex UI structures

## Usage Examples

### Basic Flexbox Container

**Input (Chrome Extension):**
```javascript
{
  tagName: "DIV",
  styles: {
    display: "flex",
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "16px",
    gap: "8px"
  },
  children: [...]
}
```

**Output (Figma Auto-layout):**
```javascript
{
  layoutMode: "HORIZONTAL",
  primaryAxisAlignItems: "SPACE_BETWEEN",
  counterAxisAlignItems: "CENTER",
  paddingTop: 16,
  paddingRight: 16,
  paddingBottom: 16,
  paddingLeft: 16,
  itemSpacing: 8
}
```

### Complex Nested Layout

Yoga handles nested flexbox containers with accurate calculations:
- Parent container with `flex-direction: column`
- Child containers with varying `flex-direction: row`
- Proper spacing distribution and alignment
- Responsive sizing based on content

## Testing

Test the Yoga integration:

```bash
# Start server with Yoga support
npm run dev

# Test endpoint
curl -X POST http://localhost:8787/render-yoga \
  -H "Content-Type: application/json" \
  -d '{
    "elements": [...],
    "pageInfo": {...},
    "viewport": {"width": 1440, "height": 1024}
  }'
```

## Limitations

1. **Gap Property**: `yoga-layout-prebuilt` doesn't support CSS Gap
   - **Workaround**: Using margin for spacing simulation
   
2. **Complex CSS**: Some advanced CSS features aren't supported
   - **Scope**: Focus on flexbox layouts primarily
   
3. **Browser Differences**: Some edge cases may still require browser verification
   - **Solution**: Fallback to original browser-based rendering

## Future Enhancements

1. **CSS Grid Support**: Extend Yoga integration to handle CSS Grid layouts
2. **Advanced Animations**: Integrate layout transitions and animations
3. **Performance Monitoring**: Add metrics for Yoga calculation performance
4. **Custom Layout Rules**: Support for design system specific layout patterns

## Migration Guide

### From Browser-only Processing

1. **Update Chrome Extension**: Ensure latest version with enhanced style extraction
2. **Use New Endpoint**: Change from `/render` to `/render-yoga` in popup.js
3. **Test Layouts**: Verify complex flexbox layouts render correctly
4. **Fallback Strategy**: Keep original `/render` endpoint for non-flexbox content

### Component Updates

Existing components will automatically benefit from:
- More accurate positioning
- Better auto-layout properties
- Improved responsive behavior
- Enhanced spacing calculations

The Yoga integration represents a significant enhancement to layout accuracy while maintaining full backward compatibility with existing workflows.