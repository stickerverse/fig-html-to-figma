# Primary Tools and Technologies for Webpage Scanning

Here are the primary tools and technologies that would assist the plugin in the initial scanning of the webpage:

---

### 1. The Core Tool: Browser Automation & Headless Browsers

To gather the Computed Bounding Box, Computed Margins, and all Style and Appearance Data, you cannot just use a simple fetch request on the HTML source. You need a browser engine to actually render the CSS and execute the JavaScript.

| Tool                                           | Purpose in Scanning                                                                                                                                                                            | Key Data Gathered                                               |
| :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------- |
| **Headless Browsers (Puppeteer / Playwright)** | Executes the page's HTML, CSS, and JavaScript in a non-GUI environment. This is essential for getting the final, fully rendered state, especially for pages built with React, Vue, or Angular. | DOM Hierarchy, Computed Styles, Final Dimensions                |
| **Browser Extension (Injectable Script)**      | If the plugin is designed to run while the user is looking at the page, a Chrome or Firefox extension is used. It injects a script into the live page's context.                               | All Real-Time Data (especially for authenticated/private pages) |

---

### 2. Data Gathering APIs (The Inspector)

Once the webpage is rendered, you need the JavaScript APIs within the browser environment to extract the specific values you require.

| API / Method                           | Purpose in Scanning                                                                                                                                                                        | Connects to File Section                                                                           |
| :------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- |
| **`document.querySelectorAll()`**      | Used to traverse the DOM and identify every visible element that needs to be converted into a Figma layer.                                                                                 | 1. Structural and Content Data (Node Type, DOM Hierarchy)                                          |
| **`window.getComputedStyle(element)`** | This is the single most important method. It returns the final, applied values of all CSS properties for an element, after all stylesheets, cascading, and inheritance have been resolved. | 2. Geometric and 3. Style Data (Margins, Padding, Font Properties, Background Fill, Opacity, etc.) |
| **`element.getBoundingClientRect()`**  | Provides the precise position (x, y) and dimensions (width, height) of an element relative to the viewport. This is the Computed Bounding Box.                                             | 2. Geometric and Layout Data (Computed Bounding Box)                                               |

---

### 3. Utility Libraries (Pre-Processing)

These are small, focused libraries that ensure the extracted raw data is clean and ready for the Figma API.

| Tool                 | Purpose in Scanning                                                                                                                                                                                                          | Why it helps                                                         |
| :------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| **Color Converters** | Converts color strings from various CSS formats (e.g., `rgb(255, 100, 0)`, `hsl(10, 50%, 50%)`, `#ff6400`) into the standard normalized format (usually RGBA objects) that the Figma API requires for its Fills and Strokes. | Ensures color accuracy and prevents errors when setting Figma fills. |
| **Font Matchers**    | Helps normalize web font family names (e.g., `'Arial Black', Arial, sans-serif`) to match the exact font names available in the Figma document, potentially downloading missing fonts if necessary.                          | Ensures accurate typography rendering in Figma.                      |

---

By combining a rendering environment (like a Headless Browser) with these specific JavaScript APIs (`getComputedStyle` and `getBoundingClientRect`), you can reliably gather all the necessary data points listed in your Web Scan Data Requirements document.
