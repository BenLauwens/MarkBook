import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { numberFootnotes, type FootnoteElement } from "../src/browser/index.js";

const template = readFileSync(new URL("../../examples/book.html", import.meta.url), "utf8");

test("pagination restores missing unique source anchors without inventing or duplicating IDs", () => {
    const start = template.indexOf("function restorePageAnchors(");
    const end = template.indexOf("window.Paged.registerHandlers(class", start);
    assert.ok(start >= 0 && end > start);
    const restore = runInNewContext(`(${template.slice(start, end).trim()})`) as (
        source: { querySelectorAll(selector: string): TestAnchor[] },
        pagesArea: { querySelectorAll(selector: string): TestAnchor[] },
    ) => void;
    class TestAnchor {
        attributes = new Map<string, string>();
        constructor(id: string | null, ref: string) {
            if (id !== null) this.attributes.set("id", id);
            this.attributes.set("data-ref", ref);
        }
        getAttribute(name: string) {
            return this.attributes.get(name) ?? null;
        }
        hasAttribute(name: string) {
            return this.attributes.has(name);
        }
        setAttribute(name: string, value: string) {
            this.attributes.set(name, value);
        }
    }
    const originals = [
        new TestAnchor("first", "r1"),
        new TestAnchor("existing", "r2"),
        new TestAnchor("ambiguous", "r3"),
        new TestAnchor("ambiguous", "r4"),
    ];
    const first = new TestAnchor(null, "r1");
    const continuation = new TestAnchor(null, "r1");
    const existing = new TestAnchor("existing", "r2");
    const ambiguous = new TestAnchor(null, "r3");
    const unrelated = new TestAnchor(null, "unrelated");
    const rendered = [first, continuation, existing, ambiguous, unrelated];
    restore(
        { querySelectorAll: () => originals },
        {
            querySelectorAll: (selector) =>
                selector === "[id]" ? rendered.filter((e) => e.hasAttribute("id")) : rendered,
        },
    );
    assert.equal(first.getAttribute("id"), "first");
    assert.equal(continuation.hasAttribute("id"), false);
    assert.equal(existing.getAttribute("id"), "existing");
    assert.equal(ambiguous.hasAttribute("id"), false);
    assert.equal(unrelated.hasAttribute("id"), false);
});

class SvgLabel {
    namespaceURI = "http://www.w3.org/2000/svg";
    family = "JuliaMono, monospace";
    style = { fontSize: "" };
    attributes = new Map<string, string>();
    parentElement: SvgLabel | null = null;
    matrix = { c: 0, d: 1 };
    inAside = false;
    inMargin = false;
    inWide = false;
    inline = false;
    hasAttribute(name: string) {
        return this.attributes.has(name);
    }
    setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
    }
    removeAttribute(name: string) {
        this.attributes.delete(name);
    }
    closest(selector: string) {
        if (selector.includes("figure:not(.wide)")) return this.inMargin ? {} : null;
        return this.inAside || (selector.includes("figure.wide") && this.inWide && !this.inline) ? {} : null;
    }
    getScreenCTM() {
        return this.matrix;
    }
}

function svgSizing() {
    const start = template.indexOf("function sizeSvgMonospace(");
    const end = template.indexOf("// A running element", start);
    assert.ok(start >= 0 && end > start);
    return runInNewContext(`(${template.slice(start, end).trim()})`, {
        getComputedStyle: (node: SvgLabel) => ({ fontFamily: node.family }),
        console,
    }) as (root: { querySelectorAll(): SvgLabel[] }, margin?: boolean) => void;
}

test("default monospace SVG labels retain inline-code point sizes through scaling and rotation", () => {
    const size = svgSizing();
    const main = new SvgLabel();
    main.matrix = { c: -0.5, d: 0 };
    const span = new SvgLabel();
    span.parentElement = main;
    span.matrix = main.matrix;
    const root = { querySelectorAll: () => [main, span] };
    for (const margin of [false, true, false]) {
        size(root, margin);
        const expected = margin ? 6.92 : 8.68;
        for (const node of [main, span]) {
            assert.ok(Math.abs(parseFloat(node.style.fontSize) * 0.5 - expected) < 0.0001);
            assert.equal(node.family, "JuliaMono, monospace");
        }
    }
    const aside = new SvgLabel();
    aside.inAside = true;
    size({ querySelectorAll: () => [aside] });
    assert.equal(parseFloat(aside.style.fontSize), 6.92);
});

