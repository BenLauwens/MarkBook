import type { DocumentNode } from "../ast/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";
import { bibliographyKey, compareTerms, locationOf, plainText, report, sectionsOfType, walk } from "./shared.js";
import type { AnyNode } from "./shared.js";

type Entry = { terms: AnyNode[][]; definition: AnyNode[] };

const nameParticles = new Set([
    "al",
    "ap",
    "ben",
    "bin",
    "da",
    "dal",
    "de",
    "del",
    "der",
    "di",
    "du",
    "la",
    "le",
    "st",
    "van",
    "von",
]);
const nameAbbreviations = new Set(["dr", "mr", "mrs", "ms", "prof", "rev", "st"]);
const titleOpeners = new Set(["a", "an", "the"]);

function nameWordKey(word: string): string {
    return word.toLowerCase().replace(/\./gu, "");
}

function letterCount(word: string): number {
    return Array.from(word.replace(/[.'’-]/gu, "")).length;
}

function familyNameFromWords(words: string[]): string | undefined {
    let familyIndex = -1;
    for (let i = words.length - 1; i >= 0; i--) {
        if (letterCount(words[i] ?? "") > 1) {
            familyIndex = i;
            break;
        }
    }
    if (familyIndex === -1) return undefined;
    let start = familyIndex;
    while (start > 0 && nameParticles.has(nameWordKey(words[start - 1] ?? ""))) start--;
    return words.slice(start, familyIndex + 1).join(" ");
}

function firstAuthorFamilyName(description: string): string {
    const text = description.normalize("NFC").trim();
    const authors = text.split(/\s+(?:and|&)\s+/iu);
    const firstAuthor = (authors[0] ?? text).trim();
    const hasCoauthors = authors.length > 1;
    const comma = firstAuthor.indexOf(",");
    if (comma > 0) {
        const left = firstAuthor.slice(0, comma).trim();
        const words = left.match(/[\p{L}\p{M}][\p{L}\p{M}'’.-]*/gu) ?? [];
        if (titleOpeners.has((words[0] ?? "").toLowerCase())) return text;
        if (words.length === 1 || nameParticles.has(nameWordKey(words[0] ?? ""))) return left;
        const familyName = familyNameFromWords(words);
        if (familyName) return familyName;
    }

    const words: string[] = [];
    for (const [token] of firstAuthor.matchAll(/[\p{L}\p{M}][\p{L}\p{M}'’-]*\.?/gu)) {
        const word = token?.replace(/\.$/u, "") ?? "";
        if (words.length === 0 && titleOpeners.has(word.toLowerCase()) && !token?.endsWith(".")) return text;
        words.push(word);
        if (token?.endsWith(".") && letterCount(word) > 1 && !nameAbbreviations.has(word.toLowerCase())) {
            return familyNameFromWords(words) ?? text;
        }
    }
    if (hasCoauthors) return familyNameFromWords(words) ?? text;
    return text;
}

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
                                `The bibliography key "${key}" is defined more than once; the first definition is kept`,
                                locationOf(term, listLocation),
                            ),
                        );
                        continue;
                    }
                    keys.add(key);
                    entries.push({ key, description: entry.definition });
                }
                if (invalid.length > 0) leftover.push({ terms: invalid, definition: entry.definition });
            }
            if (entries.length > 0) {
                entries.sort(
                    (a, b) =>
                        compareTerms(
                            firstAuthorFamilyName(plainText(a.description)),
                            firstAuthorFamilyName(plainText(b.description)),
                        ) ||
                        compareTerms(plainText(a.description), plainText(b.description)) ||
                        compareTerms(a.key, b.key),
                );
                children.push({ type: "bibliography", generated: true, entries });
            }
            if (leftover.length > 0) children.push({ ...child, entries: leftover });
        }
        section.children = children;
        if (valid === 0 && sectionsOfType(section.children, "bibliography").length === 0) {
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
