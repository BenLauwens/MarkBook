import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { jscellsPageTarget, jscellsRemeasureListingOverflow, patchPagedJS } from "./pagedjs-compat.mjs";

test("the pinned Paged.js receives the shared overflow fixes without exposing source text", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const patched = patchPagedJS(source);
    assert.match(patched, /jscellsPaginationError\(error, rangeStart, false\)/);
    assert.match(patched, /jscellsTextNodePosition\(container, parent, hyphen, offset, priorBreakToken\?\.overflow\)/);
    assert.match(patched, /newPreviousElement\.nodeType === 1/);
    assert.throws(() => patchPagedJS(""), /compatibility patch/);
});

test("listing remeasurement temporarily clears and restores overflow tags even on failure", () => {
    const first = { dataset: { overflowTagged: "a" } };
    const second = { dataset: { rangeStartOverflow: "b" } };
    const root = { ...first, querySelectorAll: () => [second] };
    const bounds = {};
    const range = {};
    const layout = {
        findOverflow(rendered, receivedBounds) {
            assert.equal(rendered, root);
            assert.equal(receivedBounds, bounds);
            assert.deepEqual(root.dataset, {});
            assert.deepEqual(second.dataset, {});
            return range;
        },
    };
    assert.equal(jscellsRemeasureListingOverflow(layout, root, bounds), range);
    assert.deepEqual(root.dataset, { overflowTagged: "a" });
    assert.deepEqual(second.dataset, { rangeStartOverflow: "b" });
    assert.throws(
        () =>
            jscellsRemeasureListingOverflow(
                {
                    findOverflow: () => {
                        throw new Error("measurement failed");
                    },
                },
                root,
                bounds,
            ),
        /measurement failed/,
    );
    assert.equal(root.dataset.overflowTagged, "a");
    assert.equal(second.dataset.rangeStartOverflow, "b");
});

test("overflow detection ignores collapsed text without ignoring visible text or element margins", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const runtime = patchPagedJS(source);
    const start = runtime.indexOf("jscellsIsSvgRoot(node) {");
    const end = runtime.indexOf("\n\t\tremoveHeightConstraint(", start);
    assert.ok(start >= 0 && end > start);
    const Layout = new Function(
        "isElement",
        "getBoundingClientRect",
        "window",
        `return class { ${runtime.slice(start, end)} };`,
    )(
        (node) => node.nodeType === 1,
        (node) => node.rect,
        { getComputedStyle: (node) => ({ "margin-bottom": String(node.margin ?? 0) }) },
    );
    const bounds = { left: 100, right: 200, top: 100, bottom: 200 };
    const layout = new Layout();
    layout.getAncestorPaddingBorderAndMarginSums = () => ({ "border-bottom-width": 0, "margin-bottom": 18 });
    layout.jscellsWideBounds = (_node, receivedBounds) => receivedBounds;
    const collapsed = { nodeType: 3, rect: { left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 } };
    const fitting = {
        nodeType: 1,
        dataset: {},
        rect: { left: 110, right: 190, top: 110, bottom: 120, width: 80, height: 10 },
    };
    const overflowing = {
        nodeType: 1,
        dataset: {},
        rect: { left: 210, right: 220, top: 110, bottom: 120, width: 10, height: 10 },
    };
    const parent = { nodeType: 1, childNodes: [collapsed, fitting, overflowing], lastChild: overflowing };
    assert.equal(layout.firstOverflowingChild(parent, bounds), overflowing);

    const visibleText = { nodeType: 3, rect: { left: 210, right: 215, top: 110, bottom: 120, width: 5, height: 10 } };
    parent.childNodes = [visibleText];
    parent.lastChild = visibleText;
    assert.equal(layout.firstOverflowingChild(parent, bounds), visibleText);

    const emptyElement = { nodeType: 1, dataset: {}, rect: collapsed.rect, margin: 10 };
    parent.childNodes = [emptyElement];
    parent.lastChild = emptyElement;
    assert.equal(layout.firstOverflowingChild(parent, bounds), emptyElement);
});