test("SVG sizing preserves explicit text and ancestor font sizes and leaves proportional fonts alone", () => {
    const size = svgSizing();
    const labels: SvgLabel[] = [];
    for (const inherited of [false, true]) {
        for (const attribute of [false, true]) {
            const text = new SvgLabel();
            const author = inherited ? new SvgLabel() : text;
            if (inherited) text.parentElement = author;
            if (attribute) author.attributes.set("font-size", "18");
            else author.style.fontSize = "18px";
            labels.push(text);
        }
    }
    const proportional = new SvgLabel();
    proportional.family = '"STIX Two Text", serif';
    labels.push(proportional);
    const fallback = new SvgLabel();
    fallback.family = "Arial, monospace";
    labels.push(fallback);
    const originalSizes = labels.map((text) => text.style.fontSize);
    size({ querySelectorAll: () => labels }, true);
    for (const [index, text] of labels.entries()) {
        assert.equal(text.hasAttribute("data-print-monospace"), false);
        assert.equal(text.style.fontSize, originalSizes[index]);
    }
    const margin = new SvgLabel();
    margin.inMargin = true;
    size({ querySelectorAll: () => [margin] });
    assert.equal(margin.style.fontSize, "");
    size({ querySelectorAll: () => [margin] }, true);
    assert.equal(parseFloat(margin.style.fontSize), 6.92);
});

test("wide SVG labels use margin sizing, while inline takes precedence over wide", () => {
    const size = svgSizing();
    const wide = new SvgLabel();
    wide.inWide = true;
    wide.matrix = { c: 0, d: 2 };
    const inline = new SvgLabel();
    inline.inWide = true;
    inline.inline = true;
    inline.matrix = { c: 0, d: 0.5 };
    size({ querySelectorAll: () => [wide, inline] });
    assert.equal(parseFloat(wide.style.fontSize) * 2, 6.92);
    assert.equal(parseFloat(inline.style.fontSize) * 0.5, 8.68);
});

test("printed generic SVG monospace labels use JuliaMono without changing explicit fonts or sizes", () => {
    const size = svgSizing();
    const generic = new SvgLabel();
    generic.family = "monospace";
    const ui = new SvgLabel();
    ui.family = "ui-monospace";
    ui.attributes.set("font-size", "18");
    const named = new SvgLabel();
    named.family = "Consolas, monospace";
    size({ querySelectorAll: () => [generic, ui, named] }, true);
    assert.ok(generic.hasAttribute("data-print-monospace-family"));
    assert.ok(ui.hasAttribute("data-print-monospace-family"));
    assert.equal(ui.style.fontSize, "");
    assert.equal(ui.attributes.get("font-size"), "18");
    assert.ok(!named.hasAttribute("data-print-monospace-family"));
    generic.family = "Georgia";
    size({ querySelectorAll: () => [generic] }, true);
    assert.ok(!generic.hasAttribute("data-print-monospace-family"));
});

