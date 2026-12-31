import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { compareTerms, firstSynthesisTarget, report, walkVisible } from "./shared.js";
import type { AnyNode } from "./shared.js";

/** Index generation of docs/synthesis.md. Works in place; index terms must already have their IDs. */
export function generateIndex(ast: DocumentNode): Diagnostic[] {
    const section = firstSynthesisTarget(ast, "index");
    if (!section) return [];

    const locators = new Map<string, string[]>();
    walkVisible(ast, (node) => {
        if (node.type !== "indexTerm") return;
        const term = (node.term as string).normalize("NFC");
        const list = locators.get(term) ?? [];
        list.push(node.id as string);
        locators.set(term, list);
    });
    const entries = [...locators]
        .sort(([a], [b]) => compareTerms(a, b))
        .map(([term, list]) => ({ term, locators: list }));

    const diagnostics: Diagnostic[] = [];
    if (entries.length === 0) {
        diagnostics.push(
            report(
                "INDEX_EMPTY",
                "The index section has no index terms",
                section.location as SourceLocation | undefined,
            ),
        );
        return diagnostics;
    }
    const node: AnyNode = { type: "index", generated: true, entries: structuredClone(entries) };
    (section.children as AnyNode[]).push(node);
    return diagnostics;
}
