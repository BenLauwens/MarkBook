import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, parse, render } from "../src/index.js";

const HEAD = '<body data-type="article">\n<section data-type="chapter" id="t">\n<h1>T</h1>\n';
const TAIL = "</section>\n</body>\n";

/** Compiles `# T` followed by the given Markdown and returns the HTML inside the chapter. */
function inner(markdown: string, prettyPrint = false): string {
    const { html } = compile({ sources: [{ name: "a.md", content: `# T\n\n${markdown}\n` }], prettyPrint });
    if (prettyPrint) {
        const head = '<body data-type="article">\n  <section data-type="chapter" id="t">\n    <h1>T</h1>\n';
        const tail = "  </section>\n</body>\n";
        assert.ok(html.startsWith(head) && html.endsWith(tail), html);
        return html.slice(head.length, html.length - tail.length);
    }
    assert.ok(html.startsWith(HEAD) && html.endsWith(TAIL), html);
    return html.slice(HEAD.length, html.length - TAIL.length);
}

test("a single source renders an article with one chapter", () => {
    const { html } = compile({ sources: [{ name: "a.md", content: "# Intro\n\nHello\n" }] });
    assert.equal(
        html,
        '<body data-type="article">\n<section data-type="chapter" id="intro">\n<h1>Intro</h1>\n<p>Hello</p>\n</section>\n</body>\n',
    );
});

test("several sources render a book", () => {
    const { html } = compile({
        sources: [
            { name: "a.md", content: "# A\n" },
            { name: "b.md", content: '{data-type="appendix"}\n# B\n' },
        ],
    });
    assert.equal(
        html,
        '<body data-type="book">\n<section data-type="chapter" id="a">\n<h1>A</h1>\n</section>\n<section data-type="appendix" id="b">\n<h1>B</h1>\n</section>\n</body>\n',
    );
});

test("parts wrap their sections", () => {
    const { html } = compile({
        sources: [
            { name: "a.md", content: '{part="Part I"}\n# A\n' },
            { name: "b.md", content: '{part="Part I"}\n# B\n' },
        ],
    });
    assert.equal(
        html,
        '<body data-type="book">\n<div data-type="part" id="part-i">\n<h1>Part I</h1>\n' +
            '<section data-type="chapter" id="a">\n<h1>A</h1>\n</section>\n' +
            '<section data-type="chapter" id="b">\n<h1>B</h1>\n</section>\n</div>\n</body>\n',
    );
});

test("nested sections use data-type sect1 to sect5 with an h1", () => {
    assert.equal(
        inner("## Two\n\n### Three\n\n###### Six"),
        '<section data-type="sect1" id="two">\n<h1>Two</h1>\n' +
            '<section data-type="sect2" id="three">\n<h1>Three</h1>\n' +
            '<section data-type="sect5" id="six">\n<h1>Six</h1>\n</section>\n</section>\n</section>\n',
    );
});

test("attributes are emitted as id, class, then named attributes in source order", () => {
    assert.equal(inner('{.a .b z="1" #p y="2"}\nText'), '<p id="p" class="a b" z="1" y="2">Text</p>\n');
});

test("attribute values are escaped", () => {
    assert.equal(inner("{title=\"a & <c> 'd'\"}\nText").includes("title=\"a &amp; &lt;c&gt; 'd'\""), true);
});

test("paragraph text is escaped", () => {
    assert.equal(inner("a & b < c > d"), "<p>a &amp; b &lt; c &gt; d</p>\n");
});

test("inline elements", () => {
    assert.equal(
        inner("*e* **s** `c` [l](https://example.org/?a=1&b=2) ![i](x.svg)"),
        '<p><em>e</em> <strong>s</strong> <code>c</code> <a href="https://example.org/?a=1&amp;b=2">l</a> <img src="x.svg" alt="i" /></p>\n',
    );
});

test("inline code is escaped", () => {
    assert.equal(inner("`a<b>&`"), "<p><code>a&lt;b&gt;&amp;</code></p>\n");
});

