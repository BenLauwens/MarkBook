import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/index.js";

test("book outside sections move directly into matching level-1 sections", () => {
    const result = compile({
        sources: [
            {
                name: "chapter.md",
                content: [
                    "# Chapter One",
                    "",
                    "See [#chapter-references]. {ChapterTerm}",
                    "",
                    '{#chapter-references .outside data-type="bibliography"}',
                    "## Local References {LocalHeadingTerm}",
                    "",
                    "@chapter-source",
                    ":   A chapter source.",
                    "",
                    '{#chapter-glossary .outside data-type="glossary"}',
                    "## Local Glossary",
                    "",
                    "Chapter term",
                    ":   A term from this chapter.",
                    "",
                    '{#chapter-index .outside data-type="index"}',
                    "## Local Index",
                ].join("\n"),
            },
            {
                name: "references.md",
                content: '{data-type="bibliography"}\n# References\n\n@book-source\n:   A book source.\n',
            },
            { name: "glossary.md", content: '{data-type="glossary"}\n# Glossary\n' },
            { name: "index.md", content: '{data-type="index"}\n# Index\n' },
        ],
    });
    const { html } = result;
    assert.deepEqual(
        result.diagnostics.filter((diagnostic) => diagnostic.severity !== "info").map((diagnostic) => diagnostic.code),
        ["XREF_NOT_FOUND"],
    );

    for (const [type, id] of [
        ["bibliography", "chapter-references"],
        ["glossary", "chapter-glossary"],
        ["index", "chapter-index"],
    ]) {
        assert.doesNotMatch(html, new RegExp(` id="${id}"`), `${type} section attributes are discarded`);
    }
    assert.doesNotMatch(html, /<section data-type="(?:bibliography|glossary|index)"[^>]*>\n<h1>Chapter One<\/h1>/);
    assert.doesNotMatch(html, /Local (?:References|Glossary|Index)|LocalHeadingTerm|class="outside"/);
    assert.ok(html.includes('<dt data-type="biblioentry" id="chapter-source">chapter-source</dt>'));
    assert.ok(html.includes('<dt data-type="glossterm">Chapter term</dt>'));
    assert.ok(html.includes('<li data-type="index-term">ChapterTerm'));

    const chapterStart = html.indexOf('<section data-type="chapter"');
    const referencesStart = html.indexOf('<section data-type="bibliography"', chapterStart);
    const chapterHtml = html.slice(chapterStart, referencesStart);
    assert.doesNotMatch(chapterHtml, /<section data-type="(?:bibliography|glossary|index)"/);
});

test("outside sections create a matching level-1 destination when absent", () => {
    const result = compile({
        sources: [
            {
                name: "chapter.md",
                content:
                    '{data-type="chapter"}\n# Chapter\n\n{#custom-id .custom .outside data-type="bibliography"}\n## Chapter **Notes** {SectionTerm}\n\n@note\n:   A note.\n',
            },
            { name: "second.md", content: "# Second Chapter\n" },
        ],
    });
    assert.deepEqual(
        result.diagnostics.filter((diagnostic) => diagnostic.severity !== "info"),
        [],
    );
    assert.ok(
        result.html.includes(
            '<section data-type="bibliography" id="chapter-notes-sectionterm">\n<h1>Chapter Notes SectionTerm</h1>',
        ),
    );
    assert.doesNotMatch(result.html, /custom-id|class="custom"|data-type="index-term"/);
});

test("article outside sections remain in place and synthesize locally", () => {
    const result = compile({
        sources: [
            {
                name: "article.md",
                content: '# Article\n\n{.outside data-type="index"}\n## Index\n\nText {LocalTerm}.\n',
            },
        ],
    });
    assert.deepEqual(result.diagnostics, []);
    assert.ok(result.html.includes('<section data-type="index" id="index" class="outside">\n<h1>Index</h1>'));
    assert.ok(result.html.includes('<li data-type="index-term">LocalTerm'));
    assert.doesNotMatch(result.html, /data-type="sect1"/);
});

test("outside relocation does not duplicate index-term anchors from source headings", () => {
    const result = compile({
        sources: [
            {
                name: "chapter.md",
                content:
                    '# Chapter {ChapterTerm}\n\n{.outside data-type="glossary"}\n## Glossary\n\nTerm\n:   Meaning.\n',
            },
            { name: "second.md", content: "# Second Chapter\n" },
        ],
    });
    const ids = [...result.html.matchAll(/\sid="([^"]*)"/g)].map((match) => match[1]);
    assert.equal(new Set(ids).size, ids.length);
    assert.equal((result.html.match(/data-type="index-term"/g) ?? []).length, 1);
    assert.ok(result.html.includes('<h1>Chapter <span data-type="index-term"'));
});
