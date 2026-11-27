import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { compile } from "../src/index.js";

const source = readFileSync(new URL("../../examples/article.md", import.meta.url), "utf8");
const result = compile({ sources: [{ name: "article.md", content: source }] });
const { html } = result;

test("the article example compiles without diagnostics", () => {
    assert.deepEqual(result.diagnostics, []);
});

test("the article example demonstrates unnumbered level-2 synthesis sections", () => {
    assert.ok(html.startsWith('<body data-type="article">\n'));
    for (const marker of [
        '<div data-type="abstract">',
        '<div data-type="equation" id="eq-mean" class="math-tex">',
        '<div data-type="theorem">',
        '<aside data-type="note">',
        '<figure data-type="table" id="tbl-observations">',
        '<pre data-type="program-listing" data-code-language="js">',
        '<a href="#knuth84" data-type="biblioref">knuth84</a>',
        '<section data-type="bibliography" id="references">',
        '<dl data-type="bibliography">',
        '<section data-type="glossary" id="glossary">',
        '<dl data-type="glossary">',
        '<section data-type="index" id="index">',
        "<ol>",
        '<li data-type="index-term">HTMLBook',
    ]) {
        assert.ok(html.includes(marker), marker);
    }
    assert.ok(html.indexOf("</pre>") < html.indexOf('<section data-type="bibliography"'));
    assert.ok(html.indexOf('<section data-type="glossary"') < html.indexOf('<section data-type="index"'));
});
