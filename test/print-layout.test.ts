import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import { numberFootnotes, type FootnoteElement } from "../src/browser/index.js";

const template = readFileSync(new URL("../../examples/book.html", import.meta.url), "utf8");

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
