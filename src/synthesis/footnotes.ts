import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { report, walk } from "./shared.js";

/** Footnote checks of docs/synthesis.md. Reports only; the tree is not modified. */
export function checkFootnotes(ast: DocumentNode): Diagnostic[] {
    const duplicates: Diagnostic[] = [];
    const missing: Diagnostic[] = [];
    const unused: Diagnostic[] = [];
    const defined = new Set<string>();
    const definitions: { label: string; location?: SourceLocation }[] = [];
    const references: { label: string; location?: SourceLocation }[] = [];

    walk(ast, (node) => {
        const location = node.location as SourceLocation | undefined;
        if (node.type === "footnoteDefinition") {
            const label = node.label as string;
            if (defined.has(label)) {
                duplicates.push(
                    report(
                        "FOOTNOTE_DUPLICATE_DEFINITION",
                        `The footnote "${label}" is defined more than once`,
                        location,
                    ),
                );
            }
            defined.add(label);
            definitions.push(location ? { label, location } : { label });
        } else if (node.type === "footnoteReference") {
            const label = node.label as string;
            references.push(location ? { label, location } : { label });
        }
    });

    const referenced = new Set(references.map((reference) => reference.label));
    for (const { label, location } of references) {
        if (!defined.has(label)) {
            missing.push(report("FOOTNOTE_MISSING_DEFINITION", `The footnote "${label}" has no definition`, location));
        }
    }
    for (const { label, location } of definitions) {
        if (!referenced.has(label)) {
            unused.push(report("FOOTNOTE_UNUSED", `The footnote "${label}" is never referenced`, location));
        }
    }
    return [...duplicates, ...missing, ...unused];
}
