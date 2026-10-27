import assert from "node:assert/strict";
import { test } from "node:test";
import {
    BODY_MARKER,
    fillTemplate,
    paginate,
    renderBook,
    renderMath,
    numberFootnotes,
    labelCrossReferences,
    type ReferenceElement,
    type FootnoteElement,
    type MathElement,
    type MathRenderer,
} from "../src/browser/index.js";

class Reference implements ReferenceElement {
    constructor(
        readonly attributes: Record<string, string>,
        readonly tag = "p",
        readonly textContent = "",
        readonly children: Record<string, Reference> = {},
    ) {}
    getAttribute(name: string): string | null {
        return this.attributes[name] ?? null;
    }
    setAttribute(name: string, value: string): void {
        this.attributes[name] = value;
    }
    matches(selector: string): boolean {
        return selector.split(", ").includes(this.tag);
    }
    querySelector(selector: string): Reference | null {
        return this.children[selector] ?? null;
    }
}

test("cross-references label headings, numbered and unnumbered environments and every other target", () => {
    const targets = [
        new Reference({ id: "section" }, "section", "", { ":scope > h1": new Reference({}, "h1", "Section title") }),
        new Reference({ id: "part", "data-type": "part" }, "div", "", {
            ":scope > h1": new Reference({}, "h1", "Part I"),
        }),
        new Reference({ id: "theorem", "data-type": "theorem", "data-number": "2" }, "div", "", {
            ":scope > h5, :scope > .admonition-heading > h5": new Reference({}, "h5", "A theorem"),
        }),
        new Reference({ id: "template", "data-type": "template" }, "div", "", {
            ":scope > h5, :scope > .admonition-heading > h5": new Reference({}, "h5", "Reusable"),
        }),
        new Reference({ id: "note", "data-type": "note" }, "aside"),
        new Reference({ id: "figure", "data-label": "Figure 3" }, "figure"),
        new Reference({ id: "equation", "data-type": "equation", "data-label": "Equation 4" }, "div"),
        ...["a.b", "a:b", "123", "é"].map((id) => new Reference({ id })),
    ];
    const references = targets.map((target) => new Reference({ href: `#${target.attributes.id}` }, "a"));
    const root = { querySelectorAll: (selector: string) => (selector === "[id]" ? targets : references) };
    assert.deepEqual(labelCrossReferences(root), { errors: [] });
    assert.deepEqual(
        references.map((reference) => reference.attributes["data-title"]),
        [
            "Section title",
            "Part I",
            "Theorem 2: A theorem",
            "Template: Reusable",
            "Note",
            "Figure 3",
            "Equation 4",
            "a.b",
            "a:b",
            "123",
            "é",
        ],
    );
    targets[2]!.attributes["data-number"] = "5";
    labelCrossReferences(root);
    assert.equal(references[2]?.attributes["data-title"], "Theorem 5: A theorem");
});

test("unresolved and ambiguous cross-references retain visible fallback text and report errors", () => {
    const targets = [new Reference({ id: "duplicate" }), new Reference({ id: "duplicate" })];
    const references = [
        new Reference({ href: "#missing", "data-title": "stale" }),
        new Reference({ href: "#duplicate" }),
        new Reference({ href: "" }),
        new Reference({}),
    ];
    const result = labelCrossReferences({
        querySelectorAll: (selector) => (selector === "[id]" ? targets : references),
    });
    assert.equal(result.errors.length, 4);
    assert.deepEqual(
        references.map((reference) => reference.attributes["data-title"]),
        ["missing", "duplicate", "?", "?"],
    );
});

class Footnote implements FootnoteElement {
    attributes = new Map<string, string>();
    constructor(
        attributes: Record<string, string> = {},
        private section: FootnoteElement | null = null,
    ) {
        for (const [key, value] of Object.entries(attributes)) this.attributes.set(key, value);
    }
    getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
    }
    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
    removeAttribute(name: string): void {
        this.attributes.delete(name);
    }
    closest(): FootnoteElement | null {
        return this.section;
    }
}

