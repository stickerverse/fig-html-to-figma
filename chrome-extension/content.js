// Content script that runs on all pages
// This provides additional functionality for the extension

console.log('Web to Figma scanner loaded');

// Listen for messages from popup or background script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  console.log('Content script received message:', request);
  
  if (request.action === 'ping') {
    sendResponse({ status: 'ready' });
  }
  
  if (request.action === 'scanPage') {
    performPageScan(request.options || {})
      .then(scanData => {
        sendResponse({ success: true, data: scanData });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
  }
  
  // Handle PING_PLUGIN for Figma connection testing (works on all pages)
  if (request.type === 'PING_PLUGIN') {
    console.log('Processing PING_PLUGIN request');
    
    // Check if we're on Figma to enable plugin communication
    if (window.location.hostname === 'www.figma.com') {
      console.log('On Figma - testing plugin communication');
      
      // Test plugin communication by sending a ping
      const testPluginCommunication = () => {
        return new Promise((resolve) => {
          const testMessage = {
            type: 'PLUGIN_CONNECTION_TEST',
            timestamp: Date.now(),
            testId: Math.random().toString(36).substr(2, 9)
          };
          
          console.log('🔄 Testing plugin communication with message:', testMessage);
          
          const timeout = setTimeout(() => {
            console.log('⏰ Plugin communication test timed out after 1000ms');
            resolve(false);
          }, 1000);
          
          const responseHandler = (event) => {
            console.log('📨 Received message in testPluginCommunication:', event.data);
            
            if (event.data.type === 'PLUGIN_CONNECTION_RESPONSE' && 
                event.data.testId === testMessage.testId) {
              console.log('✅ Plugin communication test successful!');
              clearTimeout(timeout);
              window.removeEventListener('message', responseHandler);
              resolve(true);
            }
          };
          
          window.addEventListener('message', responseHandler);
          console.log('📤 Sending plugin connection test message via postMessage');
          window.postMessage(testMessage, '*');
        });
      };
      
      // Check for plugin UI elements
      const checkPluginConnection = () => {
        const pluginSelectors = [
          'iframe[name*="plugin"]',
          '[data-plugin-id]',
          '.figma-plugin-container',
          '[class*="plugin"]',
          '.figma-plugin-ui',
          '[data-testid*="plugin"]',
          'iframe[src*="plugin"]'
        ];
        
        for (const selector of pluginSelectors) {
          const element = document.querySelector(selector);
          if (element) {
            console.log('Plugin UI detected with selector:', selector);
            return true;
          }
        }
        
        // Check all iframes as fallback
        const allIframes = document.querySelectorAll('iframe');
        const pluginIframes = Array.from(allIframes).filter(iframe => 
          iframe.src && (iframe.src.includes('plugin') || iframe.src.includes('figma'))
        );
        
        return pluginIframes.length > 0;
      };
      
      // Perform the connection check
      testPluginCommunication().then(canCommunicate => {
        const hasPluginUI = checkPluginConnection();
        const isConnected = hasPluginUI && canCommunicate;
        
        const response = { 
          pluginDetected: isConnected,
          communicationTest: isConnected,
          url: window.location.href,
          timestamp: Date.now(),
          details: {
            hasPluginUI: hasPluginUI,
            canCommunicate: canCommunicate,
            domain: window.location.hostname
          }
        };
        
        console.log('Sending PING_PLUGIN response:', response);
        sendResponse(response);
      });
      
    } else {
      // Not on Figma - can't test plugin communication
      console.log('Not on Figma - plugin communication not available');
      const response = { 
        pluginDetected: false,
        communicationTest: false,
        url: window.location.href,
        timestamp: Date.now(),
        details: {
          hasPluginUI: false,
          canCommunicate: false,
          domain: window.location.hostname,
          reason: 'Not on Figma domain'
        }
      };
      
      console.log('Sending PING_PLUGIN response:', response);
      sendResponse(response);
    }
    
    return true; // Keep message channel open for async response
  }
  
  return true; // Keep message channel open for async response
});

