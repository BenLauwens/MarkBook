import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { compareTerms, firstSynthesisTarget, locationOf, plainText, report, walkVisible } from "./shared.js";
import type { AnyNode } from "./shared.js";

type Entry = { term: AnyNode[]; definition: AnyNode[]; text: string };

/**
 * Glossary generation of docs/synthesis.md. Works in place. Every definition list of the document (bibliography
 * sections excepted) holds glossary terms. They are only moved when a glossary section exists.
 */
export function generateGlossary(ast: DocumentNode): Diagnostic[] {
    const diagnostics: Diagnostic[] = [];
    const target = firstSynthesisTarget(ast, "glossary");
    if (!target) return diagnostics;
    const seen = new Set<string>();
    const entries: Entry[] = [];
    let slot: number | undefined;
    walkVisible(ast, (section) => {
        if (section.type !== "section" && section.type !== "nestedSection") return;
        if (section.sectionType === "bibliography") return;
        const kept: AnyNode[] = [];
        for (const child of section.children as AnyNode[]) {
            if (child.type !== "definitionList") {
                kept.push(child);
                continue;
            }
            if (section === target && slot === undefined) slot = kept.length;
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
        }
        section.children = kept;
    });
    if (entries.length === 0 && slot === undefined) return diagnostics;
    entries.sort((a, b) => compareTerms(a.text, b.text));
    const node: AnyNode = {
        type: "glossary",
        generated: true,
        entries: entries.map(({ term, definition }) => ({ term, definition })),
    };
    const children = target.children as AnyNode[];
    children.splice(slot ?? children.length, 0, node);
    return diagnostics;
}
