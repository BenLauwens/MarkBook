import type { DocumentNode, Inline } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { bibliographyKeys, idOf, plainText, report, walk } from "./shared.js";
import type { AnyNode } from "./shared.js";

/** ID assignment of docs/language.md "Identifiers". */

export function slugify(text: string, base = "section"): string {
    const slug = text
        .normalize("NFC")
        .toLowerCase()
        .normalize("NFC")
        .replace(/[^\p{L}\p{M}\p{N}\s]/gu, "")
        .split(/\s+/u)
        .filter((word) => word !== "")
        .join("-");
    return slug === "" ? base : slug;
}

function setId(node: AnyNode, id: string): void {
    node.attributes = { id, ...(node.attributes as object | undefined) };
}

/** Assigns IDs in place and returns the AUTO_ID_GENERATED diagnostics. */
export function assignIds(ast: DocumentNode): Diagnostic[] {
    const taken = new Set<string>();

    walk(ast, (node) => {
        const id = idOf(node);
        if (id !== undefined) {
            taken.add(id);
        } else if (node.type === "footnoteDefinition") {
            setId(node, node.label as string);
            taken.add(node.label as string);
        }
    });

    for (const { key } of bibliographyKeys(ast)) taken.add(key);

    const diagnostics: Diagnostic[] = [];
    walk(ast, (node) => {
        if (idOf(node) !== undefined) return;
        let base: string;
        if (node.type === "part") {
            base = slugify(node.title as string);
        } else if (node.type === "section" || node.type === "nestedSection") {
            base = slugify(plainText(node.title as Inline));
        } else if (node.type === "figure" && Array.isArray(node.caption)) {
            base = slugify(plainText(node.caption as Inline), "figure");
        } else {
            return;
        }
        // A leading digit would make the ID unusable in a CSS selector such as `#1-documents`.
        if (/^\p{N}/u.test(base)) base = `section-${base}`;
        let id = base;
        let suffix = 1;
        while (taken.has(id)) id = `${base}-${++suffix}`;
        taken.add(id);
        setId(node, id);
        if (suffix > 1) {
            diagnostics.push(
                report(
                    "AUTO_ID_GENERATED",
                    `The identifier "${id}" was generated because "${base}" is already used`,
                    node.location as SourceLocation | undefined,
                ),
            );
        }
    });

    let counter = 0;
    walk(ast, (node) => {
        if (node.type !== "indexTerm" || node.id !== undefined) return;
        let id: string;
        do id = `idx-${++counter}`;
        while (taken.has(id));
        taken.add(id);
        node.id = id;
    });
    return diagnostics;
}