test("inline math", () => {
    assert.equal(inner("``E < mc^2``"), '<p><span class="math-tex" data-type="tex">\\(E &lt; mc^2\\)</span></p>\n');
});

test("inline HTML passes through unchanged", () => {
    assert.equal(inner('a <span class="x">b</span> c'), '<p>a <span class="x">b</span> c</p>\n');
});

test("block raw HTML passes through unchanged", () => {
    assert.equal(inner('<div class="x">\n<b>raw</b> & more\n</div>'), '<div class="x">\n<b>raw</b> & more\n</div>\n');
});

test("cross references, citations and footnote references", () => {
    const md = [
        "See [#fig-a], [@knuth84] and[^n].",
        "",
        "[^n]:",
        "",
        "    Note.",
        "",
        "{#fig-a}",
        "![Alt](a.svg)",
    ].join("\n");
    const { html } = compile({
        sources: [
            { name: "a.md", content: `# T\n\n${md}\n` },
            { name: "b.md", content: '{data-type="bibliography"}\n# Refs\n\n@knuth84\n:   Knuth.\n' },
        ],
    });
    assert.ok(html.includes('<a href="#fig-a" data-type="xref"></a>'), html);
    assert.ok(html.includes('<a href="#knuth84" data-type="biblioref">knuth84</a>'), html);
    assert.ok(html.includes('and<a href="#n" data-type="footnote"></a>.'), html);
    assert.ok(html.includes('<div data-type="footnote" id="n">\n<p>Note.</p>\n</div>'), html);
});

test("index terms get the generated id", () => {
    assert.equal(inner("a {Term} b"), '<p>a <span data-type="index-term" id="idx-1">Term</span> b</p>\n');
});

test("an admonition with and without a title", () => {
    assert.equal(
        inner('!!! note "Important"\n\n    Content.\n\n!!! warning\n\n    Careful.'),
        '<div data-type="note">\n<h5>Important</h5>\n<p>Content.</p>\n</div>\n<div data-type="warning">\n<p>Careful.</p>\n</div>\n',
    );
});

test("a sidebar admonition is a div unless it has the class aside", () => {
    assert.equal(inner("!!! sidebar\n\n    Side."), '<div data-type="sidebar">\n<p>Side.</p>\n</div>\n');
    assert.equal(
        inner('{.aside}\n!!! sidebar "Side"\n\n    Text.'),
        '<aside data-type="sidebar">\n<h5>Side</h5>\n<p>Text.</p>\n</aside>\n',
    );
});

test("an environment is always a div; the class aside is an ordinary class there", () => {
    assert.equal(
        inner('::: theorem "Law"\nText.\n:::'),
        '<div data-type="theorem">\n<h5>Law</h5>\n<p>Text.</p>\n</div>\n',
    );
    assert.equal(
        inner("{.aside .wide}\n::: remark\nText.\n:::"),
        '<div data-type="remark" class="aside wide">\n<p>Text.</p>\n</div>\n',
    );
});

test("blockquotes and epigraphs", () => {
    assert.equal(inner("> Quote"), "<blockquote>\n<p>Quote</p>\n</blockquote>\n");
    assert.equal(
        inner('{attribution="Au & thor"}\n> Quote'),
        '<blockquote data-type="epigraph">\n<p>Quote</p>\n<p data-type="attribution">Au &amp; thor</p>\n</blockquote>\n',
    );
});

test("tight lists do not wrap items in paragraphs", () => {
    assert.equal(inner("- a\n- b"), "<ul>\n<li>a</li>\n<li>b</li>\n</ul>\n");
});

test("loose lists wrap items in paragraphs", () => {
    assert.equal(inner("- a\n\n- b"), "<ul>\n<li>\n<p>a</p>\n</li>\n<li>\n<p>b</p>\n</li>\n</ul>\n");
});

test("ordered lists write start only when it is not 1", () => {
    assert.equal(inner("1. a"), "<ol>\n<li>a</li>\n</ol>\n");
    assert.equal(inner("3. a"), '<ol start="3">\n<li>a</li>\n</ol>\n');
});

