import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/index.js";

const source = `# Lecture

{data-type="toc" toc-level="4"}
## Contents

## Before

Visible {shared}.

## Earlier definitions {.hidden}

Hidden {hidden-only} and {shared}.

Hidden term
:   A hidden definition.

### Nested

Nested content.

## After

Reference [#earlier-definitions] and {visible}.

{data-type="glossary"}
## Glossary

Visible term
:   A visible definition.

{data-type="index"}
## Index
`;

const run = (print = false) => compile({ sources: [{ name: "lecture", content: source }], print });

test("hidden heading syntax retains section boundaries and screen content", () => {
    const result = run();
    assert.deepEqual(
        result.diagnostics.filter((item) => item.severity === "error"),
        [],
    );
    assert.match(result.html, /<section data-type="sect1" id="earlier-definitions" class="hidden">/);
    assert.match(result.html, /<h1>Earlier definitions<\/h1>/);
    assert.match(result.html, /Nested content/);
    assert.match(result.html, /href="#earlier-definitions" data-type="xref"/);
    assert.match(result.html, /<h1>After<\/h1>/);
    assert.doesNotMatch(result.html, /href="#earlier-definitions">Earlier definitions<\/a>/);
    assert.doesNotMatch(result.html, /href="#nested">Nested<\/a>/);
});

test("print omits hidden descendants and their contents, index locators and glossary terms", () => {
    const result = run(true);
    assert.deepEqual(
        result.diagnostics.filter((item) => item.severity === "error"),
        [],
    );
    assert.doesNotMatch(result.html, /Earlier definitions|Nested content|hidden-only|Hidden term|hidden definition/);
    assert.match(result.html, /Visible term/);
    assert.match(result.html, /Visible <span data-type="index-term" id="idx-1">shared<\/span>/);
    assert.match(result.html, /data-type="index-term">shared<a href="#idx-1"/);
    assert.doesNotMatch(result.html, /href="#idx-3" data-type="index-locator"/);
    assert.match(result.html, /\[#earlier-definitions\] \(omitted from print\)/);
    assert.match(result.html, /<h1>Before<\/h1>/);
    assert.match(result.html, /<h1>After<\/h1>/);
});

test("preceding attributes and inline .hidden combine without hiding non-section blocks", () => {
    const input = `# Title

{#custom .wide}
## Hidden {.hidden}

Hidden.

## Visible

{.hidden}
Visible paragraph.
`;
    const screen = compile({ sources: [{ name: "section", content: input }] });
    const print = compile({ sources: [{ name: "section", content: input }], print: true });
    assert.match(screen.html, /id="custom" class="wide hidden"/);
    assert.doesNotMatch(print.html, /<h1>Hidden<\/h1>|Hidden\./);
    assert.match(print.html, /<p class="hidden">Visible paragraph\.<\/p>/);
});

test("print removes hidden top-level sections and empty parts", () => {
    const result = compile({
        sources: [
            { name: "hidden", content: '{part="Part one" .hidden}\n# Hidden chapter\n\nHidden text.' },
            { name: "visible", content: "# Visible chapter\n\nVisible text." },
        ],
        print: true,
    });
    assert.doesNotMatch(result.html, /Hidden chapter|Hidden text|Part one/);
    assert.match(result.html, /Visible text/);
});

test("hidden sections work at every heading level, including a hidden ancestor", () => {
    for (let level = 1; level <= 6; level++) {
        const headings = Array.from({ length: level }, (_, index) => {
            const heading = `${"#".repeat(index + 1)} Level ${index + 1}`;
            return index + 1 === level ? `${heading} {.hidden}\n\nPrivate text.` : heading;
        });
        const result = compile({ sources: [{ name: `level-${level}`, content: headings.join("\n\n") }], print: true });
        assert.deepEqual(
            result.diagnostics.filter((item) => item.severity === "error"),
            [],
        );
        assert.doesNotMatch(result.html, /Private text/);
        if (level > 1) assert.match(result.html, /Level 1/);
    }
});

test("references to visible targets and hidden footnotes or citations remain meaningful in print", () => {
    const input = `# Chapter

See [#visible], [#secret], [@book] and [^private].

## Secret {.hidden}

{#secret}
### A hidden target

[^private]:

    Hidden note.

{data-type="bibliography"}
## References {.hidden}

@book
:   Author, A. A book.

{#visible}
## Visible
`;
    const result = compile({ sources: [{ name: "references", content: input }], print: true });
    assert.deepEqual(
        result.diagnostics.filter((item) => item.severity === "error"),
        [],
    );
    assert.match(result.html, /href="#visible" data-type="xref"/);
    for (const reference of ["[#secret]", "[@book]", "[^private]"])
        assert.ok(result.html.includes(`${reference} (omitted from print)`));
});

test("hidden outside sections stay in place and cannot receive visible outside content", () => {
    const sources = [
        {
            name: "chapter",
            content: `# Chapter

{.outside data-type="glossary"}
## Visible outside

Visible term
:   Visible definition.

{.outside .hidden data-type="bibliography"}
## Hidden outside

@secret
:   Hidden reference.
`,
        },
        {
            name: "hidden-glossary",
            content: `{.hidden data-type="glossary"}
# Hidden glossary

Hidden term
:   Hidden definition.
`,
        },
    ];
    const screen = compile({ sources });
    const print = compile({ sources, print: true });
    assert.match(screen.html, /Hidden reference/);
    assert.match(screen.html, /<dt data-type="glossterm">Visible term<\/dt>/);
    assert.doesNotMatch(print.html, /Hidden reference|Hidden definition|Hidden glossary/);
    assert.match(print.html, /<dt data-type="glossterm">Visible term<\/dt>/);
});

test("print fragments omit hidden targets without leaving broken references", () => {
    const result = compile({
        sources: [{ name: "fragment", content: "## Secret {.hidden}\n\nHidden text.\n\n## Visible\n\nSee [#secret]." }],
        fragment: true,
        print: true,
    });
    assert.doesNotMatch(result.html, /Hidden text|href="#secret"/);
    assert.match(result.html, /\[#secret\] \(omitted from print\)/);
});
