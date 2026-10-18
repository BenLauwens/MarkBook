// Optional helpers for Temml and Paged.js. Structural types keep this file free of DOM typings.

export const BODY_MARKER = "<!-- markbook:body -->";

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