test("a tight item with a nested list", () => {
    assert.equal(inner("- a\n  - b"), "<ul>\n<li>a\n<ul>\n<li>b</li>\n</ul>\n</li>\n</ul>\n");
});

test("definition lists", () => {
    assert.equal(
        inner("Term one\nTerm two\n:   Definition *here*"),
        "<dl>\n<dt>Term one</dt>\n<dt>Term two</dt>\n<dd>Definition <em>here</em></dd>\n</dl>\n",
    );
});

test("figures with and without a caption", () => {
    assert.equal(
        inner('{title="Cap & tion"}\n![A "b"](a.svg)'),
        '<figure id="cap-tion">\n<img src="a.svg" alt="A &quot;b&quot;" />\n<figcaption>Cap &amp; tion</figcaption>\n</figure>\n',
    );
    assert.equal(inner("![Alt](a.svg)"), '<figure>\n<img src="a.svg" alt="Alt" />\n</figure>\n');
});

test("a table is always rendered inside a figure", () => {
    assert.equal(
        inner("| A | B | C | D |\n|:--|:-:|--:|---|\n| 1 | 2 | 3 | 4 |"),
        '<figure data-type="table">\n<table>\n<thead>\n<tr>\n<th class="left">A</th>\n<th class="center">B</th>\n<th class="right">C</th>\n<th>D</th>\n</tr>\n</thead>\n' +
            '<tbody>\n<tr>\n<td class="left">1</td>\n<td class="center">2</td>\n<td class="right">3</td>\n<td>4</td>\n</tr>\n</tbody>\n</table>\n</figure>\n',
    );
});

test("a titled table has a caption before the table; the attributes belong to the figure", () => {
    assert.equal(
        inner('{#tbl-a .wide title="Some *values*"}\n| A |\n|---|\n| 1 |'),
        '<figure data-type="table" id="tbl-a" class="wide">\n<figcaption>Some <em>values</em></figcaption>\n<table>\n' +
            "<thead>\n<tr>\n<th>A</th>\n</tr>\n</thead>\n<tbody>\n<tr>\n<td>1</td>\n</tr>\n</tbody>\n</table>\n</figure>\n",
    );
});

test("an explicit table id is emitted on the figure", () => {
    assert.ok(inner("{#tbl-a}\n| A |\n|---|\n| 1 |").startsWith('<figure data-type="table" id="tbl-a">\n<table>\n'));
});

test("program listings are escaped and keep their content exactly", () => {
    assert.equal(
        inner("```ts\nconst a = 1 < 2 && 3;\n  x\n```"),
        '<pre data-type="program-listing" data-code-language="ts">const a = 1 &lt; 2 &amp;&amp; 3;\n  x</pre>\n',
    );
    assert.equal(inner("```\nx\n```"), '<pre data-type="program-listing">x</pre>\n');
});

test("equations", () => {
    assert.equal(
        inner("{#einstein .big}\n```math\nE = mc^2 < 1\n```"),
        '<div data-type="equation" id="einstein" class="math-tex big">\n\\[\nE = mc^2 &lt; 1\n\\]\n</div>\n',
    );
});

test("a generated glossary", () => {
    const { html } = compile({
        sources: [{ name: "a.md", content: '{data-type="glossary"}\n# G\n\nZeta\n:   Last.\n\nAlpha\n:   First.\n' }],
    });
    assert.ok(
        html.includes(
            '<dl data-type="glossary">\n<dt data-type="glossterm">Alpha</dt>\n<dd data-type="glossdef">First.</dd>\n<dt data-type="glossterm">Zeta</dt>\n<dd data-type="glossdef">Last.</dd>\n</dl>',
        ),
        html,
    );
});

