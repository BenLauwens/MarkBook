/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect generated nodes loosely */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { assignIds } from "../src/synthesis/ids.js";
import { generateIndex } from "../src/synthesis/index-generation.js";

// Step 8b: index generation (docs/synthesis.md "Index"). In place, after glossary generation and after ID
// assignment (which gave every `{term}` marker its `idx-N` ID). The first level-2 index target, or the first
// top-level target when none exists, receives one generated `index` node with distinct terms and their locators.

const INDEX = '{data-type="index"}\n# Index\n';

const run = (...contents: string[]) => {
    const document: DocumentNode = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    assignIds(document);
    const diagnostics = generateIndex(document);
    return { document, diagnostics };
};

const children = (document: DocumentNode, index = 0) => (document.children[index] as { children: any[] }).children;
const entriesOf = (document: DocumentNode, index = 0) => {
    const last = children(document, index).at(-1);
    assert.equal(last.type, "index");
    return last.entries as { term: string; locators: string[] }[];
};

test("the index node is appended to the index section, generated and without location", () => {
    const { document, diagnostics } = run("# Chapter\n\nText {HTMLBook}.\n", `${INDEX}\nIntro.\n`);
    assert.deepEqual(diagnostics, []);
    const section = children(document, 1);
    assert.deepEqual(
        section.map((node: { type: string }) => node.type),
        ["paragraph", "index"],
    );
    assert.equal(section[1].generated, true);
    assert.equal(section[1].location, undefined);
    assert.deepEqual(section[1].entries, [{ term: "HTMLBook", locators: ["idx-1"] }]);
});

test("one entry per distinct term with one locator per occurrence, in document order", () => {
    const { document } = run("# One\n\nA {x} {y} {x}.\n", `# Two\n\nB {y}.\n`, INDEX);
    assert.deepEqual(entriesOf(document, 2), [
        { term: "x", locators: ["idx-1", "idx-3"] },
        { term: "y", locators: ["idx-2", "idx-4"] },
    ]);
});

test("entries are sorted like the glossary", () => {
    const { document } = run("# T\n\n{Temml} {Ärger} {apple} {Apple} {HTMLBook}\n", INDEX);
    assert.deepEqual(
        entriesOf(document, 1).map((entry) => entry.term),
        ["Apple", "apple", "HTMLBook", "Temml", "Ärger"],
    );
});

test("terms are distinct after NFC normalization and case-sensitive", () => {
    const { document } = run("# T\n\n{e\u0301} {\u00e9} {Case} {case}\n", INDEX);
    assert.deepEqual(entriesOf(document, 1), [
        { term: "Case", locators: ["idx-3"] },
        { term: "case", locators: ["idx-4"] },
        { term: "\u00e9", locators: ["idx-1", "idx-2"] },
    ]);
});

test("terms are collected from every place that holds inline content", () => {
    const source = [
        "# Title {t1}",
        "",
        '!!! note "Admonition {t2}"',
        "",
        "    Body {t3}.",
        "",
        "| Head {t4} |",
        "| - |",
        "| Cell {t5} |",
        "",
        '{title="Caption {t6}"}\n![A](a.png)',
        "",
        "[^f]:\n\n    Note {t7}.",
        "",
        "## Nested {t8}",
        "",
    ].join("\n");
    const { document } = run(source, INDEX);
    assert.deepEqual(
        entriesOf(document, 1).map((entry) => entry.term),
        ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8"],
    );
});

test("an index section without terms is INDEX_EMPTY (warning) at the section and gets no node", () => {
    const { document, diagnostics } = run("# Chapter\n\nNo markers.\n", `${INDEX}\nIntro.\n`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.source]),
        [["INDEX_EMPTY", "warning", "s2.md"]],
    );
    assert.deepEqual(
        children(document, 1).map((node: { type: string }) => node.type),
        ["paragraph"],
    );
});

test("without an index section nothing is generated and nothing is reported", () => {
    const { document, diagnostics } = run("# Chapter\n\nText {term}.\n");
    assert.deepEqual(diagnostics, []);
    assert.deepEqual(
        children(document).map((node: { type: string }) => node.type),
        ["paragraph"],
    );
});

test("the first level-2 index section receives the complete index", () => {
    const { document } = run("# C\n\n{a}\n", INDEX, INDEX);
    assert.deepEqual(entriesOf(document, 1), [{ term: "a", locators: ["idx-1"] }]);
    assert.deepEqual(
        children(document, 2).map((node: { type: string }) => node.type),
        [],
    );
});

test("a level-2 index target takes precedence over a top-level index target", () => {
    const { document } = run(
        '# Chapter\n\n{data-type="index"}\n## Chapter Index\n',
        INDEX,
        '# Another Chapter\n\n{data-type="index"}\n## Another Index\n',
        "# Terms {a}\n",
    );
    const firstTarget = children(document, 0)[0];
    assert.deepEqual(firstTarget.children.at(-1).entries, [{ term: "a", locators: ["idx-1"] }]);
    assert.deepEqual(
        children(document, 1).map((node: { type: string }) => node.type),
        [],
    );
    assert.deepEqual(
        children(document, 2)[0].children.map((node: { type: string }) => node.type),
        [],
    );
});

test("the markers keep their IDs and the text of the document is not changed", () => {
    const { document } = run("# C\n\nText {a}.\n", INDEX);
    const paragraph = children(document)[0];
    assert.deepEqual(
        paragraph.children.map((node: { type: string }) => node.type),
        ["text", "indexTerm", "text"],
    );
    assert.equal(paragraph.children[1].id, "idx-1");
});
