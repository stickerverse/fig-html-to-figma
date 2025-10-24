# Web to Figma Scanner - Chrome Extension

A powerful Chrome extension that scans any webpage and converts it directly to Figma designs with precise styling and layout preservation.

## Features

- **🎯 One-Click Scanning**: Scan any webpage with a single click
- **🎨 Style Preservation**: Extracts colors, fonts, spacing, and layout properties
- **🖼️ Image Support**: Converts background images and IMG elements
- **📐 Layout Accuracy**: Maintains flexbox, grid, and positioning with Yoga layout engine
- **📝 Text Extraction**: Preserves typography and text formatting
- **⚡ Real-time Processing**: Instant conversion with local server processing
- **🔗 Figma Integration**: Direct communication with Figma plugin

## Installation

### From Chrome Web Store (Recommended)

1. Visit the Chrome Web Store
2. Search for "Web to Figma Scanner"
3. Click "Add to Chrome"
4. Follow the setup instructions

### Manual Installation (Development)

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode"
4. Click "Load unpacked" and select the `chrome-extension` folder
5. The extension will be installed and ready to use

## Setup Requirements

### Prerequisites

- Chrome browser (version 88 or higher)
- Node.js 18+ (for local server)
- Figma desktop app or web version

### Local Server Setup

1. Navigate to the project root directory
2. Install dependencies: `npm install`
3. Start the server: `npm run dev`
4. The server will run on `http://localhost:8787`

### Figma Plugin Setup

1. Build the Figma plugin: `npm run build`
2. In Figma, go to Plugins → Development → Import plugin from manifest
3. Select `plugin/manifest.json`
4. The plugin will be available in your Figma plugins

## Usage

### Basic Workflow

1. **Open a webpage** you want to convert to Figma
2. **Click the extension icon** in your Chrome toolbar
3. **Configure scan options**:
   - ✅ Include computed styles
   - ✅ Extract images
   - ✅ Preserve layout structure
   - ✅ Extract text content
4. **Click "Scan Current Page"**
5. **Open Figma** and use the plugin to import the scanned data

### Scan Options Explained

- **Include computed styles**: Extracts CSS properties like colors, fonts, spacing
- **Extract images**: Converts background images and IMG elements to Figma images
- **Preserve layout structure**: Maintains flexbox, grid, and positioning information
- **Extract text content**: Preserves typography and text formatting

### Connection Status

The extension shows real-time connection status:

- 🟢 **Server**: Connected to local processing server
- 🟢 **Figma Plugin**: Plugin is loaded and ready

## Technical Details

### Architecture

```
Chrome Extension → DOM Analysis → Yoga Layout Engine → Figma Plugin
```

### Data Flow

1. **Content Script**: Extracts DOM structure and computed styles
2. **Background Script**: Manages communication and data processing
3. **Local Server**: Processes data with Yoga layout engine
4. **Figma Plugin**: Creates Figma components from processed data

### Permissions Explained

- `activeTab`: Access to current tab for scanning
- `storage`: Save user preferences locally
- `tabs`: Communicate with Figma tabs
- `scripting`: Inject content scripts for DOM analysis
- `contextMenus`: Right-click context menu option
- `alarms`: Periodic cleanup of stored data

## Supported Websites

The extension works with most websites, including:

- ✅ Static websites
- ✅ Single Page Applications (SPAs)
- ✅ E-commerce sites
- ✅ Portfolio websites
- ✅ Documentation sites
- ⚠️ Sites with heavy JavaScript (may require manual adjustments)

## Troubleshooting

### Common Issues

**Extension not scanning:**

- Ensure the local server is running (`npm run dev`)
- Check that Figma plugin is loaded
- Verify Chrome permissions are granted

**Layout not preserved:**

- Enable "Preserve layout structure" option
- Check if the website uses complex CSS frameworks
- Some layouts may require manual adjustment in Figma

**Images not converting:**

- Enable "Extract images" option
- Check if images are loaded via JavaScript
- Some background images may not convert

**Server connection failed:**

- Verify server is running on `http://localhost:8787`
- Check firewall settings
- Ensure no other service is using port 8787

### Debug Mode

Enable debug logging:

1. Right-click extension icon → Inspect popup
2. Open Developer Tools
3. Check Console for error messages

## Privacy & Security

- **Local Processing**: All data processing occurs locally
- **No External Servers**: No data is sent to external servers
- **User Control**: You choose what to scan and when
- **Data Storage**: Preferences stored locally using Chrome's secure storage

See [Privacy Policy](PRIVACY_POLICY.md) and [Terms of Service](TERMS_OF_SERVICE.md) for complete details.

## Contributing

We welcome contributions! Please see our [GitHub repository](https://github.com/stickerverse/fig-html-to-figma) for:

- Bug reports
- Feature requests
- Pull requests
- Documentation improvements

## Support

- **GitHub Issues**: [Report bugs or request features](https://github.com/stickerverse/fig-html-to-figma/issues)
- **Documentation**: [Complete project documentation](https://github.com/stickerverse/fig-html-to-figma)
- **Email**: [Your contact email]

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## Changelog

### Version 1.0.0

- Initial release
- Basic webpage scanning functionality
- Figma plugin integration
- Yoga layout engine support
- Image and text extraction
- Real-time connection status

---

**Made with ❤️ by StickerVerse**
