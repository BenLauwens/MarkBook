import type { DocumentNode, Inline, SectionNode } from "../ast/index.js";
import { diagnosticCatalog } from "../diagnostics/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";

/** Structural validation of docs/language.md ("Validation"). Pure: the AST is never modified. */

export const NAME = /^[\p{L}\p{N}_][\p{L}\p{N}_:.-]*$/u;
const MAX_LIST_DEPTH = 3;

export const RESERVED_KINDS: ReadonlySet<string> = new Set(
    (
        "article book fragment part chapter instructions meta-data slides slide appendix bibliography glossary preface foreword introduction index toc " +
        "halftitlepage titlepage copyright-page dedication acknowledgments afterword conclusion colophon " +
        "sect1 sect2 sect3 sect4 sect5 equation footnote table program-listing tex xref biblioref " +
        "index-term index-locator epigraph attribution biblioentry bibliodescription glossterm glossdef"
    ).split(" "),
);

const BLOCK_TAGS = new Set(
    (
        "address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form " +
        "h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section table tbody td tfoot th thead tr ul"
    ).split(" "),
);

const CONTAINER_ALLOWED = new Set(["paragraph", "list", "programListing", "equation", "blockquote", "rawHtml"]);

const CHILD_CODES: Record<string, string> = {
    admonition: "ADMONITION_INVALID_CHILD",
    environment: "ENVIRONMENT_INVALID_CHILD",
    listItem: "LIST_INVALID_CHILD",
    footnoteDefinition: "FOOTNOTE_INVALID_CHILD",
    blockquote: "BLOCKQUOTE_INVALID_CHILD",
};

type Node = { type: string };

interface Context {
    diagnostics: Diagnostic[];
    ids: Set<string>;
}

function report(context: Context, code: string, message: string, location: SourceLocation | undefined): void {
    const diagnostic: Diagnostic = { severity: diagnosticCatalog[code] ?? "error", code, message };
    if (location) diagnostic.location = location;
    context.diagnostics.push(diagnostic);
}

export function validateDocument(ast: DocumentNode): Diagnostic[] {
    if (typeof ast !== "object" || ast === null || ast.type !== "document") {
        throw new TypeError("ast must be a document node");
    }
    const context: Context = { diagnostics: [], ids: new Set() };
    for (const child of ast.children) visit(context, child as Node, undefined, 0);
    findInlineImages(context, ast.children);
    return context.diagnostics;
}

/** Block figures have their own node type, so every `image` node left in the tree is inline. */
function findInlineImages(context: Context, value: unknown): void {
    if (Array.isArray(value)) {
        for (const item of value) findInlineImages(context, item);
    } else if (typeof value === "object" && value !== null) {
        const node = value as { type?: unknown; location?: SourceLocation };
        if (node.type === "image") {
            report(context, "INLINE_IMAGE_NOT_ALLOWED", "An image shall be alone in its paragraph", node.location);
            return;
        }
        for (const [key, child] of Object.entries(value)) {
            if (key !== "location" && key !== "attributes") findInlineImages(context, child);
        }
    }
}

function checkId(context: Context, node: Node): void {
    const id = (node as { attributes?: { id?: string } }).attributes?.id;
    if (id === undefined) return;
    const location = (node as { location?: SourceLocation }).location;
    if (!NAME.test(id)) {
        report(context, "ID_INVALID", `"${id}" is not a valid identifier`, location);
    } else if (context.ids.has(id)) {
        report(context, "ID_DUPLICATE", `The identifier "${id}" is already used`, location);
    } else {
        context.ids.add(id);
    }
}

function checkContext(context: Context, node: Node, parent: string | undefined): void {
    if (parent === undefined) return;
    const location = (node as { location?: SourceLocation }).location;
    if (parent === "blockquote") {
        if (node.type !== "paragraph") {
            report(
                context,
                "BLOCKQUOTE_INVALID_CHILD",
                `A block quote contains paragraphs only, not ${node.type}`,
                location,
            );
        }
        return;
    }
    const code = CHILD_CODES[parent];
    if (!code || CONTAINER_ALLOWED.has(node.type)) return;
    if (node.type === "admonition") {
        report(context, "ADMONITION_INVALID_PARENT", `An admonition cannot be inside a ${parent}`, location);
    } else if (node.type === "environment") {
        report(context, "ENVIRONMENT_INVALID_PARENT", `An environment cannot be inside a ${parent}`, location);
    } else {
        report(context, code, `${node.type} is not allowed in a ${parent}`, location);
    }
}

function checkInline(context: Context, inline: Inline, code: string, where: string): void {
    for (const node of inline) {
        if (node.type === "inlineHtml") {
            const tag = /^<\/?([A-Za-z][A-Za-z0-9-]*)/.exec(node.html)?.[1]?.toLowerCase();
            if (tag !== undefined && BLOCK_TAGS.has(tag)) {
                report(context, code, `The block-level tag <${tag}> is not allowed in ${where}`, node.location);
            }
        } else if ("children" in node) {
            checkInline(context, node.children, code, where);
        }
    }
}

function visit(context: Context, node: Node, parent: string | undefined, listDepth: number): void {
    checkId(context, node);
    checkContext(context, node, parent);

    switch (node.type) {
        case "admonition":
        case "environment": {
            const block = node as Node & { kind: string; location?: SourceLocation };
            if (RESERVED_KINDS.has(block.kind)) {
                report(
                    context,
                    node.type === "admonition" ? "ADMONITION_RESERVED_KIND" : "ENVIRONMENT_RESERVED_KIND",
                    `The ${node.type} kind "${block.kind}" is reserved for HTMLBook structure; choose a different kind`,
                    block.location,
                );
            }
            break;
        }
        case "section": {
            const section = node as SectionNode;
            const level = section.tocLevel;
            const leftover = section.attributes?.named?.["toc-level"];
            if (
                leftover !== undefined ||
                (level !== undefined && (!Number.isInteger(level) || level < 1 || level > 6))
            ) {
                report(context, "TOC_INVALID_LEVEL", "toc-level shall be an integer from 1 to 6", section.location);
            }
            break;
        }
        case "table": {
            const table = node as unknown as { header: Inline[]; rows: Inline[][] };
            for (const cell of [...table.header, ...table.rows.flat()]) {
                checkInline(context, cell, "TABLE_INVALID_CELL_CONTENT", "a table cell");
            }
            break;
        }
        case "definitionList": {
            const list = node as unknown as { entries: { terms: Inline[]; definition: Inline }[] };
            for (const entry of list.entries) {
                for (const term of entry.terms)
                    checkInline(context, term, "DEFINITION_INVALID_CHILD", "a definition list");
                checkInline(context, entry.definition, "DEFINITION_INVALID_CHILD", "a definition list");
            }
            break;
        }
        case "list": {
            const depth = listDepth + 1;
            if (depth === MAX_LIST_DEPTH + 1) {
                report(
                    context,
                    "LIST_MAX_DEPTH_EXCEEDED",
                    `Lists nest at most ${MAX_LIST_DEPTH} levels deep`,
                    (node as { location?: SourceLocation }).location,
                );
            }
            for (const item of (node as unknown as { children: Node[] }).children) visit(context, item, "list", depth);
            return;
        }
    }

    const children = (node as { children?: Node[] }).children;
    if (Array.isArray(children)) {
        for (const child of children) visit(context, child, node.type, listDepth);
    }
}