test("footnote identity is independent of selector syntax, definition order and repeated references", () => {
    const ids = ["a.b", "a:b", "123", "é", "other"];
    const definitions = ids.map((id) => new Footnote({ id }));
    const references = ["a:b", "a.b", "a:b", "123", "é", "other"].map((id) => new Footnote({ href: `#${id}` }));
    const root = {
        querySelectorAll: (selector: string) => (selector.startsWith("div") ? [...definitions].reverse() : references),
    };
    const result = numberFootnotes(root);
    assert.deepEqual(result.errors, []);
    assert.deepEqual(
        result.references.map(({ number, first }) => ({ number, first })),
        [
            { number: 1, first: true },
            { number: 2, first: true },
            { number: 1, first: false },
            { number: 3, first: true },
            { number: 4, first: true },
            { number: 5, first: true },
        ],
    );
    assert.deepEqual(
        definitions.map((note) => note.getAttribute("data-number")),
        ["2", "1", "3", "4", "5"],
    );
    assert.deepEqual(numberFootnotes(root), result);
});

test("footnotes restart per section but repeated references to an earlier definition keep its number", () => {
    const firstSection = new Footnote();
    const secondSection = new Footnote();
    const definitions = ["a", "b", "c"].map((id) => new Footnote({ id }));
    const references = [
        new Footnote({ href: "#a" }, firstSection),
        new Footnote({ href: "#b" }, firstSection),
        new Footnote({ href: "#c" }, secondSection),
        new Footnote({ href: "#b" }, secondSection),
    ];
    const result = numberFootnotes({
        querySelectorAll: (selector) => (selector.startsWith("div") ? definitions : references),
    });
    assert.deepEqual(result.errors, []);
    assert.deepEqual(
        result.references.map(({ number }) => number),
        [1, 2, 1, 2],
    );
});

test("missing or ambiguous footnote targets are reported rather than silently numbered", () => {
    const definitions = [new Footnote({ id: "duplicate" }), new Footnote({ id: "duplicate" })];
    const references = [new Footnote({ href: "#missing" }), new Footnote({ href: "#duplicate" }), new Footnote()];
    const result = numberFootnotes({
        querySelectorAll: (selector) => (selector.startsWith("div") ? definitions : references),
    });
    assert.equal(result.references.length, 0);
    assert.equal(result.errors.length, 3);
    assert.ok(references.every((reference) => reference.getAttribute("data-number") === null));
});

test("renumbering clears stale numbers when a reference no longer resolves", () => {
    const definition = new Footnote({ id: "a" });
    const reference = new Footnote({ href: "#a" });
    const root = { querySelectorAll: (selector: string) => (selector.startsWith("div") ? [definition] : [reference]) };
    assert.equal(numberFootnotes(root).references.length, 1);
    reference.setAttribute("href", "#missing");
    assert.equal(numberFootnotes(root).errors.length, 1);
    assert.equal(reference.getAttribute("data-number"), null);
    assert.equal(definition.getAttribute("data-number"), null);
});

class FakeElement implements MathElement {
    attributes = new Map<string, string>();
    constructor(public textContent: string | null) {}
    hasAttribute(name: string): boolean {
        return this.attributes.has(name);
    }
    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }
}

const root = (...elements: FakeElement[]) => ({
    selector: "",
    querySelectorAll(selector: string) {
        this.selector = selector;
        return elements;
    },
});

const recording = () => {
    const calls: { tex: string; displayMode: boolean; throwOnError: boolean }[] = [];
    const temml: MathRenderer = {
        render(tex, element, options) {
            calls.push({ tex, ...options });
            (element as FakeElement).textContent = `<math>${tex}</math>`;
        },
    };
    return { temml, calls };
};

test("renderMath renders display and inline math without the delimiters", () => {
    const { temml, calls } = recording();
    const display = new FakeElement("\n\\[\nE = mc^2\n\\]\n");
    const inline = new FakeElement("\\(a + b\\)");
    const result = renderMath(root(display, inline), temml);
    assert.deepEqual(calls, [
        { tex: "E = mc^2", displayMode: true, throwOnError: true },
        { tex: "a + b", displayMode: false, throwOnError: true },
    ]);
    assert.deepEqual(result, { rendered: 2, errors: [] });
    assert.equal(display.attributes.get("data-math-rendered"), "true");
});

test("renderMath selects .math-tex elements by default and accepts another selector", () => {
    const { temml } = recording();
    const fake = root();
    renderMath(fake, temml);
    assert.equal(fake.selector, ".math-tex");
    renderMath(fake, temml, { selector: ".m" });
    assert.equal(fake.selector, ".m");
});

test("renderMath skips elements that are already rendered", () => {
    const { temml, calls } = recording();
    const element = new FakeElement("\\(x\\)");
    renderMath(root(element), temml);
    const again = renderMath(root(element), temml);
    assert.equal(calls.length, 1);
    assert.deepEqual(again, { rendered: 0, errors: [] });
});

