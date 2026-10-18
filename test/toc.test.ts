/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect generated nodes loosely */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { assignIds } from "../src/synthesis/ids.js";
import { generateToc } from "../src/synthesis/toc.js";

// Step 8c: table of contents (docs/synthesis.md "Table of contents"). Runs after ID assignment, in place. Every
// section typed `toc` receives, as its last child, a generated `toc` node whose entries `{ target, level, title }`
// are in document order. Levels: part 0, top-level section 1, sect1 2, sect2 3 and so on. Included are the
// mainmatter sections (chapter, appendix, bibliography, glossary, preface, foreword, introduction, index), their
// nested sections and the parts that contain at least one of them; frontmatter, backmatter and toc sections are not.
// `toc-level` (the section's `tocLevel`, default 2) is the deepest level listed; an invalid value counts as 2
// (validation reports it). No entries: TOC_EMPTY (warning) at the section and no node.

const TOC = '{data-type="toc"}\n# Contents\n';

const run = (...contents: string[]) => {
    const document: DocumentNode = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    assignIds(document);
    const diagnostics = generateToc(document);
    return { document, diagnostics };
};

const sectionOf = (document: DocumentNode, name: string): any => {
    const found = (document.children as any[])
        .flatMap((node) => (node.type === "part" ? node.children : [node]))
        .find((section) => section.sectionType === name);
    assert.ok(found, `section ${name}`);
    return found;
};
const entriesOf = (document: DocumentNode, name = "toc") => {
    const last = sectionOf(document, name).children.at(-1);
    assert.equal(last.type, "toc");
    return last.entries as { target: string; level: number; title: any[] }[];
};
const simple = (document: DocumentNode) => entriesOf(document).map((entry) => [entry.target, entry.level]);
const text = (inline: any[]): string => inline.map((node) => node.value ?? text(node.children ?? [])).join("");

test("the toc node is appended to the toc section, generated and without location", () => {
    const { document, diagnostics } = run(`${TOC}\nIntro.\n`, "# One\n");
    assert.deepEqual(diagnostics, []);
    const children = sectionOf(document, "toc").children;
    assert.deepEqual(
        children.map((node: any) => node.type),
        ["paragraph", "toc"],
    );
    assert.equal(children[1].generated, true);
    assert.equal(children[1].location, undefined);
    assert.deepEqual(
        children[1].entries.map((entry: any) => [entry.target, entry.level, text(entry.title)]),
        [["one", 1, "One"]],
    );
});

test("the default depth is 2: sections and sect1 are listed, deeper levels are not", () => {
    const { document } = run(TOC, "# A\n\n## B\n\n### C\n\n#### D\n");
    assert.deepEqual(simple(document), [
        ["a", 1],
        ["b", 2],
    ]);
});

test("toc-level selects the depth, 1 to 6", () => {
    const body = "# A\n\n## B\n\n### C\n\n#### D\n\n##### E\n\n###### F\n";
    const one = run('{data-type="toc" toc-level="1"}\n# Contents\n', body);
    assert.deepEqual(simple(one.document), [["a", 1]]);
    const six = run('{data-type="toc" toc-level="6"}\n# Contents\n', body);
    assert.deepEqual(
        simple(six.document).map(([, level]) => level),
        [1, 2, 3, 4, 5, 6],
    );
});

test("an invalid toc-level counts as 2", () => {
    const { document } = run('{data-type="toc" toc-level="9"}\n# Contents\n', "# A\n\n## B\n\n### C\n");
    assert.deepEqual(simple(document), [
        ["a", 1],
        ["b", 2],
    ]);
});

test("entries follow the document order across sources and nested sections", () => {
    const { document } = run(TOC, "# A\n\n## A1\n\n## A2\n", "# B\n\n## B1\n");
    assert.deepEqual(
        simple(document).map(([target]) => target),
        ["a", "a1", "a2", "b", "b1"],
    );
});

test("only mainmatter sections are listed, the toc section itself is not", () => {
    const sources = [
        '{data-type="halftitlepage"}\n# Half\n',
        '{data-type="titlepage"}\n# Title\n',
        TOC,
        '{data-type="preface"}\n# Preface\n',
        "# Chapter\n",
        '{data-type="appendix"}\n# Appendix\n',
        '{data-type="bibliography"}\n# References\n',
        '{data-type="glossary"}\n# Glossary\n',
        '{data-type="index"}\n# Index\n',
        '{data-type="afterword"}\n# Afterword\n',
        '{data-type="colophon"}\n# Colophon\n',
    ];
    const { document } = run(...sources);
    assert.deepEqual(
        simple(document).map(([target]) => target),
        ["preface", "chapter", "appendix", "references", "glossary", "index"],
    );
});

test("parts are level 0 and appear when they contain a listed section", () => {
    const { document } = run(
        TOC,
        '{part="Part I"}\n# A\n\n## A1\n',
        '{part="Part I"}\n# B\n',
        '{data-type="colophon"}\n# Colophon\n',
    );
    assert.deepEqual(simple(document), [
        ["part-i", 0],
        ["a", 1],
        ["a1", 2],
        ["b", 1],
    ]);
});

test("the title is the inline content of the heading, parts use their text", () => {
    const { document } = run(TOC, "# The *TeXbook*\n", '{part="P"}\n# X\n');
    const entries = entriesOf(document);
    assert.deepEqual(
        entries.map((entry) => text(entry.title)),
        ["The TeXbook", "P", "X"],
    );
    assert.deepEqual(
        entries[0]?.title.map((node) => node.type),
        ["text", "emphasis"],
    );
});

test("each toc section uses its own depth", () => {
    const body = "# A\n\n## B\n";
    const { document } = run(TOC, body, '{data-type="toc" toc-level="1"}\n# Short\n');
    const toc = (document.children as any[]).filter((section) => section.sectionType === "toc");
    assert.deepEqual(
        toc.map((section) => section.children.at(-1).entries.length),
        [2, 1],
    );
});

test("a toc without entries is TOC_EMPTY (warning) at the section and gets no node", () => {
    const { document, diagnostics } = run(`${TOC}\nIntro.\n`, '{data-type="colophon"}\n# Colophon\n');
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.source]),
        [["TOC_EMPTY", "warning", "s1.md"]],
    );
    assert.deepEqual(
        sectionOf(document, "toc").children.map((node: any) => node.type),
        ["paragraph"],
    );
});

test("without a toc section nothing is generated", () => {
    const { document, diagnostics } = run("# A\n\n## B\n");
    assert.deepEqual(diagnostics, []);
    assert.equal(JSON.stringify(document).includes('"toc"'), false);
});