test("slides use ordinary Arabic page numbering until dedicated presentation layout exists", () => {
    const start = template.indexOf("function markNumbering(");
    const end = template.indexOf("const defaultBadgeUrl", start);
    assert.ok(start >= 0 && end > start);
    const markNumbering = runInNewContext(`(${template.slice(start, end).trim()})`) as (body: unknown) => void;
    const attributes = new Map([["data-type", "slides"]]);
    markNumbering({
        children: [
            {
                matches: () => true,
                getAttribute: (name: string) => attributes.get(name),
                setAttribute: (name: string, value: string) => attributes.set(name, value),
            },
        ],
    });
    assert.equal(attributes.get("data-top-level"), "");
    assert.equal(attributes.get("data-numbering-start"), "");
    assert.equal(attributes.has("data-numbering"), false);
    const css = readFileSync(new URL("../../examples/book.css", import.meta.url), "utf8");
    assert.match(css, /section\[data-top-level\]\[data-type="slides"\],[^{]+\{\s*page: numbered;/);
    assert.match(css, /section\[data-top-level\]\[data-type="slides"\],[^{]+\{\s*break-before: recto;/);
});

test("level-2 headings in part chapters retain their printed numbers", () => {
    const start = template.indexOf("function numberSectionHeadings(");
    const end = template.indexOf("function titlepageDiagonals(", start);
    assert.ok(start >= 0 && end > start);
    const numberHeadings = runInNewContext(`(${template.slice(start, end).trim()})`) as (root: unknown) => void;
    const makeHeading = (textContent: string) => {
        const attributes = new Map<string, string>();
        return {
            textContent,
            attributes,
            setAttribute: (name: string, value: unknown) => attributes.set(name, String(value)),
        };
    };
    const makeChapter = (headings: ReturnType<typeof makeHeading>[]) => {
        const title = makeHeading("Chapter");
        return {
            querySelector: (selector: string) => {
                assert.equal(selector, ":scope > h1");
                return title;
            },
            querySelectorAll: (selector: string) => {
                assert.match(selector, /section\[data-type="sect1"\]/);
                return headings;
            },
            title,
        };
    };
    const directHeadings: [ReturnType<typeof makeHeading>, ReturnType<typeof makeHeading>] = [
        makeHeading("Direct one"),
        makeHeading("Direct two"),
    ];
    const partHeadings: [ReturnType<typeof makeHeading>, ReturnType<typeof makeHeading>] = [
        makeHeading("Part one"),
        makeHeading("Part two"),
    ];
    const chapters: [ReturnType<typeof makeChapter>, ReturnType<typeof makeChapter>] = [
        makeChapter(directHeadings),
        makeChapter(partHeadings),
    ];
    numberHeadings({
        querySelectorAll: (selector: string) => {
            assert.equal(selector, "section[data-top-level], div[data-type='part'] > section");
            return chapters;
        },
    });
    assert.equal(chapters[0].title.attributes.get("data-chapter-title"), "Chapter");
    assert.equal(directHeadings[1].attributes.get("data-number"), "2");
    assert.equal(partHeadings[0].attributes.get("data-number"), "1");
    assert.equal(partHeadings[1].attributes.get("data-number"), "2");
    assert.equal(partHeadings[1].attributes.get("data-running-title"), "2. Part two");
});

test("headings retain two content lines across blocks without counting inline spans as extra lines", () => {
    const start = template.indexOf("class HeadingLines");
    const end = template.indexOf("window.Paged.registerHandlers(HeadingLines)", start);
    assert.ok(start >= 0 && end > start);
    type TextNode = { textContent: string; top: number; parentElement: { closest(): unknown } };
    let nodes: TextNode[] = [];
    const handler = runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
        Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
        NodeFilter: { SHOW_TEXT: 4 },
        document: {
            createTreeWalker: () => {
                let index = 0;
                return { nextNode: () => nodes[index++] };
            },
            createRange: () => {
                let node: TextNode;
                return {
                    selectNodeContents(text: TextNode) {
                        node = text;
                    },
                    getClientRects: () => [{ top: node.top, bottom: node.top + 18, left: 0, width: 50, height: 18 }],
                };
            },
        },
    }) as { onOverflow(overflow: unknown, rendered: unknown, bounds: unknown): unknown };
    const heading = { parentElement: {}, compareDocumentPosition: () => 4 };
    const rendered = { querySelectorAll: () => [heading] };
    const bounds = { bottom: 100, right: 100 };
    const text = (top: number, isHeading = false): TextNode => ({
        textContent: "Text",
        top,
        parentElement: { closest: () => (isHeading ? heading : null) },
    });
    for (const [content, shouldMove] of [
        [[text(80), text(81), text(100)], true],
        [[text(80), text(74), text(100)], true],
        [[text(60), text(61), text(80)], false],
        [[text(80), text(60, true)], true],
    ] as const) {
        nodes = [...content];
        let moved = false;
        const overflow = {
            comparePoint: () => -1,
            setStartBefore(target: unknown) {
                assert.equal(target, heading);
                moved = true;
            },
        };
        handler.onOverflow(overflow, rendered, bounds);
        assert.equal(moved, shouldMove);
    }
    assert.equal(handler.onOverflow(undefined, rendered, bounds), undefined);
});

test("overflowing listings move only when fewer than eight rendered lines fit", () => {
    const start = template.indexOf("class ListingLines");
    const end = template.indexOf("window.Paged.registerHandlers(ListingLines)", start);
    assert.ok(start >= 0 && end > start);
    let remeasurements = 0;
    const handler = runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
        getComputedStyle: () => ({ lineHeight: "10px", borderTopWidth: "1px", paddingTop: "2px" }),
        jscellsRemeasureListingOverflow: (layout: { findOverflow(): unknown }) => {
            remeasurements++;
            return layout.findOverflow();
        },
    }) as { onOverflow(overflow: unknown, rendered: unknown, bounds: unknown, layout?: unknown): unknown };
    let first = { top: 18, left: 0 };
    const listing = {
        getClientRects: () => [first, { top: 0, left: 200 }],
        getBoundingClientRect: () => assert.fail("Measure the first fragment, not the combined columns"),
        style: { paddingBottom: "", borderBottomWidth: "" },
    };
    const span = { closest: () => listing };
    const rendered = { contains: (element: unknown) => element === listing };
    const bounds = { bottom: 100, height: 100, right: 100 };
    const moved: unknown[] = [];
    const overflow = {
        startContainer: { nodeType: 3, parentElement: span },
        setStartBefore: (element: unknown) => moved.push(element),
    };
    const updated = {};
    const layout = { findOverflow: () => updated };

    assert.equal(handler.onOverflow(overflow, rendered, bounds, layout), overflow);
    assert.deepEqual(moved, [listing]);
    first = { top: 17, left: 0 };
    assert.equal(handler.onOverflow(overflow, rendered, bounds, layout), updated);
    assert.equal(remeasurements, 1);
    assert.equal(listing.style.paddingBottom, "0");
    assert.equal(listing.style.borderBottomWidth, "0");
    assert.equal(moved.length, 1);
    first = { top: 18, left: 100 };
    assert.equal(handler.onOverflow(overflow, rendered, bounds), undefined);
    first = { top: 18, left: 0 };
    assert.equal(handler.onOverflow(overflow, rendered, { ...bounds, height: 82 }), undefined);
    assert.equal(handler.onOverflow(undefined, rendered, bounds), undefined);
    assert.equal(
        handler.onOverflow({ startContainer: { nodeType: 1, closest: () => null } }, rendered, bounds),
        undefined,
    );
    assert.equal(moved.length, 1);
});