// Enhanced page scanning function with comprehensive data extraction
function performPageScan(options = {}) {
  const {
    includeStyles = true,
    includeImages = true,
    preserveLayout = true,
    includeText = true,
    captureStates = true,
    captureViewports = false,
    smartScroll = false
  } = options;
  
  // Helper functions for advanced data extraction
  function capturePseudoElements(element) {
    const pseudos = {};
    
    try {
      // Capture ::before pseudo-element
      const beforeStyle = window.getComputedStyle(element, '::before');
      if (beforeStyle.content && beforeStyle.content !== 'none' && beforeStyle.content !== '""') {
        pseudos.before = {
          content: beforeStyle.content,
          position: beforeStyle.position,
          display: beforeStyle.display,
          width: beforeStyle.width,
          height: beforeStyle.height,
          backgroundColor: beforeStyle.backgroundColor,
          color: beforeStyle.color,
          fontSize: beforeStyle.fontSize,
          fontFamily: beforeStyle.fontFamily,
          fontWeight: beforeStyle.fontWeight,
          left: beforeStyle.left,
          top: beforeStyle.top,
          transform: beforeStyle.transform,
          borderRadius: beforeStyle.borderRadius,
          boxShadow: beforeStyle.boxShadow,
          backgroundImage: beforeStyle.backgroundImage,
          opacity: beforeStyle.opacity
        };
      }
      
      // Capture ::after pseudo-element
      const afterStyle = window.getComputedStyle(element, '::after');
      if (afterStyle.content && afterStyle.content !== 'none' && afterStyle.content !== '""') {
        pseudos.after = {
          content: afterStyle.content,
          position: afterStyle.position,
          display: afterStyle.display,
          width: afterStyle.width,
          height: afterStyle.height,
          backgroundColor: afterStyle.backgroundColor,
          color: afterStyle.color,
          fontSize: afterStyle.fontSize,
          fontFamily: afterStyle.fontFamily,
          fontWeight: afterStyle.fontWeight,
          left: afterStyle.left,
          top: afterStyle.top,
          transform: afterStyle.transform,
          borderRadius: afterStyle.borderRadius,
          boxShadow: afterStyle.boxShadow,
          backgroundImage: afterStyle.backgroundImage,
          opacity: afterStyle.opacity
        };
      }
    } catch (e) {
      console.warn('Error capturing pseudo-elements:', e);
    }
    
    return Object.keys(pseudos).length > 0 ? pseudos : null;
  }
  
  function extractSVGData(element) {
    if (element.tagName !== 'SVG') return null;
    
    try {
      return {
        outerHTML: element.outerHTML,
        innerHTML: element.innerHTML,
        viewBox: element.getAttribute('viewBox'),
        width: element.getAttribute('width') || element.style.width,
        height: element.getAttribute('height') || element.style.height,
        preserveAspectRatio: element.getAttribute('preserveAspectRatio'),
        xmlns: element.getAttribute('xmlns')
      };
    } catch (e) {
      console.warn('Error extracting SVG data:', e);
      return null;
    }
  }
  
  function captureInteractiveStates(element) {
    if (!captureStates) return null;
    
    const states = {};
    const originalClass = element.className;
    const originalStyle = element.style.cssText;
    
    try {
      // Capture hover state
      element.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
      const hoverStyle = window.getComputedStyle(element);
      states.hover = {
        backgroundColor: hoverStyle.backgroundColor,
        color: hoverStyle.color,
        borderColor: hoverStyle.borderColor,
        transform: hoverStyle.transform,
        opacity: hoverStyle.opacity,
        boxShadow: hoverStyle.boxShadow
      };
      element.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
      
      // Capture focus state for focusable elements
      if (element.tabIndex >= 0 || ['INPUT', 'BUTTON', 'A', 'TEXTAREA', 'SELECT'].includes(element.tagName)) {
        element.focus();
        const focusStyle = window.getComputedStyle(element);
        states.focus = {
          backgroundColor: focusStyle.backgroundColor,
          color: focusStyle.color,
          borderColor: focusStyle.borderColor,
          outline: focusStyle.outline,
          outlineOffset: focusStyle.outlineOffset,
          boxShadow: focusStyle.boxShadow
        };
        element.blur();
      }
      
      // Capture active state for clickable elements
      if (['BUTTON', 'A', 'INPUT'].includes(element.tagName) || element.onclick) {
        element.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
        const activeStyle = window.getComputedStyle(element);
        states.active = {
          backgroundColor: activeStyle.backgroundColor,
          color: activeStyle.color,
          borderColor: activeStyle.borderColor,
          transform: activeStyle.transform,
          opacity: activeStyle.opacity,
          boxShadow: activeStyle.boxShadow
        };
        element.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      }
    } catch (e) {
      console.warn('Error capturing interactive states:', e);
    } finally {
      // Restore original state
      element.className = originalClass;
      element.style.cssText = originalStyle;
    }
    
    return Object.keys(states).length > 0 ? states : null;
  }
  
  function detectFonts(element) {
    const computedStyle = window.getComputedStyle(element);
    const fontFamily = computedStyle.fontFamily;
    
    if (!fontFamily || fontFamily === 'inherit') return null;
    
    // Parse font family stack
    const fonts = fontFamily.split(',').map(font => font.trim().replace(/['"]/g, ''));
    
    return {
      primary: fonts[0],
      fallbacks: fonts.slice(1),
      fontSize: computedStyle.fontSize,
      fontWeight: computedStyle.fontWeight,
      fontStyle: computedStyle.fontStyle,
      lineHeight: computedStyle.lineHeight,
      letterSpacing: computedStyle.letterSpacing,
      fontVariant: computedStyle.fontVariant,
      textTransform: computedStyle.textTransform
    };
  }
  
  function getSemanticName(element) {
    // Generate semantic names based on content and structure
    const id = element.id;
    const dataTestId = element.getAttribute('data-testid');
    const ariaLabel = element.getAttribute('aria-label');
    const className = element.className;
    const role = element.getAttribute('role');
    const tagName = element.tagName.toLowerCase();
    
    // Priority order for naming
    if (dataTestId) return dataTestId;
    if (id) return id;
    if (ariaLabel) return ariaLabel.replace(/\s+/g, ' ').trim();
    if (role) return `${role}-${tagName}`;
    
    // Generate based on content
    if (element.textContent && element.textContent.trim().length < 30) {
      const text = element.textContent.trim().replace(/\s+/g, '-').toLowerCase();
      return `${tagName}-${text}`;
    }
    
    // Use meaningful class names if available
    if (className) {
      const meaningfulClasses = className.split(' ').filter(cls => 
        !cls.match(/^(css-|_|sc-|MuiBox-|makeStyles-)/) && cls.length > 2
      );
      if (meaningfulClasses.length > 0) {
        return `${tagName}-${meaningfulClasses[0]}`;
      }
    }
    
    return tagName;
  }
  
  function detectComponentPattern(element) {
    // Analyze element for reusable component patterns
    const pattern = {
      type: null,
      confidence: 0,
      attributes: {}
    };
    
    const tagName = element.tagName.toLowerCase();
    const className = element.className;
    const role = element.getAttribute('role');
    
    // Button patterns
    if (tagName === 'button' || role === 'button' || 
        className.includes('btn') || className.includes('button')) {
      pattern.type = 'button';
      pattern.confidence = 0.9;
      pattern.attributes = {
        variant: className.match(/(primary|secondary|outline|ghost|link)/)?.[0] || 'default',
        size: className.match(/(small|sm|large|lg|xl)/)?.[0] || 'medium'
      };
    }
    
    // Card patterns
    else if (className.includes('card') || className.includes('tile') || 
             role === 'article' || tagName === 'article') {
      pattern.type = 'card';
      pattern.confidence = 0.8;
    }
    
    // Navigation patterns
    else if (tagName === 'nav' || role === 'navigation' || 
             className.includes('nav') || className.includes('menu')) {
      pattern.type = 'navigation';
      pattern.confidence = 0.9;
    }
    
    // Form patterns
    else if (tagName === 'form' || className.includes('form')) {
      pattern.type = 'form';
      pattern.confidence = 0.9;
    }
    
    // Input patterns
    else if (['input', 'textarea', 'select'].includes(tagName)) {
      pattern.type = 'input';
      pattern.confidence = 0.95;
      pattern.attributes = {
        inputType: element.type || tagName,
        required: element.required,
        placeholder: element.placeholder
      };
    }
    
    return pattern.confidence > 0.5 ? pattern : null;
  }
  
  function performSmartScroll() {
    if (!smartScroll) return Promise.resolve();
    
    return new Promise((resolve) => {
      let scrollCount = 0;
      const maxScrolls = 10;
      const scrollInterval = 300;
      
      const scrollStep = () => {
        if (scrollCount >= maxScrolls) {
          // Scroll back to top
          window.scrollTo(0, 0);
          setTimeout(resolve, 100);
          return;
        }
        
        const currentHeight = document.documentElement.scrollHeight;
        window.scrollBy(0, window.innerHeight * 0.8);
        
        setTimeout(() => {
          const newHeight = document.documentElement.scrollHeight;
          scrollCount++;
          
          // If new content was loaded, wait a bit more
          if (newHeight > currentHeight) {
            setTimeout(scrollStep, scrollInterval * 2);
          } else {
            setTimeout(scrollStep, scrollInterval);
          }
        }, scrollInterval);
      };
      
      scrollStep();
    });
  }
  
  function analyzeLayoutModel(element) {
    const computedStyle = window.getComputedStyle(element);
    
    return {
      display: computedStyle.display,
      flexDirection: computedStyle.flexDirection,
      justifyContent: computedStyle.justifyContent,
      alignItems: computedStyle.alignItems,
      flexWrap: computedStyle.flexWrap,
      gap: computedStyle.gap,
      gridTemplateColumns: computedStyle.gridTemplateColumns,
      gridTemplateRows: computedStyle.gridTemplateRows,
      gridGap: computedStyle.gridGap,
      position: computedStyle.position,
      isFlexParent: computedStyle.display === 'flex' || computedStyle.display === 'inline-flex',
      isGridParent: computedStyle.display === 'grid' || computedStyle.display === 'inline-grid'
    };
  }
  
  // Comprehensive DOM analysis
  function analyzeElement(element) {
    const rect = element.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    
    const computedStyle = window.getComputedStyle(element);
    
    // Extract all relevant computed styles
    const extractedStyles = {};
    
    if (includeStyles) {
      // Color properties
      extractedStyles.backgroundColor = computedStyle.backgroundColor;
      extractedStyles.color = computedStyle.color;
      extractedStyles.borderColor = computedStyle.borderColor;
      
      // Typography
      if (includeText) {
        extractedStyles.fontFamily = computedStyle.fontFamily;
        extractedStyles.fontSize = computedStyle.fontSize;
        extractedStyles.fontWeight = computedStyle.fontWeight;
        extractedStyles.fontStyle = computedStyle.fontStyle;
        extractedStyles.lineHeight = computedStyle.lineHeight;
        extractedStyles.letterSpacing = computedStyle.letterSpacing;
        extractedStyles.textAlign = computedStyle.textAlign;
        extractedStyles.textDecoration = computedStyle.textDecoration;
        extractedStyles.textTransform = computedStyle.textTransform;
      }
      
      // Layout and spacing
      if (preserveLayout) {
        extractedStyles.position = computedStyle.position;
        extractedStyles.display = computedStyle.display;
        extractedStyles.flexDirection = computedStyle.flexDirection;
        extractedStyles.justifyContent = computedStyle.justifyContent;
        extractedStyles.alignItems = computedStyle.alignItems;
        extractedStyles.gap = computedStyle.gap;
        extractedStyles.margin = computedStyle.margin;
        extractedStyles.padding = computedStyle.padding;
        extractedStyles.width = computedStyle.width;
        extractedStyles.height = computedStyle.height;
      }
      
      // Visual effects
      extractedStyles.borderRadius = computedStyle.borderRadius;
      extractedStyles.borderWidth = computedStyle.borderWidth;
      extractedStyles.borderStyle = computedStyle.borderStyle;
      extractedStyles.boxShadow = computedStyle.boxShadow;
      extractedStyles.opacity = computedStyle.opacity;
      extractedStyles.transform = computedStyle.transform;
      extractedStyles.filter = computedStyle.filter;
      
      // Background properties
      if (includeImages) {
        extractedStyles.backgroundImage = computedStyle.backgroundImage;
        extractedStyles.backgroundSize = computedStyle.backgroundSize;
        extractedStyles.backgroundPosition = computedStyle.backgroundPosition;
        extractedStyles.backgroundRepeat = computedStyle.backgroundRepeat;
      }
    }
    
    // Enhanced element identification using semantic naming
    const semanticName = getSemanticName(element);
    
    // Text content extraction
    let textContent = null;
    if (includeText && element.childNodes.length === 1 && 
        element.childNodes[0].nodeType === Node.TEXT_NODE) {
      textContent = element.textContent?.trim();
    }
    
    // Enhanced image extraction
    let imageData = null;
    if (includeImages && element.tagName === 'IMG' && element.src) {
      imageData = {
        src: element.src,
        alt: element.alt,
        naturalWidth: element.naturalWidth,
        naturalHeight: element.naturalHeight,
        loading: element.loading,
        decoding: element.decoding,
        srcset: element.srcset,
        sizes: element.sizes
      };
    }
    
    // SVG data extraction
    const svgData = extractSVGData(element);
    
    // Pseudo-elements capture
    const pseudoElements = capturePseudoElements(element);
    
    // Interactive states capture
    const interactiveStates = captureInteractiveStates(element);
    
    // Font analysis
    const fontInfo = detectFonts(element);
    
    // Component pattern detection
    const componentInfo = detectComponentPattern(element);
    
    // Layout model analysis
    const layoutInfo = analyzeLayoutModel(element);
    
    return {
      id: Math.random().toString(36).substr(2, 9),
      name: semanticName,
      tagName: element.tagName,
      
      // Bounding box (absolute position)
      bounds: {
        x: Math.round(rect.left + window.scrollX),
        y: Math.round(rect.top + window.scrollY),
        width: Math.max(1, Math.round(rect.width)),
        height: Math.max(1, Math.round(rect.height))
      },
      
      // Viewport position (for reference)
      viewport: {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.round(rect.width),
        height: Math.round(rect.height)
      },
      
      styles: extractedStyles,
      textContent: textContent,
      imageData: imageData,
      svgData: svgData,
      pseudoElements: pseudoElements,
      interactiveStates: interactiveStates,
      fontInfo: fontInfo,
      componentInfo: componentInfo,
      layoutInfo: layoutInfo,
      
      // Enhanced metadata
      accessibility: {
        role: element.getAttribute('role'),
        ariaLabel: element.getAttribute('aria-label'),
        ariaDescribedBy: element.getAttribute('aria-describedby'),
        tabIndex: element.tabIndex
      },
      
      // Element hierarchy info
      depth: 0, // Will be set during traversal
      children: []
    };
  }
  
  // Recursive element traversal
  function traverseDOM(element, depth = 0) {
    if (depth > 15) return []; // Prevent excessive nesting
    
    const elementData = analyzeElement(element);
    if (!elementData) return [];
    
    elementData.depth = depth;
    
    // Process child elements
    const children = [];
    for (const child of element.children) {
      if (child.nodeType === Node.ELEMENT_NODE) {
        const childElements = traverseDOM(child, depth + 1);
        children.push(...childElements);
      }
    }
    
    elementData.children = children;
    return [elementData];
  }
  
  function analyzePageStyles(elements) {
    const analysis = {
      colors: new Set(),
      fonts: new Set(),
      borderRadii: new Set(),
      shadows: new Set(),
      components: new Map(),
      layoutPatterns: {
        flex: 0,
        grid: 0,
        absolute: 0
      }
    };
    
    function analyzeElementStyles(elementData) {
      const styles = elementData.styles;
      
      // Collect colors
      if (styles.backgroundColor && styles.backgroundColor !== 'rgba(0, 0, 0, 0)') {
        analysis.colors.add(styles.backgroundColor);
      }
      if (styles.color && styles.color !== 'rgba(0, 0, 0, 0)') {
        analysis.colors.add(styles.color);
      }
      if (styles.borderColor && styles.borderColor !== 'rgba(0, 0, 0, 0)') {
        analysis.colors.add(styles.borderColor);
      }
      
      // Collect fonts
      if (elementData.fontInfo && elementData.fontInfo.primary) {
        analysis.fonts.add(elementData.fontInfo.primary);
      }
      
      // Collect border radius values
      if (styles.borderRadius && styles.borderRadius !== '0px') {
        analysis.borderRadii.add(styles.borderRadius);
      }
      
      // Collect box shadows
      if (styles.boxShadow && styles.boxShadow !== 'none') {
        analysis.shadows.add(styles.boxShadow);
      }
      
      // Analyze layout patterns
      if (styles.display === 'flex' || styles.display === 'inline-flex') {
        analysis.layoutPatterns.flex++;
      } else if (styles.display === 'grid' || styles.display === 'inline-grid') {
        analysis.layoutPatterns.grid++;
      } else if (styles.position === 'absolute' || styles.position === 'fixed') {
        analysis.layoutPatterns.absolute++;
      }
      
      // Track component patterns
      if (elementData.componentInfo && elementData.componentInfo.type) {
        const type = elementData.componentInfo.type;
        if (!analysis.components.has(type)) {
          analysis.components.set(type, 0);
        }
        analysis.components.set(type, analysis.components.get(type) + 1);
      }
      
      // Recursively analyze children
      if (elementData.children) {
        elementData.children.forEach(analyzeElementStyles);
      }
    }
    
    elements.forEach(analyzeElementStyles);
    
    return {
      colors: Array.from(analysis.colors),
      fonts: Array.from(analysis.fonts),
      borderRadii: Array.from(analysis.borderRadii),
      shadows: Array.from(analysis.shadows),
      components: Object.fromEntries(analysis.components),
      layoutPatterns: analysis.layoutPatterns,
      totalElements: elements.length
    };
  }
  
  function extractPageFonts() {
    const fonts = new Set();
    
    // Get fonts from loaded stylesheets
    try {
      for (const styleSheet of document.styleSheets) {
        try {
          for (const rule of styleSheet.cssRules || styleSheet.rules || []) {
            if (rule.style && rule.style.fontFamily) {
              const fontFamily = rule.style.fontFamily;
              fontFamily.split(',').forEach(font => {
                fonts.add(font.trim().replace(/['"]/g, ''));
              });
            }
          }
        } catch (e) {
          // Skip cross-origin stylesheets
        }
      }
    } catch (e) {
      console.warn('Error extracting fonts from stylesheets:', e);
    }
    
    // Get fonts from computed styles of sample elements
    const sampleElements = document.querySelectorAll('h1, h2, h3, h4, h5, h6, p, span, div, button, input');
    const maxSamples = Math.min(100, sampleElements.length);
    
    for (let i = 0; i < maxSamples; i++) {
      try {
        const element = sampleElements[i];
        const computedStyle = window.getComputedStyle(element);
        const fontFamily = computedStyle.fontFamily;
        
        if (fontFamily && fontFamily !== 'inherit') {
          fontFamily.split(',').forEach(font => {
            fonts.add(font.trim().replace(/['"]/g, ''));
          });
        }
      } catch (e) {
        // Skip problematic elements
      }
    }
    
    return Array.from(fonts);
  }
  
  // Perform smart scroll to capture dynamic content if enabled
  return performSmartScroll().then(() => {
    // Start scanning from document body
    const elements = traverseDOM(document.body);
    
    // Analyze overall page styles for patterns
    const styleAnalysis = analyzePageStyles(elements);
    
    // Page metadata with enhanced information
    const pageInfo = {
      url: window.location.href,
      title: document.title,
      domain: window.location.hostname,
      viewport: {
        width: window.innerWidth,
        height: window.innerHeight
      },
      scroll: {
        x: window.scrollX,
        y: window.scrollY
      },
      timestamp: new Date().toISOString(),
      
      // Enhanced page info
      documentHeight: document.documentElement.scrollHeight,
      documentWidth: document.documentElement.scrollWidth,
      language: document.documentElement.lang,
      charset: document.characterSet,
      readyState: document.readyState
    };
    
    // Extract page-level fonts
    const pageFonts = extractPageFonts();
    
    // Clean HTML for server processing
    let cleanHTML = document.documentElement.outerHTML;
    
    // Remove potentially problematic content
    cleanHTML = cleanHTML.replace(/<script[^>]*>.*?<\/script>/gsi, '');
    cleanHTML = cleanHTML.replace(/<style[^>]*>.*?<\/style>/gsi, '');
    cleanHTML = cleanHTML.replace(/on\w+="[^"]*"/gi, ''); // Remove event handlers
    
    return {
      pageInfo: pageInfo,
      elements: elements,
      html: cleanHTML,
      scanOptions: options,
      elementCount: elements.length,
      styleAnalysis: styleAnalysis,
      pageFonts: pageFonts,
      enhancedFeatures: {
        pseudoElements: true,
        interactiveStates: captureStates,
        svgExtraction: true,
        semanticNaming: true,
        componentDetection: true,
        fontAnalysis: true
      }
    };
  });
}

// Auto-detect if we're on Figma and enhance the experience
if (window.location.hostname === 'www.figma.com') {
  console.log('🔗 Figma detected - Web to Figma scanner ready for communication');
  console.log('Current URL:', window.location.href);
  
  // Global state for plugin communication
  let figmaPluginConnected = false;
  let connectionCheckInterval = null;
  
  // Enhanced plugin detection
  function checkPluginConnection() {
    // Look for plugin UI elements with various selectors
    const pluginSelectors = [
      'iframe[name*="plugin"]',
      '[data-plugin-id]',
      '.figma-plugin-container',
      '[class*="plugin"]',
      '.figma-plugin-ui',
      '[data-testid*="plugin"]',
      'iframe[src*="plugin"]'
    ];
    
    let hasPluginUI = false;
    let foundSelector = null;
    
    for (const selector of pluginSelectors) {
      const element = document.querySelector(selector);
      if (element) {
        hasPluginUI = true;
        foundSelector = selector;
        console.log('Plugin UI detected with selector:', selector, element);
        break;
      }
    }
    
    if (!hasPluginUI) {
      console.log('No plugin UI found. Checking all iframes...');
      const allIframes = document.querySelectorAll('iframe');
      console.log(`Found ${allIframes.length} iframes:`, Array.from(allIframes).map(iframe => ({
        name: iframe.name,
        src: iframe.src,
        title: iframe.title
      })));
    }
    
    // Additional check for plugin content in DOM
    const pluginIframes = Array.from(document.querySelectorAll('iframe')).filter(iframe => 
      iframe.src && (iframe.src.includes('plugin') || iframe.src.includes('figma'))
    );
    
    if (pluginIframes.length > 0) {
      hasPluginUI = true;
    }
    
    return hasPluginUI;
  }
  
  // Test plugin communication by sending a ping
  function testPluginCommunication() {
    return new Promise((resolve) => {
      const testMessage = {
        type: 'PLUGIN_CONNECTION_TEST',
        timestamp: Date.now(),
        testId: Math.random().toString(36).substr(2, 9)
      };
      
      console.log('🔄 Testing plugin communication with message:', testMessage);
      
      const timeout = setTimeout(() => {
        console.log('⏰ Plugin communication test timed out after 1000ms');
        resolve(false);
      }, 1000);
      
      const responseHandler = (event) => {
        console.log('📨 Received message in testPluginCommunication:', event.data);
        
        if (event.data.type === 'PLUGIN_CONNECTION_RESPONSE' && 
            event.data.testId === testMessage.testId) {
          console.log('✅ Plugin communication test successful!');
          clearTimeout(timeout);
          window.removeEventListener('message', responseHandler);
          resolve(true);
        }
      };
      
      window.addEventListener('message', responseHandler);
      console.log('📤 Sending plugin connection test message via postMessage');
      window.postMessage(testMessage, '*');
    });
  }
  
  // Enhanced connection check
  async function performConnectionCheck() {
    const hasPluginUI = checkPluginConnection();
    const canCommunicate = await testPluginCommunication();
    
    const isConnected = hasPluginUI && canCommunicate;
    
    if (isConnected !== figmaPluginConnected) {
      figmaPluginConnected = isConnected;
      console.log(`Figma plugin connection status changed: ${isConnected ? 'Connected' : 'Disconnected'}`);
    }
    
    return isConnected;
  }
  
  // Start periodic connection checking
  connectionCheckInterval = setInterval(performConnectionCheck, 2000);
  
  // Note: PING_PLUGIN handling moved to global message listener above
  
  // Listen for data from our Chrome extension
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;
    
    if (event.data.type === 'WEB_TO_FIGMA_DATA') {
      console.log('Received scan data for Figma:', event.data.payload);
      
      // Forward to Figma plugin with enhanced routing
      window.postMessage({
        type: 'FIGMA_PLUGIN_MESSAGE',
        pluginMessage: {
          type: 'IMPORT_FROM_EXTENSION',
          data: event.data.payload,
          source: 'chrome-extension'
        }
      }, '*');
      
      // Confirm receipt back to extension
      window.postMessage({
        type: 'FIGMA_DATA_RECEIVED',
        success: true,
        timestamp: Date.now()
      }, '*');
    }
    
    // Handle plugin connection test responses
    if (event.data.type === 'PLUGIN_CONNECTION_TEST') {
      // Echo back with response type
      window.postMessage({
        type: 'PLUGIN_CONNECTION_RESPONSE',
        testId: event.data.testId,
        timestamp: Date.now(),
        pluginReady: true
      }, '*');
    }
  });
  
  // Initial connection check
  performConnectionCheck();
  
  // Cleanup on page unload
  window.addEventListener('beforeunload', () => {
    if (connectionCheckInterval) {
      clearInterval(connectionCheckInterval);
    }
  });
}