test("a generated bibliography", () => {
    const { html } = compile({
        sources: [{ name: "a.md", content: '{data-type="bibliography"}\n# R\n\n@knuth84\n:   Knuth *et al*.\n' }],
    });
    assert.ok(
        html.includes(
            '<dl data-type="bibliography">\n<dt data-type="biblioentry" id="knuth84">knuth84</dt>\n<dd data-type="bibliodescription">Knuth <em>et al</em>.</dd>\n</dl>',
        ),
        html,
    );
});

test("a generated index", () => {
    const { html } = compile({
        sources: [
            {
                name: "a.md",
                content: "# A\n\n{Zed} and {Alpha & Co} and {Zed}.\n",
            },
            { name: "b.md", content: '{data-type="index"}\n# I\n' },
        ],
    });
    assert.ok(
        html.includes(
            '<ol>\n<li data-type="index-term">Alpha &amp; Co<a href="#idx-2" data-type="index-locator"></a></li>\n' +
                '<li data-type="index-term">Zed<a href="#idx-1" data-type="index-locator"></a><a href="#idx-3" data-type="index-locator"></a></li>\n</ol>',
        ),
        html,
    );
});

test("a generated table of contents nests by level", () => {
    const { html } = compile({
        sources: [
            { name: "a.md", content: '{data-type="toc" toc-level="2"}\n# Contents\n' },
            { name: "b.md", content: "# One\n\n## Sub & sub\n" },
            { name: "c.md", content: "# Two\n" },
        ],
    });
    assert.ok(
        html.includes(
            '<nav data-type="toc">\n<ol>\n<li><a href="#one">One</a>\n<ol>\n<li><a href="#sub-sub">Sub &amp; sub</a></li>\n</ol>\n</li>\n<li><a href="#two">Two</a></li>\n</ol>\n</nav>',
        ),
        html,
    );
});

test("typography is applied to the output", () => {
    assert.equal(inner("a -- b"), "<p>a \u2013 b</p>\n");
});

test("pretty printing indents blocks by two spaces and leaves inline content alone", () => {
    assert.equal(
        inner("Para *x*\n\n- a\n- b\n\n```\n  keep\n```", true),
        "    <p>Para <em>x</em></p>\n    <ul>\n      <li>a</li>\n      <li>b</li>\n    </ul>\n" +
            '    <pre data-type="program-listing">  keep</pre>\n',
    );
});

test("pretty printing does not change the content, only whitespace between blocks", () => {
    const sources = [{ name: "a.md", content: "# T\n\nText\n\n> Quote\n\n| A |\n|---|\n| 1 |\n" }];
    const plain = compile({ sources }).html;
    const pretty = compile({ sources, prettyPrint: true }).html;
    assert.notEqual(plain, pretty);
    assert.equal(pretty.replace(/\n\s*/g, "\n"), plain);
});

test("output ends with a newline and is deterministic", () => {
    const options = { sources: [{ name: "a.md", content: "# T\n\nText {x}\n" }] };
    const first = compile(options);
    assert.ok(first.html.endsWith("\n"));
    assert.deepEqual(compile(options), first);
});

test("parse returns the AST with parsed inline content and parse diagnostics", () => {
    const result = parse({ sources: [{ name: "a.md", content: "# T\n\nA *b*\n" }] });
    assert.deepEqual(Object.keys(result).sort(), ["ast", "diagnostics"]);
    assert.equal(result.ast.type, "document");
    const section = result.ast.children[0];
    assert.ok(section && section.type === "section");
    const paragraph = section.children[0];
    assert.ok(paragraph && paragraph.type === "paragraph");
    assert.deepEqual(
        paragraph.children.map((node) => node.type),
        ["text", "emphasis"],
    );
    assert.deepEqual(result.diagnostics, []);
});

test("parse does not synthesize: no generated ids", () => {
    const { ast } = parse({ sources: [{ name: "a.md", content: "# T\n" }] });
    assert.equal(ast.children[0]?.attributes?.id, undefined);
});

test("compile returns the AST, the HTML and the merged diagnostics", () => {
    const result = compile({ sources: [{ name: "a.md", content: "# T\n\n[#nope]\n" }] });
    assert.deepEqual(Object.keys(result).sort(), ["ast", "diagnostics", "html"]);
    assert.deepEqual(
        result.diagnostics.map((d) => d.code),
        ["XREF_NOT_FOUND"],
    );
    assert.ok(result.html.includes("<p>"));
});

