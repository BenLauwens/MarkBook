/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect generated nodes loosely */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { resolveBibliography } from "../src/synthesis/bibliography.js";
import { assignIds } from "../src/synthesis/ids.js";
import { compile } from "../src/index.js";

// Step 8b: bibliography resolution (docs/synthesis.md "Bibliography"). Runs after ID assignment, in place. The
// direct definition lists of a `bibliography` section become generated, alphabetized `bibliography` nodes whose first
// definitions are retained; citations are checked against the unique keys of all bibliography sections.

const BIB = '{data-type="bibliography"}\n# References\n\n';

const prepare = (...contents: string[]): DocumentNode => {
    const document = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    assignIds(document);
    return document;
};

const run = (...contents: string[]) => {
    const document = prepare(...contents);
    const diagnostics = resolveBibliography(document);
    return { document, diagnostics };
};

const children = (document: DocumentNode, index = 0) => (document.children[index] as { children: any[] }).children;
const codes = (...contents: string[]) => run(...contents).diagnostics.map((diagnostic) => diagnostic.code);

test("a definition list in a bibliography section becomes a generated bibliography node", () => {
    const { document, diagnostics } = run(`${BIB}@knuth84\n:   Knuth, *The TeXbook*.\n`);
    assert.deepEqual(diagnostics, []);
    const [node, ...rest] = children(document);
    assert.equal(rest.length, 0);
    assert.equal(node.type, "bibliography");
    assert.equal(node.generated, true);
    assert.equal(node.location, undefined);
    assert.equal(node.entries.length, 1);
    assert.equal(node.entries[0].key, "knuth84");
    assert.deepEqual(
        node.entries[0].description.map((inline: { type: string }) => inline.type),
        ["text", "emphasis", "text"],
    );
});

test("a nested section marked bibliography generates entries and resolves citations", () => {
    const article = `# Article\n\nSee [@knuth84].\n\n{data-type="bibliography"}\n## References\n\n@knuth84\n:   Knuth.\n`;
    const { document, diagnostics } = run(article);
    const section = children(document)[1];
    assert.deepEqual(diagnostics, []);
    assert.equal(section.type, "nestedSection");
    assert.equal(section.sectionType, "bibliography");
    assert.equal(section.children[0].type, "bibliography");
    assert.equal(section.children[0].entries[0].key, "knuth84");
});

test("entries are sorted by the first author's family name in either name order", () => {
    const { document } = run(
        `${BIB}@z-zebra\n:   Zebra, Alice. A book.\n\n@a-beta\n:   Aaron Beta. A book.\n\n@j-jones\n:   Quinn Jones and Aaron Adams. A book.\n\n@m-adams\n:   Zelda Adams. A book.\n\n@v-van\n:   Donald E. van der Waals. A book.\n\n@i-smith\n:   A. B. Smith. A book.\n`,
    );
    assert.deepEqual(
        children(document)[0].entries.map((entry: { key: string }) => entry.key),
        ["m-adams", "a-beta", "j-jones", "i-smith", "v-van", "z-zebra"],
    );
});

test("several keys sharing one definition give one entry each", () => {
    const { document } = run(`${BIB}@a\n@b\n:   Shared.\n`);
    const entries = children(document)[0].entries;
    assert.deepEqual(
        entries.map((entry: { key: string }) => entry.key),
        ["a", "b"],
    );
    assert.deepEqual(entries[0].description, entries[1].description);
});

test("keys are names: Unicode letters, digits and : . - _ are allowed", () => {
    assert.deepEqual(codes(`${BIB}@knuth84\n:   x\n\n@größe:1.2-a_b\n:   y\n\n@2024\n:   z\n`), []);
});

test("other content of a bibliography section is untouched", () => {
    const { document } = run(`${BIB}Intro text.\n\n@k\n:   Entry.\n\nClosing text.\n`);
    assert.deepEqual(
        children(document).map((node: { type: string }) => node.type),
        ["paragraph", "bibliography", "paragraph"],
    );
});

test("definition lists in other sections are untouched", () => {
    const { document } = run("# Chapter\n\n@k\n:   Not a bibliography.\n");
    assert.equal(children(document)[0].type, "definitionList");
});

test("an entry whose term is not an @key is reported and kept in a definition list after the node", () => {
    const { document, diagnostics } = run(
        `${BIB}@ok\n:   Fine.\n\nplain\n:   No at sign.\n\n@\n:   Empty.\n\n@a b\n:   Space.\n\n*@em*\n:   Markup.\n`,
    );
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        ["BIBLIO_INVALID_KEY", "BIBLIO_INVALID_KEY", "BIBLIO_INVALID_KEY", "BIBLIO_INVALID_KEY"],
    );
    assert.ok(diagnostics.every((diagnostic) => diagnostic.severity === "error"));
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.location?.start.line),
        [7, 10, 13, 16],
    );
    const [node, rest] = children(document);
    assert.equal(node.type, "bibliography");
    assert.deepEqual(
        node.entries.map((entry: { key: string }) => entry.key),
        ["ok"],
    );
    assert.equal(rest.type, "definitionList");
    assert.equal(rest.entries.length, 4);
});