test("SVG drawings are measured as atomic overflow using their own bounds", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const runtime = patchPagedJS(source);
    const childStart = runtime.indexOf("jscellsIsSvgRoot(node) {");
    const childEnd = runtime.indexOf("\n\t\tremoveHeightConstraint(", childStart);
    const overflowStart = runtime.indexOf("\t\tstartOfNewOverflow(");
    const overflowEnd = runtime.indexOf("\n\t\t/**", overflowStart);
    assert.ok(childStart >= 0 && childEnd > childStart && overflowStart >= 0 && overflowEnd > overflowStart);
    const Layout = new Function(
        "isElement",
        "isText",
        "getBoundingClientRect",
        "window",
        "HTMLBRElement",
        "HTMLImageElement",
        `return class { ${runtime.slice(childStart, childEnd)} ${runtime.slice(overflowStart, overflowEnd)} };`,
    )(
        (node) => node.nodeType === 1,
        (node) => node.nodeType === 3,
        (node) => node.rect,
        { getComputedStyle: () => ({ "margin-bottom": "0" }) },
        class {},
        class {},
    );
    const layout = new Layout();
    layout.getAncestorPaddingBorderAndMarginSums = () => ({
        "border-bottom-width": 0,
        "padding-bottom": 0,
        "margin-bottom": 0,
    });
    layout.jscellsWideBounds = (_node, bounds) => bounds;
    const bounds = { left: 100, right: 200, top: 100, bottom: 200 };
    const shape = { nodeType: 1, dataset: {}, rect: { left: 110, right: 120, top: 110, bottom: 120 } };
    const svg = {
        nodeType: 1,
        namespaceURI: "http://www.w3.org/2000/svg",
        localName: "svg",
        dataset: {},
        childNodes: [shape],
        lastChild: shape,
        rect: { left: 110, right: 190, top: 110, bottom: 250 },
    };
    assert.equal(layout.firstOverflowingChild(svg, bounds), undefined);
    assert.deepEqual(layout.startOfNewOverflow(svg, svg, bounds), [svg, false]);
    svg.rect.bottom = 190;
    shape.rect.bottom = 250;
    assert.deepEqual(layout.startOfNewOverflow(svg, svg, bounds), [null, false]);
});

test("overflow cleanup preserves textless SVG content but still removes genuinely empty fragments", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const runtime = patchPagedJS(source);
    const start = runtime.indexOf("\t\tlastChildCheck(");
    const end = runtime.indexOf("\n\t\t/**", start);
    assert.ok(start >= 0 && end > start);
    const Layout = new Function(`return class { ${runtime.slice(start, end)} };`)();
    const node = (localName, parentNode = null, namespaceURI = "http://www.w3.org/1999/xhtml") => ({
        localName,
        parentNode,
        namespaceURI,
        children: [],
        dataset: { overflowTagged: true },
        textContent: "",
        indexOfRefs: {},
        get childElementCount() {
            return this.children.length;
        },
        get lastElementChild() {
            return this.children.at(-1);
        },
        querySelector(selector) {
            assert.equal(selector, "svg");
            const findSvg = (element) => element.children.some((child) => child.localName === "svg" || findSvg(child));
            return findSvg(this) ? {} : null;
        },
        removeChild(child) {
            const index = this.children.indexOf(child);
            assert.ok(index >= 0);
            this.children.splice(index, 1);
            child.parentNode = null;
        },
    });
    const root = node("div");
    const aside = node("aside", root);
    const wrapper = node("div", aside);
    const svg = node("svg", wrapper, "http://www.w3.org/2000/svg");
    const line = node("line", svg, "http://www.w3.org/2000/svg");
    const empty = node("pre", wrapper);
    root.children.push(aside);
    aside.children.push(wrapper);
    wrapper.children.push(svg, empty);
    svg.children.push(line);
    const layout = new Layout();
    layout.lastChildCheck(root, root);
    assert.equal(empty.parentNode, null);
    layout.lastChildCheck(root, root);
    assert.equal(line.parentNode, svg);
    assert.equal(svg.parentNode, wrapper);
    assert.equal(aside.parentNode, root);
    wrapper.removeChild(svg);
    layout.lastChildCheck(root, root);
    assert.deepEqual(root.children, []);
});

