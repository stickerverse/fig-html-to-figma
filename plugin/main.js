"use strict";
figma.showUI(__html__, { width: 420, height: 280 });
figma.ui.onmessage = async (msg) => {
    if (msg.type !== "IMPORT")
        return;
    const { html, url } = msg;
    const response = await fetch("http://localhost:8787/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ html, url }),
    });
    if (!response.ok) {
        figma.notify("Render service failed — check server logs.");
        return;
    }
    const { tree } = (await response.json());
    const createdNode = await buildTree(tree, null);
    figma.viewport.scrollAndZoomIntoView([createdNode]);
};
async function buildTree(node, parent) {
    let created;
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
        if (node.text.textCase === "UPPER")
            text.textCase = "UPPER";
        if (node.text.textCase === "LOWER")
            text.textCase = "LOWER";
        created = text;
    }
    else if (node.type === "RECTANGLE") {
        const rectangle = figma.createRectangle();
        applyCornerRadius(rectangle, node.cornerRadius);
        if (node.fills)
            rectangle.fills = convertPaints(node.fills);
        if (node.effects)
            rectangle.effects = node.effects;
        created = rectangle;
    }
    else if (node.type === "VECTOR") {
        const vector = figma.createVector();
        created = vector;
    }
    else {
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
        if (node.fills)
            frame.fills = convertPaints(node.fills);
        if (node.effects)
            frame.effects = node.effects;
        created = frame;
    }
    created.name = node.name;
    created.x = node.x;
    created.y = node.y;
    if ("opacity" in created) {
        const opacity = node.opacity === undefined || node.opacity === null ? 1 : node.opacity;
        created.opacity = opacity;
    }
    if ("resizeWithoutConstraints" in created) {
        created.resizeWithoutConstraints(Math.max(1, node.width), Math.max(1, node.height));
    }
    if (parent) {
        parent.appendChild(created);
    }
    else {
        figma.currentPage.appendChild(created);
    }
    if (node.children && node.children.length > 0 && "appendChild" in created) {
        for (const child of node.children) {
            await buildTree(child, created);
        }
    }
    return created;
}
function toFigmaWeight(weight) {
    if (weight >= 900)
        return "Black";
    if (weight >= 800)
        return "Extra Bold";
    if (weight >= 700)
        return "Bold";
    if (weight >= 600)
        return "Semibold";
    if (weight >= 500)
        return "Medium";
    if (weight >= 400)
        return "Regular";
    if (weight >= 300)
        return "Light";
    if (weight >= 200)
        return "Extra Light";
    return "Regular";
}
async function ensureFont(family, weight) {
    const style = toFigmaWeight(weight);
    await figma.loadFontAsync({ family, style });
}
function convertPaints(fills) {
    return fills.map((fill) => {
        if (fill.type === "SOLID") {
            const paint = {
                type: "SOLID",
                color: fill.color,
                opacity: fill.opacity === undefined || fill.opacity === null ? 1 : fill.opacity,
            };
            return paint;
        }
        if (fill.type === "IMAGE") {
            const imageBytes = Uint8Array.from(atob(fill.dataURL.split(",")[1]), (c) => c.charCodeAt(0));
            const image = figma.createImage(imageBytes);
            const scaleMode = fill.scaleMode === "STRETCH" ? "FILL" : fill.scaleMode;
            const paint = {
                type: "IMAGE",
                imageHash: image.hash,
                scaleMode: scaleMode === undefined ? "FILL" : scaleMode,
            };
            return paint;
        }
        if (fill.type === "GRADIENT_LINEAR") {
            const paint = {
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
        };
    });
}
function applyCornerRadius(node, radius) {
    if (radius === undefined)
        return;
    if (typeof radius === "number") {
        node.cornerRadius = radius;
    }
    else {
        node.topLeftRadius = radius.tl;
        node.topRightRadius = radius.tr;
        node.bottomRightRadius = radius.br;
        node.bottomLeftRadius = radius.bl;
    }
}