test("a duplicate key keeps the first entry and is diagnosed at later terms across bibliography sections", () => {
    const second = '{data-type="bibliography"}\n# More\n\n@a\n:   Second.\n';
    const { document, diagnostics } = run(`${BIB}@a\n:   First.\n\n@b\n:   B.\n\n@a\n:   Again.\n`, second);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [
            diagnostic.code,
            diagnostic.location?.source,
            diagnostic.location?.start.line,
        ]),
        [
            ["BIBLIO_DUPLICATE_KEY", "s1.md", 10],
            ["BIBLIO_DUPLICATE_KEY", "s2.md", 4],
        ],
    );
    assert.equal(diagnostics[0]?.severity, "error");
    const entries = children(document)[0].entries;
    assert.deepEqual(
        entries.map((entry: { key: string }) => entry.key),
        ["b", "a"],
    );
    assert.equal(entries.find((entry: { key: string }) => entry.key === "a").description[0].value, "First.");
    assert.deepEqual(children(document, 1), []);
});

test("citations and cross-references in later chapters link to the first bibliography definition", () => {
    const result = compile({
        sources: [
            { name: "chapter-1.md", content: "# Chapter One\n\nSee [@shared].\n" },
            { name: "references-1.md", content: `${BIB}@shared\n:   The retained definition.\n` },
            { name: "chapter-2.md", content: "# Chapter Two\n\nSee [@shared] and [#shared].\n" },
            {
                name: "references-2.md",
                content: '{data-type="bibliography"}\n# More References\n\n@shared\n:   The duplicate definition.\n',
            },
        ],
    });
    assert.equal((result.html.match(/<dt[^>]*id="shared"/g) ?? []).length, 1);
    assert.equal((result.html.match(/href="#shared" data-type="biblioref"/g) ?? []).length, 2);
    assert.equal((result.html.match(/href="#shared" data-type="xref"/g) ?? []).length, 1);
    assert.match(result.html, /The retained definition\./);
    assert.doesNotMatch(result.html, /The duplicate definition\./);
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => diagnostic.code),
        ["BIBLIO_DUPLICATE_KEY"],
    );
});

test("keys are case-sensitive", () => {
    assert.deepEqual(codes(`${BIB}@Knuth\n:   A.\n\n@knuth\n:   B.\n`), []);
});

test("a bibliography section without entries is BIBLIO_EMPTY (warning), located at the section", () => {
    const empty = run('{data-type="bibliography"}\n# References\n');
    assert.deepEqual(
        empty.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.start.line]),
        [["BIBLIO_EMPTY", "warning", 1]],
    );
    assert.deepEqual(codes(`${BIB}Only a paragraph.\n`), ["BIBLIO_EMPTY"]);
    assert.deepEqual(codes(`${BIB}plain\n:   Not a key.\n`), ["BIBLIO_INVALID_KEY", "BIBLIO_EMPTY"]);
});

test("a citation resolves to a key of any bibliography section", () => {
    const text = "# Chapter\n\nSee [@a] and [@b].\n";
    assert.deepEqual(codes(text, `${BIB}@a\n:   A.\n`, '{data-type="bibliography"}\n# More\n\n@b\n:   B.\n'), []);
});

test("an unknown citation key is BIBLIO_REFERENCE_NOT_FOUND at the citation", () => {
    const { diagnostics } = run(`# Chapter\n\nSee [@nope] here.\n`, `${BIB}@a\n:   A.\n`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.source]),
        [["BIBLIO_REFERENCE_NOT_FOUND", "error", "s1.md"]],
    );
    assert.match(diagnostics[0]?.message ?? "", /nope/);
    assert.deepEqual([diagnostics[0]?.location?.start.line, diagnostics[0]?.location?.start.column], [3, 5]);
});

test("citations are checked wherever inline content occurs, including bibliography descriptions", () => {
    const text = `# T\n\n| [@x1] |\n| - |\n| [@x2] |\n\n> [@x3]\n\n!!! note "[@x4]"\n\n    [@x5]\n`;
    const diagnostics = run(`${BIB}@a\n:   See [@x6].\n`, text).diagnostics;
    assert.deepEqual(
        diagnostics.map((diagnostic) => /x\d/.exec(diagnostic.message)?.[0]),
        ["x6", "x1", "x2", "x3", "x4", "x5"],
    );
});

test("without a bibliography section every citation is unresolved", () => {
    assert.deepEqual(codes("# T\n\n[@a] [@b]\n"), ["BIBLIO_REFERENCE_NOT_FOUND", "BIBLIO_REFERENCE_NOT_FOUND"]);
});

test("citations are case-sensitive", () => {
    assert.deepEqual(codes(`# T\n\n[@Knuth]\n`, `${BIB}@knuth\n:   K.\n`), ["BIBLIO_REFERENCE_NOT_FOUND"]);
});

test("key problems are reported before citation problems", () => {
    const { diagnostics } = run(`# T\n\n[@missing]\n`, `${BIB}@a\n:   A.\n\n@a\n:   B.\n`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        ["BIBLIO_DUPLICATE_KEY", "BIBLIO_REFERENCE_NOT_FOUND"],
    );
});
