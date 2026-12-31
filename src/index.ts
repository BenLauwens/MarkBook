import type { DocumentNode } from "./ast/index.js";
import { diagnosticCatalog } from "./diagnostics/index.js";
import { parseInline } from "./inline/index.js";
import { parseDocument } from "./parser/index.js";
import { renderHtml, renderInlineHtml } from "./render/index.js";
import { collectSources } from "./source/index.js";
import { synthesize } from "./synthesis/index.js";
import { walk } from "./synthesis/shared.js";
import { applyTypography } from "./typography/index.js";
import type {
    CompileOptions,
    Diagnostic,
    ParseOptions,
    RenderOptions,
    RenderResult,
    CompileResult,
    ParseResult,
} from "./types.js";
import { NAME, validateDocument } from "./validate/index.js";

export { diagnosticCatalog };

function checkDocument(ast: unknown): void {
    if (typeof ast !== "object" || ast === null || (ast as { type?: unknown }).type !== "document") {
        throw new TypeError("ast must be a document node");
    }
}

function checkRenderOptions(options: unknown): void {
    if (options === undefined) return;
    if (typeof options !== "object" || options === null) throw new TypeError("options must be an object");
    for (const key of ["prettyPrint", "reportInfo", "print"] as const) {
        const value = (options as Record<string, unknown>)[key];
        if (value !== undefined && typeof value !== "boolean") throw new TypeError(`options.${key} must be a boolean`);
    }
    const prefix = (options as Record<string, unknown>).idPrefix;
    if (prefix !== undefined && typeof prefix !== "string") throw new TypeError("options.idPrefix must be a string");
}

function checkPrefix(mode: DocumentNode["mode"], options: RenderOptions | undefined): void {
    const prefix = options?.idPrefix;
    if (prefix === undefined) return;
    if (mode !== "fragment") throw new RangeError("options.idPrefix requires a fragment");
    if (!NAME.test(prefix)) throw new RangeError("options.idPrefix must be a valid name");
}

/** Orders by source position in the document, then offset, then phase; diagnostics without a location come last. */
function order(ast: DocumentNode, phases: Diagnostic[][], reportInfo: boolean): Diagnostic[] {
    const sources = new Map<string, number>();
    walk(ast, (node) => {
        const source = (node.location as { source?: string } | undefined)?.source;
        if (source !== undefined && !sources.has(source)) sources.set(source, sources.size);
    });
    const entries = phases.flatMap((list, phase) =>
        list
            .filter((diagnostic) => reportInfo || diagnostic.severity !== "info")
            .map((diagnostic) => ({ diagnostic, phase })),
    );
    const rank = (diagnostic: Diagnostic): [number, number] =>
        diagnostic.location
            ? [sources.get(diagnostic.location.source) ?? sources.size, diagnostic.location.start.offset]
            : [Infinity, 0];
    entries.sort((a, b) => {
        const [sa, oa] = rank(a.diagnostic);
        const [sb, ob] = rank(b.diagnostic);
        return sa === sb ? oa - ob || a.phase - b.phase : sa < sb ? -1 : 1;
    });
    return entries.map((entry) => entry.diagnostic);
}

function renderPhase(
    ast: DocumentNode,
    options: RenderOptions | undefined,
): { html: string; diagnostics: Diagnostic[] } {
    checkPrefix(ast.mode, options);
    const { document, diagnostics } = synthesize(ast, { print: options?.print === true });
    applyTypography(document);
    return { html: renderHtml(document, options?.prettyPrint === true, options?.idPrefix ?? ""), diagnostics };
}

export function parse(options: ParseOptions): ParseResult {
    const { document, diagnostics } = parseDocument(collectSources(options), {
        parseInline,
        fragment: options.fragment === true,
    });
    return { ast: document, diagnostics: order(document, [diagnostics], true) };
}

export function validate(ast: DocumentNode): Diagnostic[] {
    checkDocument(ast);
    return validateDocument(ast);
}

export function render(ast: DocumentNode, options?: RenderOptions): RenderResult {
    checkDocument(ast);
    checkRenderOptions(options);
    const { html, diagnostics } = renderPhase(ast, options);
    return { html, diagnostics: order(ast, [diagnostics], options?.reportInfo === true) };
}

export function compile(options: CompileOptions): CompileResult {
    const sources = collectSources(options);
    checkRenderOptions(options);
    const { document, diagnostics: parsed } = parseDocument(sources, {
        parseInline,
        fragment: options.fragment === true,
    });
    const { html, diagnostics: synthesized } = renderPhase(document, options);
    return {
        ast: document,
        html,
        diagnostics: order(document, [parsed, validateDocument(document), synthesized], options.reportInfo === true),
    };
}

export function compileInline(options: CompileOptions): RenderResult {
    const sources = collectSources(options);
    if (sources.length !== 1) throw new RangeError("Inline content requires exactly one source");
    checkRenderOptions(options);
    checkPrefix("fragment", options);
    const source = sources[0]!;
    const parsed: Diagnostic[] = [];
    const children = parseInline({ source, parts: [{ start: 0, end: source.content.length }] }, parsed);
    const ast: DocumentNode = {
        type: "document",
        mode: "fragment",
        children: [
            {
                type: "section",
                sectionType: "fragment",
                title: [],
                children: [{ type: "paragraph", children }],
            },
        ],
    };
    const diagnostics = order(ast, [parsed, validateDocument(ast)], options.reportInfo === true);
    applyTypography(ast);
    return { html: renderInlineHtml(children, options.idPrefix), diagnostics };
}
