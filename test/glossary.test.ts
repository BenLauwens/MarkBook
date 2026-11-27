/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect generated nodes loosely */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { generateGlossary } from "../src/synthesis/glossary.js";

// Step 8b: glossary generation (docs/synthesis.md "Glossary"). In place, after bibliography resolution. Each direct
// definition list of a `glossary` section becomes a generated `glossary` node with one entry per term, sorted by
// the locale-independent rule: NFC-normalized term lowercased with toLowerCase(), compared by code point, ties
// broken by the original code points. Of exactly equal terms (after NFC) only the first is kept.

const GLOSS = '{data-type="glossary"}\n# Glossary\n\n';

const run = (...contents: string[]) => {
    const document: DocumentNode = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    const diagnostics = generateGlossary(document);
    return { document, diagnostics };
};

const children = (document: DocumentNode, index = 0) => (document.children[index] as { children: any[] }).children;
const text = (inline: { type: string; value?: string; children?: any[] }[]): string =>
    inline.map((node) => node.value ?? text(node.children ?? [])).join("");
const terms = (...contents: string[]) =>
    (children(run(...contents).document)[0].entries as { term: never }[]).map((entry) => text(entry.term));

test("a definition list in a glossary section becomes a generated glossary node", () => {
    const { document, diagnostics } = run(`${GLOSS}HTMLBook\n:   Semantic *HTML*.\n`);
    assert.deepEqual(diagnostics, []);
    const [node, ...rest] = children(document);
    assert.equal(rest.length, 0);
    assert.equal(node.type, "glossary");
    assert.equal(node.generated, true);
    assert.equal(node.location, undefined);
    assert.equal(node.entries.length, 1);
    assert.equal(text(node.entries[0].term), "HTMLBook");
    assert.deepEqual(
        node.entries[0].definition.map((inline: { type: string }) => inline.type),
        ["text", "emphasis", "text"],
    );
});

test("entries are sorted by lowercased term, ASCII before non-ASCII", () => {
    assert.deepEqual(
        terms(`${GLOSS}Temml\n:   a\n\nHTMLBook\n:   b\n\nPaged.js\n:   c\n\nÄrger\n:   d\n\napple\n:   e\n`),
        ["apple", "HTMLBook", "Paged.js", "Temml", "Ärger"],
    );
});

test("the sort key is the plain text of the term, ignoring markup", () => {
    assert.deepEqual(terms(`${GLOSS}*Zebra*\n:   z\n\nMango\n:   m\n`), ["Mango", "Zebra"]);
});

test("terms that differ only in case are both kept, the original code points break the tie", () => {
    const { document, diagnostics } = run(`${GLOSS}apple\n:   lower\n\nApple\n:   upper\n`);
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(
        children(document)[0].entries.map((entry: { term: never }) => text(entry.term)),
        ["Apple", "apple"],
    );
});

test("comparison is by code point, not by UTF-16 code unit", () => {
    assert.deepEqual(terms(`${GLOSS}\u{1F600}\n:   emoji\n\n\uFF5E\n:   tilde\n`), ["\uFF5E", "\u{1F600}"]);
});

test("a term is normalized to NFC for sorting and duplicate detection", () => {
    const { document, diagnostics } = run(`${GLOSS}e\u0301\n:   first\n\n\u00e9\n:   second\n\nf\n:   third\n`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        ["GLOSSARY_DUPLICATE_TERM"],
    );
    assert.deepEqual(
        children(document)[0].entries.map((entry: { definition: never }) => text(entry.definition)),
        ["third", "first"],
    );
});

test("a duplicate term keeps the first definition and is a warning at the later term", () => {
    const { document, diagnostics } = run(`${GLOSS}Term\n:   first\n\nOther\n:   o\n\nTerm\n:   second\n`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.start.line]),
        [["GLOSSARY_DUPLICATE_TERM", "warning", 10]],
    );
    assert.match(diagnostics[0]?.message ?? "", /Term/);
    assert.deepEqual(
        children(document)[0].entries.map((entry: { definition: never }) => text(entry.definition)),
        ["o", "first"],
    );
});

test("several terms sharing one definition give one entry each", () => {
    const { document } = run(`${GLOSS}b\na\n:   Shared.\n`);
    const entries = children(document)[0].entries;
    assert.deepEqual(
        entries.map((entry: { term: never }) => text(entry.term)),
        ["a", "b"],
    );
    assert.deepEqual(entries[0].definition, entries[1].definition);
});

test("the definition lists of a glossary section are merged into one glossary node", () => {
    const { document, diagnostics } = run(`${GLOSS}b\n:   one\n\nParagraph.\n\na\n:   two\n`);
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(
        children(document).map((node: { type: string }) => node.type),
        ["glossary", "paragraph"],
    );
    assert.deepEqual(
        children(document)[0].entries.map((entry: { term: never }) => text(entry.term)),
        ["a", "b"],
    );
});

test("without a glossary section definition lists stay where they are", () => {
    const other = run("# Chapter\n\nTerm\n:   Meaning.\n");
    assert.equal(children(other.document)[0].type, "definitionList");
    assert.deepEqual(other.diagnostics, []);
    const empty = run(`${GLOSS}Only text.\n`);
    assert.deepEqual(empty.diagnostics, []);
    assert.equal(children(empty.document)[0].type, "paragraph");
});

test("with a glossary section the terms of all sections move into it, sorted", () => {
    const { document, diagnostics } = run(
        "# Chapter\n\nText.\n\nzeta\n:   Z.\n\n## Nested\n\nalpha\n:   A.\n",
        `${GLOSS}mid\n:   M.\n`,
    );
    assert.deepEqual(diagnostics, []);
    const chapter = children(document, 0);
    assert.deepEqual(
        chapter.map((node: { type: string }) => node.type),
        ["paragraph", "nestedSection"],
    );
    assert.deepEqual(
        chapter[1].children.map((node: { type: string }) => node.type),
        [],
    );
    assert.deepEqual(
        children(document, 1)[0].entries.map((entry: { term: never }) => text(entry.term)),
        ["alpha", "mid", "zeta"],
    );
});

test("the first level-2 glossary target takes precedence over top-level targets", () => {
    const { document, diagnostics } = run(
        "# Chapter\n\nTerm\n:   Meaning.\n",
        `{data-type="glossary"}\n# Glossary\n`,
        '# Another Chapter\n\n{data-type="glossary"}\n## Another Glossary\n',
    );
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(children(document, 0), []);
    const nested = children(document, 2)[0];
    assert.equal(nested.type, "nestedSection");
    assert.deepEqual(
        nested.children[0].entries.map((entry: { term: never }) => text(entry.term)),
        ["Term"],
    );
    assert.deepEqual(children(document, 1), []);
});

test("duplicates across files keep the first and bibliography lists are not glossary terms", () => {
    const { document, diagnostics } = run(
        `# Chapter\n\na\n:   first\n`,
        `${GLOSS}a\n:   second\n`,
        '{data-type="bibliography"}\n# Refs\n\n@k\n:   Entry.\n',
    );
    assert.deepEqual(
        diagnostics.map((d) => [d.code, d.location?.source]),
        [["GLOSSARY_DUPLICATE_TERM", "s2.md"]],
    );
    assert.equal(children(document, 2)[0].type, "definitionList");
    const [entry] = children(document, 1)[0].entries;
    assert.equal(text(entry.definition), "first");
});