test("a Temml error restores the original content and is reported, the others still render", () => {
    const original = "\\(\\badmacro\\)";
    const bad = new FakeElement(original);
    const good = new FakeElement("\\(x\\)");
    const temml: MathRenderer = {
        render(tex, element) {
            (element as FakeElement).textContent = "partial";
            if (tex.includes("bad")) throw new Error("Undefined control sequence");
            (element as FakeElement).textContent = "ok";
        },
    };
    const result = renderMath(root(bad, good), temml);
    assert.equal(bad.textContent, original);
    assert.equal(bad.hasAttribute("data-math-rendered"), false);
    assert.equal(good.textContent, "ok");
    assert.equal(result.rendered, 1);
    assert.equal(result.errors.length, 1);
    assert.equal(result.errors[0]?.element, bad);
    assert.equal(result.errors[0]?.message, "Undefined control sequence");
    assert.equal(result.errors[0]?.source, original);
});

test("content without math delimiters is an error and is left alone", () => {
    const { temml, calls } = recording();
    const element = new FakeElement("E = mc^2");
    const result = renderMath(root(element), temml);
    assert.equal(calls.length, 0);
    assert.equal(element.textContent, "E = mc^2");
    assert.equal(result.errors.length, 1);
});

test("a thrown value that is not an Error is reported as text", () => {
    const element = new FakeElement("\\(x\\)");
    const result = renderMath(root(element), {
        render() {
            throw "boom";
        },
    });
    assert.equal(result.errors[0]?.message, "boom");
});

test("paginate waits for the fonts, then previews and reports the page count", async () => {
    const order: string[] = [];
    const fonts = {
        ready: Promise.resolve().then(() => {
            order.push("fonts");
        }),
    };
    const result = await paginate(
        {
            async preview() {
                order.push("preview");
                return { total: 12 };
            },
        },
        { fonts },
    );
    assert.deepEqual(order, ["fonts", "preview"]);
    assert.deepEqual(result, { ok: true, pages: 12 });
});

test("paginate works without fonts and without a page count", async () => {
    const result = await paginate({ preview: async () => undefined });
    assert.deepEqual(result, { ok: true });
});

test("paginate never throws: a Paged.js error or a failing fonts promise is reported or ignored", async () => {
    const failed = await paginate({
        preview: async () => {
            throw new Error("layout failed");
        },
    });
    assert.deepEqual(failed, { ok: false, error: "layout failed" });
    const fontsFailed = await paginate(
        { preview: async () => ({ total: 1 }) },
        { fonts: { ready: Promise.reject(new Error("x")) } },
    );
    assert.deepEqual(fontsFailed, { ok: true, pages: 1 });
});

test("renderBook renders the math first and paginates afterwards", async () => {
    const order: string[] = [];
    const element = new FakeElement("\\(x\\)");
    const result = await renderBook({
        root: root(element),
        temml: {
            render() {
                order.push("math");
            },
        },
        paginator: {
            async preview() {
                order.push("paged");
                return { total: 3 };
            },
        },
    });
    assert.deepEqual(order, ["math", "paged"]);
    assert.deepEqual(result, { math: { rendered: 1, errors: [] }, pagination: { ok: true, pages: 3 } });
});

test("renderBook paginates even when some math failed", async () => {
    const result = await renderBook({
        root: root(new FakeElement("\\(x\\)")),
        temml: {
            render() {
                throw new Error("bad");
            },
        },
        paginator: { preview: async () => ({ total: 1 }) },
    });
    assert.equal(result.math.errors.length, 1);
    assert.deepEqual(result.pagination, { ok: true, pages: 1 });
});

test("fillTemplate replaces the body marker and keeps dollar signs in the body", () => {
    const template = `<html>\n${BODY_MARKER}\n</html>\n`;
    assert.equal(BODY_MARKER, "<!-- markbook:body -->");
    assert.equal(fillTemplate(template, "<body>$& $1 $$</body>"), "<html>\n<body>$& $1 $$</body>\n</html>\n");
});

test("fillTemplate requires exactly one marker", () => {
    assert.throws(() => fillTemplate("<html></html>", "<body></body>"), RangeError);
    assert.throws(() => fillTemplate(`${BODY_MARKER}${BODY_MARKER}`, "<body></body>"), RangeError);
    assert.throws(() => fillTemplate(BODY_MARKER, 1 as never), TypeError);
});