test("standalone fenced listings become wide without changing nested or explicitly inline listings", () => {
    const template = readFileSync(new URL("../examples/book.html", import.meta.url), "utf8");
    const css = readFileSync(new URL("../examples/book.css", import.meta.url), "utf8");
    const start = template.indexOf("class ListingLines extends window.Paged.Handler");
    const end = template.indexOf("\n        window.Paged.registerHandlers(ListingLines)", start);
    assert.ok(start >= 0 && end > start);
    const created = [];
    const document = {
        createElement(tag) {
            const element = { tag, append: (node) => (element.child = node) };
            created.push(element);
            return element;
        },
        createTreeWalker: () => ({ nextNode: () => null }),
    };
    const ListingLines = new Function("window", "document", "NodeFilter", `return ${template.slice(start, end)};`)(
        { Paged: { Handler: class {} } },
        document,
        { SHOW_TEXT: 4 },
    );
    const listing = (section, excluded) => ({
        parentElement: { matches: (selector) => selector === "section" && section },
        matches: (selector) => selector === ".result, .inline" && excluded,
        before(node) {
            this.wrapper = node;
        },
    });
    const standalone = listing(true, false);
    const nested = listing(false, false);
    const inline = listing(true, true);
    const result = listing(true, true);
    new ListingLines().beforeParsed({ querySelectorAll: () => [standalone, nested, inline, result] });
    assert.equal(created.length, 1);
    assert.equal(standalone.wrapper.tag, "aside");
    assert.equal(standalone.wrapper.className, "wide");
    assert.equal(standalone.wrapper.child, standalone);
    assert.equal(nested.wrapper, undefined);
    assert.equal(inline.wrapper, undefined);
    assert.equal(result.wrapper, undefined);
    assert.match(
        css,
        /aside\.wide:not\(\[data-type\]\) > pre\[data-type="program-listing"\]\s*\{\s*font-size:\s*calc\(0\.88rem - 0\.12pt\);/,
    );
});

test("page target lookup preserves existing IDs and non-fragment selectors", () => {
    const oldCSS = globalThis.CSS;
    globalThis.CSS = { escape: (value) => value.replace(":", "\\:") };
    try {
        const target = {};
        const selectors = [];
        const pagesArea = {
            querySelector(selector) {
                selectors.push(selector);
                return target;
            },
        };
        const source = { querySelector: () => assert.fail("Source lookup is unnecessary") };
        assert.equal(
            jscellsPageTarget(pagesArea, source, "#part:one", () => assert.fail("Unexpected escape")),
            target,
        );
        assert.equal(
            jscellsPageTarget(pagesArea, source, ".target", (value) => `escaped:${value}`),
            target,
        );
        assert.deepEqual(selectors, ["#part\\:one", "escaped:.target"]);
    } finally {
        if (oldCSS === undefined) delete globalThis.CSS;
        else globalThis.CSS = oldCSS;
    }
});

test("target counters resolve a split target on the final page without losing its actual page number", () => {
    const source = readFileSync(new URL("../node_modules/pagedjs/dist/paged.polyfill.js", import.meta.url), "utf8");
    const runtime = patchPagedJS(source);
    const start = runtime.indexOf("class TargetCounters extends Handler");
    const end = runtime.indexOf("\n\tclass TargetText extends Handler", start);
    assert.ok(start >= 0 && end > start);
    const oldCSS = globalThis.CSS;
    globalThis.CSS = { escape: (value) => value.replace(":", "\\:") };
    try {
        const page1 = { contains: () => false, reset: "page 1", increment: "none" };
        const target = {};
        const page2 = { contains: (element) => element === target, reset: "none", increment: "page 1" };
        const attributes = new Map([["href", "#part:two"]]);
        const link = {
            hasAttribute: (name) => attributes.has(name),
            getAttribute: (name) => attributes.get(name),
            setAttribute: (name, value) => attributes.set(name, value),
        };
        let laidOut = false;
        const pagesArea = {
            querySelector(selector) {
                if (selector === "#part\\:two") return null;
                if (selector === '[data-ref="target-ref"]') return laidOut ? target : null;
                assert.fail(`Unexpected selector: ${selector}`);
            },
            querySelectorAll(selector) {
                if (selector === ".pagedjs_page") return [page1, page2];
                return attributes.has("data-target-counter-test") ? [] : [link];
            },
        };
        const chunker = {
            pagesArea,
            source: {
                querySelector(selector) {
                    assert.equal(selector, "#part\\:two");
                    return { getAttribute: () => "target-ref" };
                },
            },
        };
        const rules = [];
        const styleSheet = { cssRules: [], insertRule: (rule) => rules.push(rule) };
        const Handler = class {};
        const TargetCounters = new Function(
            "Handler",
            "jscellsPageTarget",
            "attr",
            "querySelectorEscape",
            "UUID",
            "window",
            "document",
            `return ${runtime.slice(start, end)};`,
        )(
            Handler,
            jscellsPageTarget,
            (element) => element.getAttribute("href"),
            (value) => value,
            () => "unique",
            { getComputedStyle: (page) => ({ "counter-reset": page.reset, "counter-increment": page.increment }) },
            { querySelector: () => null },
        );
        const handler = new TargetCounters(chunker, { styleSheet }, {});
        handler.counterTargets = {
            'nav[data-type="toc"] a::after': {
                func: "attr",
                args: ["href"],
                counter: "page",
                variable: "target-counter-test",
                selector: 'nav[data-type="toc"] a::after',
            },
        };
        handler.afterPageLayout(null, page1, null, chunker);
        assert.deepEqual(rules, []);
        laidOut = true;
        handler.afterPageLayout(null, page2, null, chunker);
        assert.equal(rules.length, 1);
        assert.match(rules[0], /counter-reset: target-counter-test 2;/);
    } finally {
        if (oldCSS === undefined) delete globalThis.CSS;
        else globalThis.CSS = oldCSS;
    }
});
