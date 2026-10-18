import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { bibliographyKey, locationOf, plainText, report, sectionsOfType, walk } from "./shared.js";
import type { AnyNode } from "./shared.js";

type Entry = { terms: AnyNode[][]; definition: AnyNode[] };

/** Bibliography resolution of docs/synthesis.md. Works in place. */
export function resolveBibliography(ast: DocumentNode): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const keys = new Set<string>();

    for (const section of sectionsOfType(ast, "bibliography")) {
        let valid = 0;
        const children: AnyNode[] = [];
        for (const child of section.children as AnyNode[]) {
            if (child.type !== "definitionList") {
                children.push(child);
                continue;
            }
            const listLocation = child.location as SourceLocation | undefined;
            const entries: { key: string; description: AnyNode[] }[] = [];
            const leftover: Entry[] = [];
            for (const entry of child.entries as Entry[]) {
                const invalid: AnyNode[][] = [];
                for (const term of entry.terms) {
                    const key = bibliographyKey(term);
                    if (key === undefined) {
                        invalid.push(term);
                        diagnostics.push(
                            report(
                                "BIBLIO_INVALID_KEY",
                                `"${plainText(term)}" is not a valid bibliography key (expected @key)`,
                                locationOf(term, listLocation),
                            ),
                        );
                        continue;
                    }
                    valid++;
                    if (keys.has(key)) {
                        diagnostics.push(
                            report(
                                "BIBLIO_DUPLICATE_KEY",
                                `The bibliography key "${key}" is defined more than once`,
                                locationOf(term, listLocation),
                            ),
                        );
                    }
                    keys.add(key);
                    entries.push({ key, description: entry.definition });
                }
                if (invalid.length > 0) leftover.push({ terms: invalid, definition: entry.definition });
            }
            if (entries.length > 0) children.push({ type: "bibliography", generated: true, entries });
            if (leftover.length > 0) children.push({ ...child, entries: leftover });
        }
        section.children = children;
        if (valid === 0) {
            diagnostics.push(
                report(
                    "BIBLIO_EMPTY",
                    "The bibliography section has no entries",
                    section.location as SourceLocation | undefined,
                ),
            );
        }
    }

    walk(ast, (node) => {
        if (node.type === "citation" && !keys.has(node.key as string)) {
            diagnostics.push(
                report(
                    "BIBLIO_REFERENCE_NOT_FOUND",
                    `The bibliography key "${node.key as string}" does not exist`,
                    node.location as SourceLocation | undefined,
                ),
            );
        }
    });
    return diagnostics;
}