test("the AST returned by compile is the parsed AST, not the synthesized one", () => {
    const result = compile({ sources: [{ name: "a.md", content: "# T\n" }] });
    assert.equal(result.ast.children[0]?.attributes?.id, undefined);
});

test("compile reports parser, validation and synthesis diagnostics ordered by location", () => {
    const content = "# T\n\n[#nope]\n\n{#a}\nOne\n\n{#a}\nTwo\n";
    const { diagnostics } = compile({ sources: [{ name: "a.md", content }] });
    assert.deepEqual(
        diagnostics.map((d) => [d.code, d.location?.start.line]),
        [
            ["XREF_NOT_FOUND", 3],
            ["ID_DUPLICATE", 9],
        ],
    );
});

test("diagnostics are ordered by source before location", () => {
    const { diagnostics } = compile({
        sources: [
            { name: "a.md", content: "# A\n\n{#a}\nOne\n\n{#a}\nTwo\n" },
            { name: "b.md", content: "# B\n\n[#nope]\n" },
        ],
    });
    assert.deepEqual(
        diagnostics.map((d) => d.code),
        ["ID_DUPLICATE", "XREF_NOT_FOUND"],
    );
});

test("info diagnostics are dropped unless reportInfo is set", () => {
    const sources = [{ name: "a.md", content: "# A\n\n## S\n\n## S\n" }];
    assert.deepEqual(compile({ sources }).diagnostics, []);
    const withInfo = compile({ sources, reportInfo: true });
    assert.deepEqual(
        withInfo.diagnostics.map((d) => [d.severity, d.code]),
        [["info", "AUTO_ID_GENERATED"]],
    );
});

test("a document with errors still produces HTML", () => {
    const result = compile({ sources: [{ name: "a.md", content: "# T\n\n[#nope] and `open\n" }] });
    assert.ok(result.diagnostics.some((d) => d.severity === "error"));
    assert.ok(result.html.startsWith("<body"));
});

test("render works on a copy and never modifies its input", () => {
    const { ast } = parse({ sources: [{ name: "a.md", content: "# T\n\nA {x} -- [^n]\n\n[^n]:\n\n    N.\n" }] });
    const before = structuredClone(ast);
    const first = render(ast);
    assert.deepEqual(ast, before);
    assert.deepEqual(render(ast), first);
});

test("render of a parsed AST equals the HTML of compile", () => {
    const sources = [
        { name: "a.md", content: "# T\n\nA {x} -- *b*\n" },
        { name: "b.md", content: '{data-type="index"}\n# I\n' },
    ];
    const { ast } = parse({ sources });
    const rendered = render(ast);
    const compiled = compile({ sources });
    assert.equal(rendered.html, compiled.html);
    assert.deepEqual(rendered.diagnostics, compiled.diagnostics);
});

test("render reports synthesis diagnostics but does not validate", () => {
    const { ast } = parse({ sources: [{ name: "a.md", content: "# T\n\n{#a}\nOne\n\n{#a}\nTwo\n\n[#nope]\n" }] });
    assert.deepEqual(
        render(ast).diagnostics.map((d) => d.code),
        ["XREF_NOT_FOUND"],
    );
});

test("render honours prettyPrint", () => {
    const { ast } = parse({ sources: [{ name: "a.md", content: "# T\n\nText\n" }] });
    assert.ok(render(ast, { prettyPrint: true }).html.includes('\n  <section data-type="chapter" id="t">\n'));
});

test("an escaped pipe in a table cell is a pipe, also inside code", () => {
    const html = inner("| `a \\| b` | c \\| d |\n|---|---|\n| 1 | 2 |");
    assert.ok(html.includes("<th><code>a | b</code></th>"), html);
    assert.ok(html.includes("<th>c | d</th>"), html);
});
