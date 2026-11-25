import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { numberFootnotes, type FootnoteElement } from "../src/browser/index.js";

const template = readFileSync(new URL("../../examples/book.html", import.meta.url), "utf8");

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
