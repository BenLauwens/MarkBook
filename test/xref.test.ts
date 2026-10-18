import assert from "node:assert/strict";
import { test } from "node:test";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { assignIds } from "../src/synthesis/ids.js";
import { resolveCrossReferences } from "../src/synthesis/xref.js";

// Step 8a: cross-reference resolution (docs/synthesis.md "Cross-reference resolution"). It runs after ID assignment
// on the final IDs. A target that no node owns is XREF_NOT_FOUND; a target owned by several nodes (possible only
// through explicit duplicates, which validation reports) is XREF_DUPLICATE_TARGET. Both are reported at the
// reference. Resolution never changes the tree.

const resolve = (...contents: string[]) => {
    const document = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    assignIds(document);
    const before = JSON.stringify(document);
    const diagnostics = resolveCrossReferences(document);
    assert.equal(JSON.stringify(document), before, "the tree is not modified");
    return diagnostics;
};
const codes = (...contents: string[]) => resolve(...contents).map((diagnostic) => diagnostic.code);

test("a document without references has no diagnostics", () => {
    assert.deepEqual(codes("# A\n\nText.\n"), []);
});

test("references resolve to generated section, nested section and part IDs", () => {
    assert.deepEqual(codes('{part="Part I"}\n# Intro\n\n## Details\n\nSee [#intro], [#details] and [#part-i].\n'), []);
});

test("references resolve to explicit IDs on any block", () => {
    const source = [
        "# T",
        "",
        "See [#p1], [#eq1], [#fig1], [#tab1], [#list1], [#quote1], [#adm1], [#code1].",
        "",
        "{#p1}",
        "Paragraph.",
        "",
        "{#eq1}",
        "```math",
        "E",
        "```",
        "",
        '{#fig1 title="Cap"}\n![A](a.png)',
        "",
        "{#tab1}\n| a |\n| - |\n| 1 |",
        "",
        "{#list1}\n* item",
        "",
        "{#quote1}\n> Quote.",
        "",
        "{#adm1}\n!!! note\n\n    Text.",
        "",
        "{#code1}\n```js\nlet x;\n```",
        "",
    ].join("\n");
    assert.deepEqual(codes(source), []);
});

test("references resolve to footnote definitions by their label", () => {
    assert.deepEqual(codes("# T\n\nText[^n] and [#n].\n\n[^n]:\n\n    Note.\n"), []);
});

test("a reference may point forward and into another source", () => {
    assert.deepEqual(codes("# One\n\nSee [#two].\n", "# Two\n\nBack to [#one].\n"), []);
});

test("a missing target is XREF_NOT_FOUND, located at the reference", () => {
    const [diagnostic, ...rest] = resolve("# T\n\nSee [#nowhere] here.\n");
    assert.equal(rest.length, 0);
    assert.equal(diagnostic?.code, "XREF_NOT_FOUND");
    assert.equal(diagnostic?.severity, "error");
    assert.match(diagnostic?.message ?? "", /nowhere/);
    assert.equal(diagnostic?.location?.source, "s1.md");
    assert.deepEqual([diagnostic?.location?.start.line, diagnostic?.location?.start.column], [3, 5]);
});

test("targets are case-sensitive", () => {
    assert.deepEqual(codes("# Intro\n\nSee [#Intro].\n"), ["XREF_NOT_FOUND"]);
});

test("every unresolved reference is reported, in document order", () => {
    const diagnostics = resolve("# T\n\n[#a] [#b]\n\n[#a]\n", "# U\n\n[#c]\n");
    assert.deepEqual(
        diagnostics.map((diagnostic) => [
            diagnostic.code,
            diagnostic.location?.source,
            diagnostic.location?.start.line,
        ]),
        [
            ["XREF_NOT_FOUND", "s1.md", 3],
            ["XREF_NOT_FOUND", "s1.md", 3],
            ["XREF_NOT_FOUND", "s1.md", 5],
            ["XREF_NOT_FOUND", "s2.md", 3],
        ],
    );
});

test("a target owned by several nodes is XREF_DUPLICATE_TARGET, once per reference", () => {
    const source = "# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n\nSee [#a] and [#a].\n";
    assert.deepEqual(codes(source), ["XREF_DUPLICATE_TARGET", "XREF_DUPLICATE_TARGET"]);
});

test("a duplicate that nobody references is not reported here", () => {
    assert.deepEqual(codes("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n"), []);
});

test("an explicit ID that equals a footnote label makes the target ambiguous", () => {
    assert.deepEqual(codes("{#n}\n# T\n\nSee [#n].\n\n[^n]:\n\n    Note.\n"), ["XREF_DUPLICATE_TARGET"]);
});

test("references are found in every place that holds inline content", () => {
    const source = [
        "# Title [#m1]",
        "",
        '!!! note "Admonition [#m2]"',
        "",
        "    Inside [#m3].",
        "",
        "* Item [#m4]",
        "",
        "> Quote [#m5]",
        "",
        "| Head [#m6] |",
        "| - |",
        "| Cell [#m7] |",
        "",
        "Term [#m8]",
        ": Definition [#m9]",
        "",
        '{title="Caption [#m10]"}\n![A](a.png)',
        "",
        "[^f]:\n\n    Note [#m11].",
        "",
        "## Nested [#m12]",
        "",
        "*Em [#m13]* **Strong [#m14]** [Link [#m15]](u)",
        "",
    ].join("\n");
    const diagnostics = resolve(source);
    assert.deepEqual(
        diagnostics.map((diagnostic) => /m(\d+)/.exec(diagnostic.message)?.[1]),
        Array.from({ length: 15 }, (_, i) => String(i + 1)),
    );
});

test("a reference inside a literal is not a reference", () => {
    assert.deepEqual(codes("# T\n\n`[#x]` and ``[#x]``\n\n```js\n[#x]\n```\n"), []);
});

test("a reference to a title with punctuation uses the generated slug", () => {
    assert.deepEqual(codes("# Größe & Maß\n\nSee [#größe-maß].\n"), []);
});

test("a bibliography key and an index term are valid targets", () => {
    const bibliography = '{data-type="bibliography"}\n# References\n\n@knuth84\n:   Knuth.\n';
    assert.deepEqual(codes("# T\n\nSee [#knuth84] and [#idx-1] for {term}.\n", bibliography), []);
});

test("a bibliography key equal to an explicit ID makes the target ambiguous", () => {
    const bibliography = '{data-type="bibliography"}\n# References\n\n@a\n:   Knuth.\n';
    assert.deepEqual(codes("# T\n\n{#a}\nText [#a].\n", bibliography), ["XREF_DUPLICATE_TARGET"]);
});
