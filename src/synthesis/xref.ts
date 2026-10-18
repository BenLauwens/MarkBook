import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { bibliographyKeys, idOf, report, walk } from "./shared.js";

/** Cross-reference resolution of docs/synthesis.md. Reports only; the tree is not modified. */
export function resolveCrossReferences(ast: DocumentNode): Diagnostic[] {
    const owners = new Map<string, number>();
    walk(ast, (node) => {
        const id = node.type === "indexTerm" ? ((node.id as string | undefined) ?? idOf(node)) : idOf(node);
        if (id !== undefined) owners.set(id, (owners.get(id) ?? 0) + 1);
    });

    for (const { key } of bibliographyKeys(ast)) owners.set(key, (owners.get(key) ?? 0) + 1);

    const diagnostics: Diagnostic[] = [];
    walk(ast, (node) => {
        if (node.type !== "crossReference") return;
        const target = node.target as string;
        const count = owners.get(target) ?? 0;
        const location = node.location as SourceLocation | undefined;
        if (count === 0) {
            diagnostics.push(
                report("XREF_NOT_FOUND", `The cross reference target "${target}" does not exist`, location),
            );
        } else if (count > 1) {
            diagnostics.push(
                report("XREF_DUPLICATE_TARGET", `The cross reference target "${target}" is ambiguous`, location),
            );
        }
    });
    return diagnostics;
}
