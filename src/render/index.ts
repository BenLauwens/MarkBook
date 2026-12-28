import type { DocumentNode, Inline } from "../ast/index.js";
import { walk, type AnyNode } from "../synthesis/shared.js";
import { RESERVED_KINDS } from "../validate/index.js";

/** HTMLBook serialization of docs/language.md "HTML structure". */

type Pair = [string, string];

export function escapeText(value: string): string {
    return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function escapeAttribute(value: string): string {
    return escapeText(value).replace(/"/g, "&quot;");
}

/** Set by renderHtml for the duration of one synchronous call (fragments only). */
let idPrefix = "";
const footnoteTargets = new Map<string, string>();

const target = (id: string): string => escapeAttribute(idPrefix + id);

function nodes(value: unknown): AnyNode[] {
    return Array.isArray(value) ? (value as AnyNode[]) : [];
}

function str(value: unknown): string {
    return typeof value === "string" ? value : "";
}

function attributesOf(node: AnyNode, own: Pair[] = [], baseClasses: string[] = [], idOverride?: string): string {
    const pairs: Pair[] = [...own];
    const attributes = node.attributes as
        { id?: string; classes?: string[]; named?: Record<string, string> } | undefined;
    const id = idOverride ?? attributes?.id;
    if (id !== undefined) pairs.push(["id", idPrefix + id]);
    const classes = [...baseClasses, ...(attributes?.classes ?? [])];
    if (classes.length > 0) pairs.push(["class", classes.join(" ")]);
    for (const [name, value] of Object.entries(attributes?.named ?? {})) {
        if (name === "data-type" && (node.type === "admonition" || node.type === "environment")) continue;
        if (name === "data-level" && node.type === "nestedSection" && node.sectionType === "slide") continue;
        pairs.push([name, value]);
    }
    return pairs.map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join("");
}

const link = (href: string): string =>
    escapeAttribute(idPrefix !== "" && href.startsWith("#") ? `#${idPrefix}${href.slice(1)}` : href);

function inline(items: unknown): string {
    return nodes(items).map(inlineNode).join("");
}

function inlineNode(node: AnyNode): string {
    switch (node.type) {
        case "text":
            return escapeText(str(node.value));
        case "emphasis":
            return `<em>${inline(node.children)}</em>`;
        case "strong":
            return `<strong>${inline(node.children)}</strong>`;
        case "inlineCode":
            return `<code>${escapeText(str(node.value))}</code>`;
        case "inlineMath":
            return `<span class="math-tex" data-type="tex">\\(${escapeText(str(node.tex))}\\)</span>`;
        case "link":
            return `<a href="${link(str(node.href))}">${inline(node.children)}</a>`;
        case "image": {
            return `<img src="${escapeAttribute(str(node.src))}" alt="${escapeAttribute(str(node.alt))}" />`;
        }
        case "crossReference":
            return `<a href="#${target(str(node.target))}" data-type="xref"></a>`;
        case "citation": {
            const key = str(node.key);
            return `<a href="#${target(key)}" data-type="biblioref">${escapeText(key)}</a>`;
        }
        case "footnoteReference":
            return `<a href="#${target(footnoteTargets.get(str(node.label)) ?? str(node.label))}" data-type="footnote"></a>`;
        case "indexTerm": {
            const id = node.id === undefined ? "" : ` id="${target(str(node.id))}"`;
            return `<span data-type="index-term"${id}>${escapeText(str(node.term))}</span>`;
        }
        case "inlineHtml":
            return str(node.html);
        default:
            return "";
    }
}

class Writer {
    readonly lines: string[] = [];

    constructor(private readonly pretty: boolean) {}

    line(depth: number, text: string): void {
        this.lines.push((this.pretty ? "  ".repeat(depth) : "") + text);
    }

    element(depth: number, open: string, name: string, content: string): void {
        this.line(depth, `${open}${content}</${name}>`);
    }

    blocks(items: unknown, depth: number): void {
        for (const item of nodes(items)) this.block(item, depth);
    }

    container(depth: number, open: string, name: string, children: () => void): void {
        this.line(depth, open);
        children();
        this.line(depth, `</${name}>`);
    }

    block(node: AnyNode, depth: number): void {
        switch (node.type) {
            case "section":
            case "nestedSection": {
                const type =
                    node.type === "section"
                        ? str(node.sectionType)
                        : typeof node.sectionType === "string"
                          ? node.sectionType
                          : `sect${node.level}`;
                const own: Pair[] = [["data-type", type]];
                if (node.type === "nestedSection" && type === "slide") {
                    own.push(["data-level", String(Number(node.level) + 1)]);
                }
                this.container(depth, `<section${attributesOf(node, own)}>`, "section", () => {
                    this.element(depth + 1, "<h1>", "h1", inline(node.title));
                    this.blocks(node.children, depth + 1);
                });
                break;
            }
            case "part":
                this.container(depth, `<div${attributesOf(node, [["data-type", "part"]])}>`, "div", () => {
                    this.element(depth + 1, "<h1>", "h1", escapeText(str(node.title)));
                    this.blocks(node.children, depth + 1);
                });
                break;
            case "paragraph":
                this.element(depth, `<p${attributesOf(node)}>`, "p", inline(node.children));
                break;
            case "figure":
                this.container(depth, `<figure${attributesOf(node)}>`, "figure", () => {
                    if (typeof node.mermaid === "string") {
                        this.element(depth + 1, '<pre data-type="mermaid">', "pre", escapeText(node.mermaid));
                    } else {
                        this.line(
                            depth + 1,
                            `<img src="${escapeAttribute(str(node.src))}" alt="${escapeAttribute(str(node.alt))}" />`,
                        );
                    }
                    if (node.caption !== undefined) {
                        this.element(depth + 1, "<figcaption>", "figcaption", inline(node.caption));
                    }
                });
                break;
            case "table":
                this.table(node, depth);
                break;
            case "programListing": {
                const own: Pair[] = [["data-type", "program-listing"]];
                if (node.language !== undefined) own.push(["data-code-language", str(node.language)]);
                this.element(depth, `<pre${attributesOf(node, own)}>`, "pre", escapeText(str(node.text)));
                break;
            }
            case "equation":
                this.line(depth, `<div${attributesOf(node, [["data-type", "equation"]], ["math-tex"])}>`);
                this.line(depth + 1, "\\[");
                this.line(depth + 1, escapeText(str(node.tex)));
                this.line(depth + 1, "\\]");
                this.line(depth, "</div>");
                break;
            case "admonition":
            case "environment": {
                // An admonition is side material (aside); an environment is part of the text flow (div).
                const name = node.type === "admonition" ? "aside" : "div";
                const own: Pair[] = RESERVED_KINDS.has(str(node.kind)) ? [] : [["data-type", str(node.kind)]];
                this.container(depth, `<${name}${attributesOf(node, own)}>`, name, () => {
                    if (node.title !== undefined) this.element(depth + 1, "<h5>", "h5", inline(node.title));
                    this.blocks(node.children, depth + 1);
                });
                break;
            }
            case "blockquote": {
                const own: Pair[] = node.attribution === undefined ? [] : [["data-type", "epigraph"]];
                this.container(depth, `<blockquote${attributesOf(node, own)}>`, "blockquote", () => {
                    this.blocks(node.children, depth + 1);
                    if (node.attribution !== undefined) {
                        this.element(depth + 1, '<p data-type="attribution">', "p", inline(node.attribution));
                    }
                });
                break;
            }
            case "list":
                this.list(node, depth);
                break;
            case "definitionList":
                this.container(depth, `<dl${attributesOf(node)}>`, "dl", () => {
                    for (const entry of nodes(node.entries)) {
                        for (const term of nodes(entry.terms)) this.element(depth + 1, "<dt>", "dt", inline(term));
                        this.element(depth + 1, "<dd>", "dd", inline(entry.definition));
                    }
                });
                break;
            case "footnoteDefinition": {
                const explicit = (node.attributes as { id?: string } | undefined)?.id;
                const open = attributesOf(node, [["data-type", "footnote"]], [], explicit ?? str(node.label));
                this.container(depth, `<div${open}>`, "div", () => this.blocks(node.children, depth + 1));
                break;
            }
            case "rawHtml":
                this.line(depth, str(node.html));
                break;
            case "bibliography":
                this.container(depth, '<dl data-type="bibliography">', "dl", () => {
                    for (const entry of nodes(node.entries)) {
                        const key = str(entry.key);
                        this.element(
                            depth + 1,
                            `<dt data-type="biblioentry" id="${escapeAttribute(key)}">`,
                            "dt",
                            escapeText(key),
                        );
                        this.element(depth + 1, '<dd data-type="bibliodescription">', "dd", inline(entry.description));
                    }
                });
                break;
            case "glossary":
                this.container(depth, '<dl data-type="glossary">', "dl", () => {
                    for (const entry of nodes(node.entries)) {
                        this.element(depth + 1, '<dt data-type="glossterm">', "dt", inline(entry.term));
                        this.element(depth + 1, '<dd data-type="glossdef">', "dd", inline(entry.definition));
                    }
                });
                break;
            case "index":
                this.container(depth, "<ol>", "ol", () => {
                    for (const entry of nodes(node.entries)) {
                        const locators = (entry.locators as string[])
                            .map((id) => `<a href="#${escapeAttribute(id)}" data-type="index-locator"></a>`)
                            .join("");
                        this.element(
                            depth + 1,
                            '<li data-type="index-term">',
                            "li",
                            `${escapeText(str(entry.term))}${locators}`,
                        );
                    }
                });
                break;
            case "toc":
                this.container(depth, '<nav data-type="toc">', "nav", () => this.toc(nodes(node.entries), depth + 1));
                break;
            default:
                break;
        }
    }

    private table(node: AnyNode, depth: number): void {
        const align = (node.align as (string | null)[]) ?? [];
        const cell = (name: string, content: unknown, column: number, d: number): void => {
            const value = align[column];
            this.element(d, `<${name}${value ? ` class="${value}"` : ""}>`, name, inline(content));
        };
        this.container(depth, `<figure${attributesOf(node, [["data-type", "table"]])}>`, "figure", () => {
            if (node.caption !== undefined) {
                this.element(depth + 1, "<figcaption>", "figcaption", inline(node.caption));
            }
            this.container(depth + 1, "<table>", "table", () => {
                this.container(depth + 2, "<thead>", "thead", () => {
                    this.container(depth + 3, "<tr>", "tr", () => {
                        (node.header as unknown[]).forEach((content, column) => cell("th", content, column, depth + 4));
                    });
                });
                this.container(depth + 2, "<tbody>", "tbody", () => {
                    for (const row of node.rows as unknown[][]) {
                        this.container(depth + 3, "<tr>", "tr", () => {
                            row.forEach((content, column) => cell("td", content, column, depth + 4));
                        });
                    }
                });
            });
        });
    }

    private list(node: AnyNode, depth: number): void {
        const name = node.ordered ? "ol" : "ul";
        const own: Pair[] = [];
        if (node.ordered && typeof node.start === "number" && node.start !== 1) own.push(["start", String(node.start)]);
        const tight = node.tight === true;
        this.container(depth, `<${name}${attributesOf(node, own)}>`, name, () => {
            for (const item of nodes(node.children)) {
                const children = nodes(item.children);
                const first = children[0];
                if (tight && first?.type === "paragraph") {
                    const rest = children.slice(1);
                    const content = inline(first.children);
                    if (rest.length === 0) {
                        this.element(depth + 1, `<li${attributesOf(item)}>`, "li", content);
                    } else {
                        this.line(depth + 1, `<li${attributesOf(item)}>${content}`);
                        this.blocks(rest, depth + 2);
                        this.line(depth + 1, "</li>");
                    }
                } else {
                    this.container(depth + 1, `<li${attributesOf(item)}>`, "li", () =>
                        this.blocks(children, depth + 2),
                    );
                }
            }
        });
    }

    private toc(entries: AnyNode[], depth: number): void {
        interface Item {
            entry: AnyNode;
            level: number;
            children: Item[];
        }
        const root: Item[] = [];
        const stack: Item[] = [];
        for (const entry of entries) {
            const item: Item = { entry, level: entry.level as number, children: [] };
            while (stack.length > 0 && (stack[stack.length - 1] as Item).level >= item.level) stack.pop();
            const parent = stack[stack.length - 1];
            (parent ? parent.children : root).push(item);
            stack.push(item);
        }
        const emit = (items: Item[], d: number): void => {
            this.container(d, "<ol>", "ol", () => {
                for (const item of items) {
                    const link = `<a href="#${escapeAttribute(str(item.entry.target))}">${inline(item.entry.title)}</a>`;
                    if (item.children.length === 0) {
                        this.element(d + 1, "<li>", "li", link);
                    } else {
                        this.line(d + 1, `<li>${link}`);
                        emit(item.children, d + 2);
                        this.line(d + 1, "</li>");
                    }
                }
            });
        };
        emit(root, depth);
    }
}

/** Serializes inline content; typography must already be applied. */
export function renderInlineHtml(items: Inline, prefix = ""): string {
    idPrefix = prefix;
    try {
        return inline(items);
    } finally {
        idPrefix = "";
    }
}

/** Serializes a synthesized document; typography must already be applied. */
export function renderHtml(ast: DocumentNode, prettyPrint = false, prefix = ""): string {
    const writer = new Writer(prettyPrint);
    idPrefix = prefix;
    try {
        walk(ast, (node) => {
            if (node.type !== "footnoteDefinition") return;
            const label = str(node.label);
            const explicit = (node.attributes as { id?: string } | undefined)?.id;
            if (!footnoteTargets.has(label)) footnoteTargets.set(label, explicit ?? label);
        });
        if (ast.mode === "fragment") {
            for (const child of ast.children) {
                if (child.type === "section" && child.sectionType === "fragment") writer.blocks(child.children, 0);
                else writer.block(child as unknown as AnyNode, 0);
            }
        } else {
            writer.container(0, `<body data-type="${ast.mode}">`, "body", () => writer.blocks(ast.children, 1));
        }
    } finally {
        idPrefix = "";
        footnoteTargets.clear();
    }
    return writer.lines.length === 0 ? "" : writer.lines.join("\n") + "\n";
}
