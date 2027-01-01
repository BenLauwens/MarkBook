import assert from "node:assert/strict";
import { test } from "node:test";
import { fitExampleMermaid, fitMermaidPrintSize, mermaidFontSize, safeAttribute } from "./example-mermaid.mjs";

test("Mermaid labels use the print size for each placement", () => {
    assert.equal(mermaidFontSize(false, false, false), `${(8 * 96) / 72}px`);
    assert.equal(mermaidFontSize(true, false, false), `${(10 * 96) / 72}px`);
    assert.equal(mermaidFontSize(true, false, true), `${(8 * 96) / 72}px`);
    assert.equal(mermaidFontSize(true, true, false), `${(8.68 * 96) / 72}px`);
});

test("Mermaid diagrams fit within page bounds without upscaling", () => {
    assert.deepEqual(fitMermaidPrintSize(300, 200, 718, 890), { width: 300, height: 200 });
    assert.deepEqual(fitMermaidPrintSize(1000, 200, 450, 890), { width: 450, height: 90 });
    const tall = fitMermaidPrintSize(426, 1080, 718, 800);
    assert.equal(tall.height, 800);
    assert.ok(tall.width < 426);
    assert.throws(() => fitMermaidPrintSize(426, 1080, 718, 0), /finite and positive/);
});

test("Mermaid SVG references cannot escape the current diagram", () => {
    const ids = new Map([["arrow", "diagram-1"]]);
    assert.equal(safeAttribute("marker-end", "url(#arrow)", ids), "url(#diagram-1)");
    assert.equal(safeAttribute("href", "#arrow", ids), "#diagram-1");
    assert.equal(safeAttribute("href", "https://example.com", ids), null);
    assert.equal(safeAttribute("fill", "url(https://example.com)", ids), null);
    assert.equal(safeAttribute("onload", "alert(1)", ids), null);
});

test("page-height-limited main-flow diagrams start on a fresh page", async () => {
    const oldDocument = globalThis.document;
    const oldStyle = globalThis.getComputedStyle;
    try {
        let height = 1080;
        const attrs = new Map();
        const figure = {
            classList: { contains: (name) => name === "inline" },
            closest: () => null,
            matches: () => false,
            hasAttribute: (name) => attrs.has(name),
            setAttribute: (name, value) => attrs.set(name, value),
            querySelectorAll: () => [svg],
        };
        const svg = { parentElement: figure, viewBox: { baseVal: { width: 426, height } }, style: {} };
        const measuredFigure = { style: {}, getBoundingClientRect: () => ({ width: 453 }) };
        const measuredSvg = {
            style: {},
            parentElement: measuredFigure,
            getBoundingClientRect() {
                return { height: parseFloat(this.style.height) };
            },
        };
        const measured = {
            style: {},
            querySelectorAll: () => [measuredSvg],
            getBoundingClientRect: () => ({ height: parseFloat(measuredSvg.style.height) + 10 }),
        };
        globalThis.document = {
            createElement: () => ({ style: {}, replaceChildren() {}, remove() {} }),
            body: { append() {} },
            importNode: () => measured,
            fonts: { ready: Promise.resolve() },
        };
        globalThis.getComputedStyle = () => ({
            paddingLeft: "0",
            paddingRight: "0",
            borderLeftWidth: "0",
            borderRightWidth: "0",
            marginTop: "10",
            marginBottom: "10",
        });
        const root = { querySelectorAll: () => [svg] };
        await fitExampleMermaid(root);
        assert.equal(attrs.get("data-break-before"), "page");
        assert.ok(parseFloat(svg.style.height) < height);
        attrs.set("data-break-before", "recto");
        await fitExampleMermaid(root);
        assert.equal(attrs.get("data-break-before"), "recto");
        attrs.clear();
        height = 200;
        svg.viewBox.baseVal.height = height;
        await fitExampleMermaid(root);
        assert.equal(attrs.has("data-break-before"), false);
    } finally {
        if (oldDocument === undefined) delete globalThis.document;
        else globalThis.document = oldDocument;
        if (oldStyle === undefined) delete globalThis.getComputedStyle;
        else globalThis.getComputedStyle = oldStyle;
    }
});
