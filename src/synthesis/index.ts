import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic } from "../types.js";
import { resolveBibliography } from "./bibliography.js";
import { checkFootnotes } from "./footnotes.js";
import { generateGlossary } from "./glossary.js";
import { assignIds } from "./ids.js";
import { generateIndex } from "./index-generation.js";
import { generateToc } from "./toc.js";
import { resolveCrossReferences } from "./xref.js";

export interface SynthesisResult {
    document: DocumentNode;
    diagnostics: Diagnostic[];
}

/** Runs the synthesis steps of docs/synthesis.md on a copy of the AST. */
export function synthesize(ast: DocumentNode): SynthesisResult {
    if (typeof ast !== "object" || ast === null || ast.type !== "document") {
        throw new TypeError("ast must be a document node");
    }
    const copy = structuredClone(ast);
    const diagnostics = [
        ...assignIds(copy),
        ...resolveCrossReferences(copy),
        ...resolveBibliography(copy),
        ...generateGlossary(copy),
        ...generateIndex(copy),
        ...checkFootnotes(copy),
        ...generateToc(copy),
    ];
    return { document: copy, diagnostics };
}
