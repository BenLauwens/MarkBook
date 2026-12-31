import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { idOf, report, sectionsOfType } from "./shared.js";
import type { AnyNode } from "./shared.js";

const LISTED = new Set([
    "chapter",
    "appendix",
    "bibliography",
    "glossary",
    "preface",
    "foreword",
    "introduction",
    "index",
]);
const DEFAULT_DEPTH = 2;

interface Entry {
    target: string;
    level: number;
    title: AnyNode[];
}

function nested(children: AnyNode[], depth: number, entries: Entry[]): void {
    for (const child of children) {
        if (child.type !== "nestedSection") continue;
        if ((child.attributes as { classes?: string[] } | undefined)?.classes?.includes("hidden")) continue;
        const level = (child.level as number) + 1;
        if (level <= depth) entries.push({ target: idOf(child) as string, level, title: child.title as AnyNode[] });
        nested(child.children as AnyNode[], depth, entries);
    }
}

function listed(section: AnyNode, depth: number, entries: Entry[]): void {
    if ((section.attributes as { classes?: string[] } | undefined)?.classes?.includes("hidden")) return;
    if (!LISTED.has(section.sectionType as string)) return;
    entries.push({ target: idOf(section) as string, level: 1, title: section.title as AnyNode[] });
    nested(section.children as AnyNode[], depth, entries);
}

/** Table of contents generation of docs/synthesis.md. Works in place; IDs must already be assigned. */
export function generateToc(ast: DocumentNode): Diagnostic[] {
    const tocs = sectionsOfType(ast, "toc");
    if (tocs.length === 0) return [];

    const diagnostics: Diagnostic[] = [];
    for (const toc of tocs) {
        const level = toc.tocLevel;
        const depth =
            Number.isInteger(level) && (level as number) >= 1 && (level as number) <= 6
                ? (level as number)
                : DEFAULT_DEPTH;
        const entries: Entry[] = [];
        for (const top of ast.children as unknown as AnyNode[]) {
            if (top.type === "part") {
                const inner: Entry[] = [];
                for (const section of top.children as AnyNode[]) listed(section, depth, inner);
                if (inner.length > 0) {
                    entries.push({
                        target: idOf(top) as string,
                        level: 0,
                        title: [{ type: "text", value: top.title as string }],
                    });
                    entries.push(...inner);
                }
            } else {
                listed(top, depth, entries);
            }
        }
        if (entries.length === 0) {
            diagnostics.push(
                report("TOC_EMPTY", "The table of contents has no entries", toc.location as SourceLocation | undefined),
            );
            continue;
        }
        (toc.children as AnyNode[]).push({ type: "toc", generated: true, entries });
    }
    return diagnostics;
}
