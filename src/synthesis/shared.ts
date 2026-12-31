import { diagnosticCatalog } from "../diagnostics/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";

export type AnyNode = { type: string; [key: string]: unknown };

/** Visits every node (object with a `type`) below `root`, in document order and pre-order. */
export function walk(root: unknown, visit: (node: AnyNode) => void): void {
    if (Array.isArray(root)) {
        for (const item of root) walk(item, visit);
    } else if (typeof root === "object" && root !== null) {
        const node = root as AnyNode;
        if (typeof node.type === "string") visit(node);
        for (const [key, value] of Object.entries(node)) {
            if (key !== "location" && key !== "attributes") walk(value, visit);
        }
    }
}

/** Visits nodes outside sections marked as hidden from print. */
export function walkVisible(root: unknown, visit: (node: AnyNode) => void): void {
    if (Array.isArray(root)) {
        for (const item of root) walkVisible(item, visit);
    } else if (typeof root === "object" && root !== null) {
        const node = root as AnyNode;
        if (
            (node.type === "section" || node.type === "nestedSection") &&
            (node.attributes as { classes?: string[] } | undefined)?.classes?.includes("hidden")
        )
            return;
        if (typeof node.type === "string") visit(node);
        for (const [key, value] of Object.entries(node)) {
            if (key !== "location" && key !== "attributes") walkVisible(value, visit);
        }
    }
}

export function idOf(node: AnyNode): string | undefined {
    return (node.attributes as { id?: string } | undefined)?.id;
}

export function report(code: string, message: string, location?: SourceLocation): Diagnostic {
    const diagnostic: Diagnostic = { severity: diagnosticCatalog[code] ?? "error", code, message };
    if (location) diagnostic.location = location;
    return diagnostic;
}

export function plainText(inline: readonly { type: string }[]): string {
    let text = "";
    for (const node of inline as AnyNode[]) {
        switch (node.type) {
            case "text":
            case "inlineCode":
                text += node.value as string;
                break;
            case "emphasis":
            case "strong":
            case "link":
                text += plainText(node.children as AnyNode[]);
                break;
            case "image":
                text += node.alt as string;
                break;
            case "indexTerm":
                text += node.term as string;
                break;
        }
    }
    return text;
}

export function sectionsOfType(ast: unknown, sectionType: string): AnyNode[] {
    const found: AnyNode[] = [];
    walk(ast, (node) => {
        if ((node.type === "section" || node.type === "nestedSection") && node.sectionType === sectionType) {
            found.push(node);
        }
    });
    return found;
}

/** Prefers a level-2 target when present, then falls back to the first top-level target. */
export function firstSynthesisTarget(ast: unknown, sectionType: string): AnyNode | undefined {
    const sections: AnyNode[] = [];
    walkVisible(ast, (node) => {
        if ((node.type === "section" || node.type === "nestedSection") && node.sectionType === sectionType)
            sections.push(node);
    });
    return (
        sections.find((section) => section.type === "nestedSection" && section.level === 1) ??
        sections.find((section) => section.type === "section")
    );
}

const KEY = /^[\p{L}\p{N}_][\p{L}\p{N}_:.-]*$/u;

/** The key of a bibliography term (`@key` as a single text node), or undefined when the term is invalid. */
export function bibliographyKey(term: readonly AnyNode[]): string | undefined {
    const [only] = term;
    if (term.length !== 1 || only?.type !== "text") return undefined;
    const value = only.value as string;
    if (!value.startsWith("@") || !KEY.test(value.slice(1))) return undefined;
    return value.slice(1);
}

export function locationOf(term: readonly AnyNode[], fallback?: SourceLocation): SourceLocation | undefined {
    return (term[0]?.location as SourceLocation | undefined) ?? fallback;
}

/** Unique valid bibliography keys in first-definition order. */
export function bibliographyKeys(ast: unknown): { key: string }[] {
    const keys: { key: string }[] = [];
    const seen = new Set<string>();
    for (const section of sectionsOfType(ast, "bibliography")) {
        for (const child of section.children as AnyNode[]) {
            if (child.type !== "definitionList") continue;
            for (const entry of child.entries as { terms: AnyNode[][] }[]) {
                for (const term of entry.terms) {
                    const key = bibliographyKey(term);
                    if (key !== undefined && !seen.has(key)) {
                        seen.add(key);
                        keys.push({ key });
                    }
                }
            }
        }
    }
    return keys;
}

function codePoints(text: string): number[] {
    return Array.from(text, (char) => char.codePointAt(0) ?? 0);
}

function compareCodePoints(a: string, b: string): number {
    const x = codePoints(a);
    const y = codePoints(b);
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
        const difference = (x[i] ?? 0) - (y[i] ?? 0);
        if (difference !== 0) return difference;
    }
    return x.length - y.length;
}

/** Locale-independent order of docs/synthesis.md: NFC, lowercase, code points; ties by the original text. */
export function compareTerms(a: string, b: string): number {
    const x = a.normalize("NFC");
    const y = b.normalize("NFC");
    return compareCodePoints(x.toLowerCase(), y.toLowerCase()) || compareCodePoints(x, y);
}
