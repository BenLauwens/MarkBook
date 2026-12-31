import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { resolveBibliography } from "./bibliography.js";
import { checkFootnotes } from "./footnotes.js";
import { generateGlossary } from "./glossary.js";
import { omitHiddenSections } from "./hidden.js";
import { assignIds } from "./ids.js";
import { generateIndex } from "./index-generation.js";
import { placeOutsideSections } from "./outside.js";
import { report, walk } from "./shared.js";
import { generateToc } from "./toc.js";
import { resolveCrossReferences } from "./xref.js";

export interface SynthesisResult {
    document: DocumentNode;
    diagnostics: Diagnostic[];
}

/** Fragments resolve only what one source can: IDs, local references and footnotes (docs/synthesis.md "Fragments"). */
function synthesizeFragment(document: DocumentNode): Diagnostic[] {
    const outside = new Set(["XREF_NOT_FOUND", "BIBLIO_REFERENCE_NOT_FOUND"]);
    const citations: Diagnostic[] = [];
    walk(document, (node) => {
        if (node.type !== "citation") return;
        citations.push(
            report(
                "BIBLIO_REFERENCE_NOT_FOUND",
                `The bibliography key "${node.key as string}" is not part of the fragment`,
                node.location as SourceLocation | undefined,
            ),
        );
    });
    return [...assignIds(document), ...resolveCrossReferences(document), ...citations, ...checkFootnotes(document)].map(
        (diagnostic) => (outside.has(diagnostic.code) ? { ...diagnostic, severity: "info" as const } : diagnostic),
    );
}

/** Runs the synthesis steps of docs/synthesis.md on a copy of the AST. */
export function synthesize(ast: DocumentNode, options: { print?: boolean } = {}): SynthesisResult {
    if (typeof ast !== "object" || ast === null || ast.type !== "document") {
        throw new TypeError("ast must be a document node");
    }
    const copy = structuredClone(ast);
    if (copy.mode === "fragment") {
        if (options.print) {
            assignIds(copy);
            omitHiddenSections(copy);
        }
        return { document: copy, diagnostics: synthesizeFragment(copy) };
    }
    const diagnostics = [...assignIds(copy)];
    if (options.print) omitHiddenSections(copy);
    placeOutsideSections(copy);
    diagnostics.push(
        ...assignIds(copy),
        ...resolveCrossReferences(copy),
        ...resolveBibliography(copy),
        ...generateGlossary(copy),
        ...generateIndex(copy),
        ...checkFootnotes(copy),
        ...generateToc(copy),
    );
    return { document: copy, diagnostics };
}