test("listing pagination preserves blank and repeated lines and continuation offsets", () => {
    const start = template.indexOf("class ListingLines");
    const end = template.indexOf("window.Paged.registerHandlers(ListingLines)", start);
    assert.ok(start >= 0 && end > start);
    const parts: string[][] = [];
    const nodes = ["same\n\nsame\n", "highlighted"].map((data) => ({
        data,
        replaceWith(fragment: { children: { textContent: string }[] }) {
            parts.push(fragment.children.map((child) => child.textContent));
        },
    }));
    const handler = runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
        NodeFilter: { SHOW_TEXT: 4 },
        document: {
            createTreeWalker: () => {
                let index = 0;
                return { nextNode: () => nodes[index++] };
            },
            createDocumentFragment: () => ({
                children: [] as { textContent: string }[],
                append(child: { textContent: string }) {
                    this.children.push(child);
                },
            }),
            createElement: () => ({ textContent: "" }),
        },
    }) as {
        beforeParsed(root: unknown): void;
        onPageLayout(wrapper: unknown, token: unknown): void;
        onBreakToken(token: unknown, overflow?: unknown): unknown;
    };
    handler.beforeParsed({ querySelectorAll: () => [{}] });
    assert.deepEqual(parts, [["same\n", "\n", "same\n"], ["highlighted"]]);

    const source = {};
    const token = { node: source, offset: 2 };
    const text = { nodeType: 3, parentElement: { closest: () => ({}) } };
    handler.onPageLayout({}, { node: source, offset: 100 });
    assert.equal(handler.onBreakToken(token, { startContainer: text, startOffset: 12 }), token);
    assert.equal(token.offset, 112);
    assert.equal(handler.onBreakToken({ node: {}, offset: 2 }, { startContainer: text, startOffset: 12 }), undefined);
    assert.equal(handler.onBreakToken(token), undefined);
});

