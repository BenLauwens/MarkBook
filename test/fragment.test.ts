import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, parse, render } from "../src/index.js";

const fragment = (content: string, extra: object = {}) =>
    compile({ sources: [{ name: "cell", content }], fragment: true, reportInfo: true, ...extra });

test("supporting sections render in fragments and complete documents", () => {
    for (const kind of ["instructions", "meta-data", "slides"]) {
        const content = `{data-type="${kind}"}\n# Supporting material\n`;
        for (const result of [fragment(content), compile({ sources: [{ name: "support", content }] })]) {
            assert.deepEqual(result.diagnostics, []);
            assert.match(result.html, new RegExp(`<section data-type="${kind}"`));
        }
    }
});

test("a slides source is an article without dedicated slide layout", () => {
    const result = compile({
        sources: [
            { name: "slides", content: '{data-type="slides"}\n# A lesson\n\n## Introduction\n\nArticle text.\n' },
        ],
    });
    assert.deepEqual(result.diagnostics, []);
    assert.equal(result.ast.mode, "article");
    assert.match(result.html, /<body data-type="article">/);
    assert.match(result.html, /<section data-type="slides" id="a-lesson">/);
    assert.match(result.html, /<section data-type="sect1" id="introduction">/);
    assert.match(result.html, /<p>Article text\.<\/p>/);
});

test("a fragment has no body and no wrapper", () => {
    const result = fragment("Hello *world*.\n\nSecond.\n");
    assert.equal(result.html, "<p>Hello <em>world</em>.</p>\n<p>Second.</p>\n");
    assert.equal(result.ast.mode, "fragment");
    assert.deepEqual(result.diagnostics, []);
});

test("an empty fragment renders nothing", () => {
    assert.equal(fragment("").html, "");
});

test("content may precede the first heading and headings need not start at level 1", () => {
    const { html, diagnostics } = fragment("Intro\n\n### Deep\n\ntext\n");
    assert.equal(html, '<p>Intro</p>\n<section data-type="sect2" id="deep">\n<h1>Deep</h1>\n<p>text</p>\n</section>\n');
    assert.deepEqual(diagnostics, []);
});

test("several level-1 headings are allowed; a later level skip is still reported", () => {
    const ok = fragment("# A\n\n# B\n");
    assert.equal(
        ok.html,
        '<section data-type="chapter" id="a">\n<h1>A</h1>\n</section>\n<section data-type="chapter" id="b">\n<h1>B</h1>\n</section>\n',
    );
    assert.deepEqual(ok.diagnostics, []);
    const skip = fragment("## A\n\n#### B\n");
    assert.deepEqual(
        skip.diagnostics.map((d) => d.code),
        ["SECTION_LEVEL_SKIP"],
    );
});

test("the part attribute does not create a part in a fragment", () => {
    const { html } = fragment('{part="Part I"}\n# A\n');
    assert.ok(!html.includes('data-type="part"'), html);
});

test("generated sections are rendered as authored and their diagnostics are not reported", () => {
    const { html, diagnostics } = fragment('{data-type="index"}\n# Index\n\n{data-type="toc"}\n# Contents\n');
    assert.ok(!html.includes("<ol>") && !html.includes("<nav"), html);
    assert.deepEqual(diagnostics, []);
});

test("references outside the fragment are info diagnostics and still render as links", () => {
    const { html, diagnostics } = fragment("See [#elsewhere] and [@knuth84].\n");
    assert.ok(html.includes('<a href="#elsewhere" data-type="xref"></a>'), html);
    assert.ok(html.includes('<a href="#knuth84" data-type="biblioref">knuth84</a>'), html);
    assert.deepEqual(
        diagnostics.map((d) => [d.code, d.severity]),
        [
            ["XREF_NOT_FOUND", "info"],
            ["BIBLIO_REFERENCE_NOT_FOUND", "info"],
        ],
    );
    assert.deepEqual(fragment("See [#elsewhere].\n", { reportInfo: false }).diagnostics, []);
});

test("footnotes are local and keep their diagnostics", () => {
    const { diagnostics } = fragment("Text[^a].\n");
    assert.deepEqual(
        diagnostics.map((d) => [d.code, d.severity]),
        [["FOOTNOTE_MISSING_DEFINITION", "error"]],
    );
});

test("idPrefix prefixes IDs and internal links but never the AST or the diagnostics", () => {
    const content =
        "# Title\n\nSee [#title], [here](#title), [out](https://x.org), a note[^n] and {term}.\n\n[^n]:\n\n    Note.\n";
    const plain = fragment(content);
    const { html, ast, diagnostics } = fragment(content, { idPrefix: "c1-" });
    assert.ok(html.includes('<section data-type="chapter" id="c1-title">'), html);
    assert.ok(html.includes('<a href="#c1-title" data-type="xref"></a>'), html);
    assert.ok(html.includes('<a href="#c1-title">here</a>'), html);
    assert.ok(html.includes('<a href="https://x.org">out</a>'), html);
    assert.ok(html.includes('<a href="#c1-n" data-type="footnote"></a>'), html);
    assert.ok(html.includes('<div data-type="footnote" id="c1-n">'), html);
    assert.deepEqual(ast, plain.ast);
    assert.deepEqual(diagnostics, plain.diagnostics);
    assert.equal(html.replaceAll("c1-", ""), plain.html);
});

test("idPrefix also prefixes index term anchors", () => {
    const { html } = fragment("A {term}.\n", { idPrefix: "p-" });
    assert.ok(/id="p-idx-1"/.test(html), html);
});

test("a fragment needs exactly one source", () => {
    assert.throws(
        () =>
            compile({
                sources: [
                    { name: "a", content: "a" },
                    { name: "b", content: "b" },
                ],
                fragment: true,
            }),
        RangeError,
    );
    assert.throws(() => parse({ sources: [{ name: "a", content: "a" }], fragment: "yes" as never }), TypeError);
});

test("idPrefix requires a fragment and a valid name", () => {
    assert.throws(() => compile({ sources: [{ name: "a", content: "# A" }], idPrefix: "x-" }), RangeError);
    assert.throws(() => fragment("a", { idPrefix: "-x" }), RangeError);
    assert.throws(() => fragment("a", { idPrefix: "" }), RangeError);
    assert.throws(() => fragment("a", { idPrefix: 3 }), TypeError);
});

test("render takes the mode from the AST and leaves no state behind", () => {
    const { ast } = fragment("# A\n\ntext\n");
    assert.equal(render(ast, { idPrefix: "z-" }).html.includes('id="z-a"'), true);
    assert.equal(render(ast).html.includes('id="a"'), true);
});

test("a fragment renders the same blocks as a document", () => {
    const body = "A *b* `c`.\n\n- one\n- two\n\n    $$x$$\n";
    const doc = compile({ sources: [{ name: "a", content: `# T\n\n${body}` }] }).html;
    const frag = fragment(body).html;
    assert.ok(doc.includes(frag), `${doc}\n---\n${frag}`);
});
