import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { compareTerms, locationOf, plainText, report, sectionsOfType } from "./shared.js";
import type { AnyNode } from "./shared.js";

/** Glossary generation of docs/synthesis.md. Works in place. */
export function generateGlossary(ast: DocumentNode): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    for (const section of sectionsOfType(ast, "glossary")) {
        section.children = (section.children as AnyNode[]).map((child) => {
            if (child.type !== "definitionList") return child;
            const seen = new Set<string>();
            const entries: { term: AnyNode[]; definition: AnyNode[]; text: string }[] = [];
            for (const entry of child.entries as { terms: AnyNode[][]; definition: AnyNode[] }[]) {
                for (const term of entry.terms) {
                    const text = plainText(term).normalize("NFC");
                    if (seen.has(text)) {
                        diagnostics.push(
                            report(
                                "GLOSSARY_DUPLICATE_TERM",
                                `The glossary term "${text}" is defined more than once; the first definition is kept`,
                                locationOf(term, child.location as SourceLocation | undefined),
                            ),
                        );
                        continue;
                    }
                    seen.add(text);
                    entries.push({ term, definition: entry.definition, text });
                }
            }
            entries.sort((a, b) => compareTerms(a.text, b.text));
            return {
                type: "glossary",
                generated: true,
                entries: entries.map(({ term, definition }) => ({ term, definition })),
            };
        });
    }
    return diagnostics;
}
