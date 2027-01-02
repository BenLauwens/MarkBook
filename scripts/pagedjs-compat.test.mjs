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
    const start = runtime.indexOf("firstOverflowingChild(node, bounds) {");
    const end = runtime.indexOf("\n\t\tremoveHeightConstraint(", start);
    assert.ok(start >= 0 && end > start);
    const firstOverflowingChild = new Function(
        "isElement",
        "getBoundingClientRect",
        "window",
        `return ({ ${runtime.slice(start, end)} }).firstOverflowingChild;`,
    )(
        (node) => node.nodeType === 1,
        (node) => node.rect,
        { getComputedStyle: (node) => ({ "margin-bottom": String(node.margin ?? 0) }) },
    );
    const bounds = { left: 100, right: 200, top: 100, bottom: 200 };
    const layout = {
        getAncestorPaddingBorderAndMarginSums: () => ({ "border-bottom-width": 0, "margin-bottom": 18 }),
        jscellsWideBounds: (_node, receivedBounds) => receivedBounds,
    };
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
    assert.equal(firstOverflowingChild.call(layout, parent, bounds), overflowing);

    const visibleText = { nodeType: 3, rect: { left: 210, right: 215, top: 110, bottom: 120, width: 5, height: 10 } };
    parent.childNodes = [visibleText];
    parent.lastChild = visibleText;
    assert.equal(firstOverflowingChild.call(layout, parent, bounds), visibleText);

    const emptyElement = { nodeType: 1, dataset: {}, rect: collapsed.rect, margin: 10 };
    parent.childNodes = [emptyElement];
    parent.lastChild = emptyElement;
    assert.equal(firstOverflowingChild.call(layout, parent, bounds), emptyElement);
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