test("split flow tables repeat their header before continuation rows are measured", () => {
    const start = template.indexOf("class TableHeaders");
    const end = template.indexOf("window.Paged.registerHandlers(TableHeaders)", start);
    assert.ok(start >= 0 && end > start);
    const handler = runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
    }) as { renderNode(clone: unknown, node: unknown): void };
    const identities = [
        new Map([
            ["id", "heading"],
            ["data-ref", "header-ref"],
        ]),
        new Map([["id", "cell"]]),
    ];
    const header = {
        removeAttribute(name: string) {
            identities[0]?.delete(name);
        },
        querySelectorAll: () =>
            identities.slice(1).map((attributes) => ({ removeAttribute: (name: string) => attributes.delete(name) })),
    };
    const source = { tHead: { cloneNode: () => header } };
    const table = {
        tHead: null as typeof header | null,
        firstChild: { name: "tbody" },
        insertBefore(child: typeof header, before: unknown) {
            assert.equal(before, this.firstChild);
            this.tHead = child;
        },
    };
    const element = {
        nodeType: 1,
        closest: (selector: string) => (selector === "tbody" ? {} : source),
    };
    const clone = { nodeType: 1, closest: () => table };
    handler.renderNode(clone, element);
    assert.equal(table.tHead, header);
    assert.ok(identities.every((attributes) => attributes.size === 0));
    source.tHead.cloneNode = () => assert.fail("An existing header must not be duplicated");
    handler.renderNode(clone, element);
    handler.renderNode({ nodeType: 3, parentElement: clone }, { nodeType: 3, parentElement: element });
});

test("table headers are not inserted into initial shells, headerless tables or margin tables", () => {
    const start = template.indexOf("class TableHeaders");
    const end = template.indexOf("window.Paged.registerHandlers(TableHeaders)", start);
    const handler = runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
    }) as { renderNode(clone: unknown, node: unknown): void };
    const table = {
        tHead: null,
        insertBefore: () => assert.fail("This table must not receive a repeated header"),
    };
    for (const source of [null, { tHead: null }, { tHead: { cloneNode: () => assert.fail("Initial table shell") } }]) {
        handler.renderNode(
            { nodeType: 1, closest: () => table },
            { nodeType: 1, closest: (selector: string) => (selector === "tbody" ? null : source) },
        );
    }
});

interface MarginPage {
    name?: string;
    blank?: boolean;
    element: {
        dataset: Record<string, string>;
        querySelectorAll?: () => { replaceChildren(): void }[];
    };
    createWrapper(): void;
}

interface MarginHandler {
    carried: unknown[];
    afterRendered(pages: MarginPage[], chunker: unknown): Promise<void>;
    afterPageLayout(element: MarginPage["element"], page: MarginPage): void;
}

function marginHandler(): MarginHandler {
    const start = template.indexOf("class AsidePerPage");
    const end = template.indexOf("window.Paged.registerHandlers", start);
    assert.ok(start >= 0 && end > start);
    return runInNewContext(`new (${template.slice(start, end).trim()})()`, {
        window: { Paged: { Handler: class {} } },
        notebookContext: () => "",
        document: {
            createDocumentFragment: () => {
                const children: unknown[] = [];
                return {
                    children,
                    append(child: unknown) {
                        children.push(child);
                    },
                };
            },
            createElement: () => ({ dataset: {} }),
        },
    }) as MarginHandler;
}

