import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const template = readFileSync(new URL("../../examples/book.html", import.meta.url), "utf8");

class Element {
    attributes = new Map<string, string>();
    children: Element[] = [];
    textContent = "";
    className = "";
    alt = "";
    src = "";
    id = "";
    descendants: Element[] = [];
    heading: Element | null = null;
    beforeNodes: Element[] = [];
    afterNodes: Element[] = [];
    matches(selector: string) {
        return selector === 'section[data-type="titlepage"]' && this.getAttribute("data-type") === "titlepage";
    }
    hasAttribute(name: string) {
        return this.attributes.has(name);
    }
    getAttribute(name: string) {
        return this.attributes.get(name) ?? null;
    }
    setAttribute(name: string, value: string) {
        this.attributes.set(name, value);
    }
    querySelector() {
        return this.heading;
    }
    querySelectorAll(selector: string) {
        return this.descendants.filter((child) =>
            selector === "[id]" ? Boolean(child.id) : child.hasAttribute("clip-path"),
        );
    }
    before(...nodes: Element[]) {
        this.beforeNodes.push(...nodes);
    }
    after(...nodes: Element[]) {
        this.afterNodes.push(...nodes);
    }
    append(...nodes: Element[]) {
        this.children.push(...nodes);
    }
    async decode() {}
}

function prepare(inlineBadge = false) {
    const start = template.indexOf('const defaultBadgeUrl = "images/erm-badge.svg";');
    const end = template.indexOf("// The note moves", start);
    assert.ok(start >= 0 && end > start);
    const source = inlineBadge
        ? template.slice(start, end).replace('const defaultBadgeSvg = "";', 'const defaultBadgeSvg = "<svg/>";')
        : template.slice(start, end);
    return runInNewContext(`${source}; prepareTitlePages`, {
        document: {
            createElement: () => new Element(),
            createElementNS: () => new Element(),
            importNode: (node: Element) => node,
            baseURI: "https://example.test/books/",
        },
        window: { opener: null },
        Image: Element,
        DOMParser: class {
            parseFromString() {
                const svg = new Element();
                svg.id = "svg174";
                const clip = new Element();
                clip.id = "clip-0";
                const shape = new Element();
                shape.setAttribute("clip-path", "url(#clip-0)");
                svg.descendants.push(clip, shape);
                return { documentElement: svg, querySelector: () => null };
            }
        },
        URL,
    }) as (root: { children: Element[] }) => Promise<void>;
}

function section(attributes: Record<string, string>) {
    const result = new Element();
    result.setAttribute("data-type", "titlepage");
    for (const [name, value] of Object.entries(attributes)) result.setAttribute(`data-${name}`, value);
    result.heading = new Element();
    return result;
}

test("metadata creates a cover with literal text, two rank lines and a default badge", async () => {
    const page = section({
        author: "<img onerror=alert(1)>",
        rank: "Colonel IMM",
        "rank-2": "Professor",
        year: "2026",
        course: "ES123",
    });
    await prepare()({ children: [page] });
    assert.ok(page.hasAttribute("data-cover"));
    const header = page.heading!.beforeNodes[0]!;
    assert.equal(header.children[1]!.src, "images/erm-badge.svg");
    assert.equal(header.children[2]!.textContent, "Royal Military Academy");
    const [author, year, course] = page.heading!.afterNodes;
    assert.equal(
        author!.children.map((child) => child.textContent).join("|"),
        "<img onerror=alert(1)>|Colonel IMM|Professor",
    );
    assert.equal(author!.children[0]!.className, "titlepage-author-name");
    assert.equal(author!.children[1]!.className, "");
    assert.equal(year!.textContent, "2026");
    assert.equal(course!.textContent, "ES123");
});

test("a rank without an author is not styled as the author", async () => {
    const page = section({ rank: "Professor" });
    await prepare()({ children: [page] });
    assert.equal(page.heading!.afterNodes[0]!.children[0]!.className, "");
});

test("the author is between rank and university sizes and shares the title colour", () => {
    const css = readFileSync(new URL("../../examples/book.css", import.meta.url), "utf8");
    const rule = (selector: string) => {
        const content = css.split(`${selector} {`)[1]?.split("}")[0];
        assert.ok(content, `Missing ${selector} rule`);
        return content;
    };
    const author = rule(".titlepage-author-name");
    const title = rule('section[data-top-level][data-type="titlepage"][data-cover] > h1');
    const size = (content: string) => Number(content.match(/font-size:\s*([\d.]+)pt/)?.[1]);
    assert.ok(size(rule(".titlepage-author")) < size(author));
    assert.ok(size(author) < size(rule(".titlepage-university")));
    assert.match(author, /color:\s*var\(--titlepage-title-color\)/);
    assert.match(title, /color:\s*var\(--titlepage-title-color\)/);
});

test("legacy title pages are unchanged and badge URLs accept only HTTPS or relative paths", async () => {
    const legacy = section({});
    const custom = section({ "badge-url": "../badge.png" });
    await prepare()({ children: [legacy, custom] });
    assert.equal(legacy.hasAttribute("data-cover"), false);
    assert.equal(custom.heading!.beforeNodes[0]!.children[1]!.src, "https://example.test/badge.png");
    for (const url of [
        "javascript:alert(1)",
        "http://example.test/a.png",
        "//example.test/a.png",
        "data:image/png,x",
        "\\\\example.test/a",
    ]) {
        await assert.rejects(prepare()({ children: [section({ "badge-url": url })] }), /badge URL/);
    }
});

test("embedded SVG badges get independent clip references without loading an image", async () => {
    const first = section({ year: "2026" });
    const second = section({ year: "2027" });
    await prepare(true)({ children: [first, second] });
    for (const [index, page] of [first, second].entries()) {
        const badge = page.heading!.beforeNodes[0]!.children[1]!;
        const prefix = `titlepage-badge-${index + 1}-`;
        assert.equal(badge.id, `${prefix}svg174`);
        assert.equal(badge.descendants[0]!.id, `${prefix}clip-0`);
        assert.equal(badge.descendants[1]!.getAttribute("clip-path"), `url(#${prefix}clip-0)`);
        assert.equal(badge.getAttribute("aria-label"), "Academy badge");
    }
});

test("cover diagonals use matching hairlines with complete header boundaries", async () => {
    const page = section({ year: "2026" });
    await prepare()({ children: [page] });
    const header = page.heading!.beforeNodes[0]!.children[0]!;
    const year = page.heading!.afterNodes[1]!.children[0]!;
    assert.equal(header.getAttribute("stroke-width"), "0.11");
    assert.equal(year.getAttribute("stroke-width"), "0.11");
    const coordinates = (line: Element) => ["x1", "y1", "x2", "y2"].map((key) => line.getAttribute(key)).join(",");
    assert.equal(coordinates(header.children[0]!), "40.5,0,101.5,61");
    assert.equal(coordinates(header.children[1]!), "37.5,0,98.5,61");
    assert.ok(!header.children.some((line) => coordinates(line) === "43,0,104,61"));
    assert.ok(
        header.children.some((line) => line.getAttribute("x1") === "21.5" && Number(line.getAttribute("y1")) > 40),
    );
    assert.ok(header.children.some((line) => coordinates(line) === "99,0,160,61"));
    assert.ok(year.children.length > 0);
});
