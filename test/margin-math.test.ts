import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";

class MathNode {
    localName: string;
    text: string;
    width: number;
    clientWidth = 100;
    children: MathNode[] = [];
    parentElement?: MathNode;
    attributes = new Map<string, string>();
    style: Record<string, string> = {};

    constructor(name: string, text = "", width = 0) {
        this.localName = name;
        this.text = text;
        this.width = width;
    }

    get firstElementChild(): MathNode | undefined {
        return this.children[0];
    }

    get textContent(): string {
        return this.text + this.children.map((child) => child.textContent).join("");
    }

    setAttribute(name: string, value: string): void {
        this.attributes.set(name, value);
    }

    getAttribute(name: string): string | null {
        return this.attributes.get(name) ?? null;
    }

    hasAttribute(name: string): boolean {
        return this.attributes.has(name);
    }

    append(...nodes: MathNode[]): void {
        for (const node of nodes) {
            node.parentElement = this;
            this.children.push(node);
        }
    }

    replaceChildren(...nodes: MathNode[]): void {
        this.children = [];
        this.append(...nodes);
    }

    cloneNode(): MathNode {
        const node = new MathNode(this.localName, this.text, this.width);
        node.attributes = new Map(this.attributes);
        node.append(...this.children.map((child) => child.cloneNode()));
        return node;
    }

    remove(): void {
        if (this.parentElement) {
            this.parentElement.children = this.parentElement.children.filter((child) => child !== this);
        }
    }

    getBoundingClientRect(): { width: number } {
        const widths = this.children.map((child) => child.getBoundingClientRect().width);
        const width =
            this.localName === "mtable"
                ? Math.max(...widths)
                : this.localName === "mspace"
                  ? 10
                  : this.width + widths.reduce((sum, item) => sum + item, 0);
        return { width };
    }
}

const template = readFileSync(new URL("../../examples/book.html", import.meta.url), "utf8");
const fitting = template.slice(template.indexOf("const mathNamespace ="), template.indexOf("// A running element"));
assert.ok(fitting.includes("function fitMath(root)"));

function fixture(nodes: MathNode[]) {
    const holder = new MathNode("div");
    const math = new MathNode("math");
    const row = new MathNode("mrow");
    row.append(...nodes);
    math.append(row);
    holder.append(math);
    const warnings: unknown[][] = [];
    const fit: (root: { querySelectorAll(): MathNode[] }) => void = runInNewContext(`${fitting}\nfitMath;`, {
        document: { createElementNS: (_namespace: string, name: string) => new MathNode(name) },
        getComputedStyle: () => ({ fontSize: "10px", paddingLeft: "0px", paddingRight: "0px" }),
        console: { warn: (...args: unknown[]) => warnings.push(args) },
    });
    const run = () => fit({ querySelectorAll: () => [math] });
    return { math, run, warnings };
}

test("automatically split margin equations are left aligned with hanging-indented rows", () => {
    const { math, run, warnings } = fixture([
        new MathNode("mi", "a", 60),
        new MathNode("mo", "+", 5),
        new MathNode("mi", "b", 60),
        new MathNode("mo", "+", 5),
        new MathNode("mi", "c", 60),
    ]);
    run();
    const table = math.firstElementChild!;
    assert.equal(table.localName, "mtable");
    assert.equal(table.children.length, 3);
    assert.equal(table.getAttribute("columnalign"), "left");
    assert.equal(math.style.display, "block");
    assert.equal(math.style.textAlign, "left");
    for (const [index, row] of table.children.entries()) {
        const cell = row.firstElementChild!;
        assert.equal(cell.style.cssText, "text-align:left;padding:0");
        const first = cell.firstElementChild!.firstElementChild!;
        if (index) {
            assert.equal(first.localName, "mspace");
            assert.equal(first.getAttribute("width"), "1em");
        } else {
            assert.equal(first.localName, "mi");
        }
    }
    assert.deepEqual(warnings, []);
    run();
    assert.equal(math.style.textAlign, "left");
    assert.equal(math.firstElementChild, table);
});

test("single-line equations retain their original alignment", () => {
    const { math, run } = fixture([new MathNode("mi", "x", 10)]);
    run();
    assert.equal(math.firstElementChild!.localName, "mrow");
    assert.equal(math.style.display, undefined);
    assert.equal(math.style.textAlign, undefined);
});

test("manual aligned equations retain their original rows and alignment", () => {
    const table = new MathNode("mtable", "", 200);
    const { math, run, warnings } = fixture([table]);
    run();
    assert.equal(math.firstElementChild!.firstElementChild, table);
    assert.equal(table.getAttribute("columnalign"), null);
    assert.equal(math.style.textAlign, undefined);
    assert.deepEqual(warnings, []);
});

test("unbreakable equations keep their alignment and report overflow", () => {
    const { math, run, warnings } = fixture([new MathNode("mi", "unbreakable", 200)]);
    run();
    assert.equal(math.firstElementChild!.localName, "mrow");
    assert.equal(math.style.textAlign, undefined);
    assert.equal(warnings.length, 1);
    assert.match(String(warnings[0]![0]), /cannot be split/);
});