test("trailing margins get continuation pages with lifecycle hooks and an accurate page count", async () => {
    const handler = marginHandler();
    handler.carried = ["one", "two", "three"];
    const pages: MarginPage[] = [{ name: "roman", element: { dataset: {} }, createWrapper() {} }];
    const order: string[] = [];
    let count = 0;
    const chunker = {
        total: 1,
        pagesArea: {
            style: {
                setProperty(name: string, value: number) {
                    assert.equal(name, "--pagedjs-page-count");
                    count = value;
                },
            },
        },
        addPage() {
            this.total++;
            const page: MarginPage = {
                element: { dataset: {} },
                createWrapper() {
                    order.push("wrapper");
                },
            };
            pages.push(page);
            return page;
        },
        emit(name: string) {
            order.push(name);
        },
        hooks: {
            beforePageLayout: {
                async trigger(page: MarginPage, content: { children: { dataset: Record<string, string> }[] }) {
                    order.push("before");
                    assert.equal(content.children[0]?.dataset.splitFrom, "margin-continuation");
                    assert.equal(content.children[0]?.dataset.page, "roman");
                    page.name = "roman";
                },
            },
            afterPageLayout: {
                async trigger() {
                    order.push("after");
                    handler.carried.shift();
                },
            },
            finalizePage: {
                async trigger() {
                    order.push("finalize");
                },
            },
        },
    };
    await handler.afterRendered(pages, chunker);
    assert.equal(count, 4);
    assert.equal(chunker.total, 4);
    assert.equal(handler.carried.length, 0);
    assert.ok(pages.slice(1).every((page) => page.element.dataset.marginContinuation === ""));
    assert.deepEqual(
        order,
        Array.from({ length: 3 }, () => ["before", "page", "wrapper", "after", "finalize", "renderedPage"]).flat(),
    );
});

test("continuation failures are reported instead of looping or dropping pending margin content", async () => {
    const handler = marginHandler();
    handler.carried = ["pending"];
    const page = { element: { dataset: {} }, createWrapper() {} };
    const hook = { async trigger() {} };
    await assert.rejects(
        handler.afterRendered([page], {
            addPage: () => page,
            hooks: { beforePageLayout: hook, afterPageLayout: hook, finalizePage: hook },
            emit() {},
        }),
        /Margin continuation made no progress/,
    );
    assert.equal(handler.carried.length, 1);
});

test("blank pages clear running margin copies without consuming pending items", () => {
    const handler = marginHandler();
    handler.carried = ["pending"];
    let cleared = 0;
    const page: MarginPage = {
        blank: true,
        element: {
            dataset: {},
            querySelectorAll: () => [
                {
                    replaceChildren() {
                        cleared++;
                    },
                },
            ],
        },
        createWrapper() {},
    };
    handler.afterPageLayout(page.element, page);
    assert.equal(cleared, 1);
    assert.equal(handler.carried.length, 1);
});

test("print footnotes move each definition only at its first call", () => {
    class Node implements FootnoteElement {
        replacements: unknown[][] = [];
        constructor(public attributes: Record<string, string>) {}
        getAttribute(name: string): string | null {
            return this.attributes[name] ?? null;
        }
        setAttribute(name: string, value: string): void {
            this.attributes[name] = value;
        }
        removeAttribute(name: string): void {
            delete this.attributes[name];
        }
        closest(): null {
            return null;
        }
        replaceWith(...nodes: unknown[]): void {
            this.replacements.push(nodes);
        }
    }
    const definition = new Node({ id: "a:b" });
    const references = [new Node({ href: "#a:b" }), new Node({ href: "#a:b" })];
    const start = template.indexOf("function placeFootnotes");
    const end = template.indexOf("// Browsers do not break", start);
    const place = runInNewContext(`(${template.slice(start, end).trim()})`, {
        numberFootnotes,
        document: { createElement: () => ({ className: "", dataset: {} }) },
        console: {
            error(message: string) {
                assert.fail(message);
            },
        },
    }) as (root: { querySelectorAll(selector: string): Node[] }) => void;
    place({ querySelectorAll: (selector) => (selector.startsWith("div") ? [definition] : references) });
    assert.equal(references[0]?.replacements[0]?.[1], definition);
    assert.equal(references[0]?.replacements[0]?.length, 2);
    assert.equal(references[1]?.replacements[0]?.length, 1);
    assert.equal(definition.getAttribute("data-number"), "1");
});
