import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { compile } from "../src/index.js";

const directory = new URL("../../examples/book/", import.meta.url);
const sources = readdirSync(directory)
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((name) => ({ name, content: readFileSync(new URL(name, directory), "utf8") }));

const result = compile({ sources, reportInfo: true });
const { html } = result;

test("the example book compiles without warnings or errors", () => {
    assert.deepEqual(
        result.diagnostics.filter((d) => d.severity !== "info"),
        [],
    );
});

test("the example book renders a book with two parts and every top-level section type", () => {
    assert.ok(html.startsWith('<body data-type="book">\n'));
    assert.equal(html.match(/<div data-type="part"/g)?.length, 2);
    for (const type of [
        "halftitlepage",
        "titlepage",
        "copyright-page",
        "dedication",
        "toc",
        "preface",
        "foreword",
        "introduction",
        "chapter",
        "appendix",
        "bibliography",
        "glossary",
        "index",
        "acknowledgments",
        "afterword",
        "conclusion",
        "colophon",
    ]) {
        assert.ok(html.includes(`<section data-type="${type}"`), `section ${type}`);
    }
});

test("the example book contains the generated structures", () => {
    for (const marker of [
        '<nav data-type="toc">',
        '<dl data-type="bibliography">',
        '<dl data-type="glossary">',
        'data-type="index-locator"',
        '<div data-type="equation"',
        '<div data-type="footnote"',
        "<table",
        "<figure",
        '<pre data-type="program-listing"',
        '<blockquote data-type="epigraph">',
        '<aside data-type="info">',
    ]) {
        assert.ok(html.includes(marker), marker);
    }
});

test("the reference book demonstrates the cover, highlighted languages and Mermaid figures", () => {
    assert.match(html, /data-type="titlepage"[^>]*data-course="ES123"/);
    for (const language of ["c", "julia", "matlab", "python"]) {
        assert.ok(html.includes(`data-code-language="${language}"`), language);
    }
    assert.match(html, /<figure id="fig-flow" class="inline">\s*<pre data-type="mermaid">/);
    assert.match(html, /<aside data-type="example" class="wide">[\s\S]*?data-code-language="python"/);
});

test("outside synthesis content is placed directly in matching level-1 sections", () => {
    for (const [type, id] of [
        ["bibliography", "outside-references"],
        ["glossary", "outside-glossary"],
        ["index", "outside-index"],
    ]) {
        assert.doesNotMatch(html, new RegExp(` id="${id}"`), `${type} heading attributes are discarded`);
    }
    assert.doesNotMatch(
        html,
        /<section data-type="(?:bibliography|glossary|index)"[^>]*>\n<h1>Generated Content<\/h1>/,
    );
    assert.ok(html.includes('<dt data-type="biblioentry" id="markbook-source">markbook-source</dt>'));
    assert.ok(html.includes('<dt data-type="glossterm">Outside section</dt>'));
    assert.ok(html.includes('<li data-type="index-term">Outside sections'));
});

test("ids are unique and every internal link resolves", () => {
    const ids = [...html.matchAll(/\sid="([^"]*)"/g)].map((m) => m[1] as string);
    assert.equal(new Set(ids).size, ids.length, "duplicate ids");
    const known = new Set(ids);
    const links = [...html.matchAll(/\shref="#([^"]*)"/g)].map((m) => m[1] as string);
    assert.ok(links.length > 0);
    for (const link of links) assert.ok(known.has(link), `dangling link #${link}`);
});

test("the output has no leftovers of the pipeline", () => {
    assert.ok(!html.includes("undefined"));
    assert.ok(!html.includes("[object"));
    assert.ok(html.endsWith("</body>\n"));
});

test("typography is applied to text but not to escapes, code and math", () => {
    assert.ok(html.includes("an ellipsis\u2026 an en dash for ranges 10\u201320, an em dash\u2014like this\u2014and"));
    assert.ok(html.includes("\u201Ccurly\u201D quotes with it\u2019s apostrophes"));
    assert.ok(html.includes("<code>&quot;a&quot; -- b...</code>".replace(/&quot;/g, '"')));
    assert.ok(html.includes("\\(a -- b...\\)"));
    assert.ok(html.includes("\\... stays three dots".slice(1)));
});

test("compiling twice gives identical results", () => {
    assert.deepEqual(compile({ sources, reportInfo: true }), result);
});

test("pretty printing leaves the content unchanged", () => {
    const pretty = compile({ sources, prettyPrint: true }).html;
    const strip = (value: string): string =>
        value
            .replace(/<pre[\s\S]*?<\/pre>/g, "<pre/>")
            .replace(/\\\[[\s\S]*?\\\]/g, "")
            .replace(/>\s+</g, "><")
            .replace(/\n\s*/g, "\n");
    assert.equal(strip(pretty), strip(html));
});

test("the project documentation compiles as part III of the example book", () => {
    const docs = new URL("../../docs/", import.meta.url);
    const documentation = readdirSync(docs)
        .filter((file) => file.endsWith(".md"))
        .sort()
        .map((name, index) => {
            const content = readFileSync(new URL(name, docs), "utf8");
            return { name: `15-docs-${name}`, content: index === 0 ? `{part="Part III"}\n${content}` : content };
        });
    const combined = compile({
        sources: [...sources, ...documentation].sort((a, b) => (a.name < b.name ? -1 : 1)),
    });
    assert.deepEqual(combined.diagnostics, []);
    assert.equal(combined.html.match(/<div data-type="part"/g)?.length, 3);
});
