// Optional helpers for Temml and Paged.js. Structural types keep this file free of DOM typings.

export const BODY_MARKER = "<!-- markbook:body -->";

export interface ReferenceElement {
    textContent: string | null;
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
    matches(selector: string): boolean;
    querySelector(selector: string): ReferenceElement | null;
}

export interface ReferenceRoot {
    querySelectorAll(selector: string): Iterable<ReferenceElement>;
}

/** Assigns visible reference text without treating an authored ID as a CSS selector. */
export function labelCrossReferences(root: ReferenceRoot): { errors: string[] } {
    const errors: string[] = [];
    const targets = new Map<string, ReferenceElement>();
    const ambiguous = new Set<string>();
    for (const element of root.querySelectorAll("[id]")) {
        const id = element.getAttribute("id");
        if (id === null) continue;
        if (targets.has(id)) ambiguous.add(id);
        targets.set(id, element);
    }
    for (const reference of root.querySelectorAll('a[data-type="xref"]')) {
        const href = reference.getAttribute("href");
        const id = href?.startsWith("#") ? href.slice(1) : undefined;
        const target = id === undefined || ambiguous.has(id) ? undefined : targets.get(id);
        let label = id || href || "?";
        if (!target) {
            errors.push(`Cross-reference ${href ?? "(without href)"} has no unique target.`);
        } else {
            const heading = target.querySelector(":scope > h1");
            const title = target.querySelector(":scope > h5, :scope > .admonition-heading > h5");
            const kind = target.getAttribute("data-type");
            const number = target.getAttribute("data-number");
            const explicit = target.getAttribute("data-label")?.trim();
            if (explicit) label = explicit;
            else if (heading?.textContent?.trim()) label = heading.textContent.trim();
            else if (kind && target.matches("div, aside") && kind !== "footnote" && kind !== "equation") {
                const type = kind.charAt(0).toUpperCase() + kind.slice(1);
                label = `${type}${number ? ` ${number}` : ""}${title?.textContent?.trim() ? `: ${title.textContent.trim()}` : ""}`;
            } else if (title?.textContent?.trim()) label = title.textContent.trim();
        }
        reference.setAttribute("data-title", label);
    }
    return { errors };
}

export interface FootnoteElement {
    getAttribute(name: string): string | null;
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
    closest(selector: string): FootnoteElement | null;
}

export interface FootnoteRoot {
    querySelectorAll(selector: string): Iterable<FootnoteElement>;
}

export interface NumberedFootnote {
    reference: FootnoteElement;
    definition: FootnoteElement;
    number: number;
    first: boolean;
}

export interface FootnoteNumbers {
    references: NumberedFootnote[];
    errors: string[];
}

/** Numbers by first reference, restarting per top-level section; repeated references retain their identity. */
export function numberFootnotes(root: FootnoteRoot): FootnoteNumbers {
    const result: FootnoteNumbers = { references: [], errors: [] };
    const definitions = new Map<string, FootnoteElement>();
    const ambiguous = new Set<string>();
    for (const definition of root.querySelectorAll('div[data-type="footnote"][id]')) {
        definition.removeAttribute("data-number");
        const id = definition.getAttribute("id");
        if (id === null) continue;
        if (definitions.has(id)) ambiguous.add(id);
        definitions.set(id, definition);
    }
    const numbers = new Map<FootnoteElement, number>();
    const counts = new Map<FootnoteElement | null, number>();
    for (const reference of root.querySelectorAll('a[data-type="footnote"]')) {
        reference.removeAttribute("data-number");
        const href = reference.getAttribute("href");
        const id = href?.startsWith("#") ? href.slice(1) : undefined;
        const definition = id === undefined ? undefined : definitions.get(id);
        if (id === undefined || definition === undefined || ambiguous.has(id)) {
            result.errors.push(`Footnote reference ${href ?? "(without href)"} has no unique definition.`);
            continue;
        }
        let number = numbers.get(definition);
        const first = number === undefined;
        if (number === undefined) {
            const section = reference.closest("section:not([data-type^='sect'])");
            number = (counts.get(section) ?? 0) + 1;
            counts.set(section, number);
            numbers.set(definition, number);
        }
        reference.setAttribute("data-number", String(number));
        definition.setAttribute("data-number", String(number));
        result.references.push({ reference, definition, number, first });
    }
    return result;
}

export interface MathElement {
    textContent: string | null;
    hasAttribute(name: string): boolean;
    setAttribute(name: string, value: string): void;
}

export interface MathRoot {
    querySelectorAll(selector: string): Iterable<MathElement>;
}

export interface MathRenderer {
    render(tex: string, element: MathElement, options: { displayMode: boolean; throwOnError: boolean }): void;
}

export interface Paginator {
    preview(): Promise<{ total?: number } | undefined | void>;
}

export interface FontsReady {
    ready: Promise<unknown>;
}

export interface MathError {
    element: MathElement;
    message: string;
    source: string;
}

export interface MathResult {
    rendered: number;
    errors: MathError[];
}

export type PaginationResult = { ok: true; pages?: number } | { ok: false; error: string };

export interface RenderBookOptions {
    root: MathRoot;
    temml: MathRenderer;
    paginator: Paginator;
    fonts?: FontsReady;
    selector?: string;
}

export interface RenderBookResult {
    math: MathResult;
    pagination: PaginationResult;
}

const message = (error: unknown): string => (error instanceof Error ? error.message : String(error));

export function renderMath(root: MathRoot, temml: MathRenderer, options: { selector?: string } = {}): MathResult {
    const result: MathResult = { rendered: 0, errors: [] };
    for (const element of root.querySelectorAll(options.selector ?? ".math-tex")) {
        if (element.hasAttribute("data-math-rendered")) continue;
        const source = element.textContent ?? "";
        const text = source.trim();
        const display = text.startsWith("\\[") && text.endsWith("\\]");
        const inline = text.startsWith("\\(") && text.endsWith("\\)");
        if (!display && !inline) {
            result.errors.push({ element, message: "Missing math delimiters", source });
            continue;
        }
        try {
            temml.render(text.slice(2, -2).trim(), element, { displayMode: display, throwOnError: true });
            element.setAttribute("data-math-rendered", "true");
            result.rendered++;
        } catch (error) {
            element.textContent = source;
            result.errors.push({ element, message: message(error), source });
        }
    }
    return result;
}

export async function paginate(paginator: Paginator, options: { fonts?: FontsReady } = {}): Promise<PaginationResult> {
    try {
        await options.fonts?.ready;
    } catch {
        // Missing fonts must not prevent pagination.
    }
    try {
        const outcome = await paginator.preview();
        const total = outcome?.total;
        return total === undefined ? { ok: true } : { ok: true, pages: total };
    } catch (error) {
        return { ok: false, error: message(error) };
    }
}

export async function renderBook(options: RenderBookOptions): Promise<RenderBookResult> {
    const math = renderMath(options.root, options.temml, {
        ...(options.selector === undefined ? {} : { selector: options.selector }),
    });
    const pagination = await paginate(options.paginator, {
        ...(options.fonts === undefined ? {} : { fonts: options.fonts }),
    });
    return { math, pagination };
}

export function fillTemplate(template: string, body: string): string {
    if (typeof body !== "string") throw new TypeError("body must be a string");
    const parts = template.split(BODY_MARKER);
    if (parts.length !== 2) throw new RangeError(`The template must contain ${BODY_MARKER} exactly once`);
    return `${parts[0]}${body}${parts[1]}`;
}
