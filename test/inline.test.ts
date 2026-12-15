import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { compileInline } from "../src/index.js";
import type { Diagnostic } from "../src/types.js";

// Step 6: the inline parser (docs/language.md, "Inline parsing"). It turns the lines of one block into inline
// nodes. It is plugged into the block parser through the `parseInline` option; `parse` is wired in Step 10.

interface Node {
    type: string;
    children?: Node[];
    value?: string;
    location?: { start: { line: number; offset: number }; end: { line: number; offset: number } };
    [key: string]: unknown;
}

const run = (text: string) => {
    const [source] = collectSources({ sources: [{ name: "a.md", content: text }] });
    if (!source) throw new Error("no source");
    const parts: { start: number; end: number }[] = [];
    let start = 0;
    for (const line of text.split("\n")) {
        parts.push({ start, end: start + line.length });
        start += line.length + 1;
    }
    const diagnostics: Diagnostic[] = [];
    const nodes = parseInline({ source, parts }, diagnostics) as unknown as Node[];
    return { nodes, diagnostics };
};

const strip = (value: unknown): unknown =>
    Array.isArray(value)
        ? value.map(strip)
        : value && typeof value === "object"
          ? Object.fromEntries(
                Object.entries(value)
                    .filter(([key]) => key !== "location")
                    .map(([key, item]) => [key, strip(item)]),
            )
          : value;

const inline = (text: string) => strip(run(text).nodes);
const t = (value: string) => ({ type: "text", value });
const em = (...children: unknown[]) => ({ type: "emphasis", children });
const strong = (...children: unknown[]) => ({ type: "strong", children });
const range = (node: Node | undefined) => [node?.location?.start.offset, node?.location?.end.offset];

test("inline compilation renders caption styling and math without block wrappers", () => {
    const { html, diagnostics } = compileInline({
        sources: [
            { name: "caption", content: "*Emphasis*, **bold**, `code`, ``x^2`` and [a link](https://example.org)." },
        ],
    });
    assert.deepEqual(diagnostics, []);
    assert.match(html, /<em>Emphasis<\/em>, <strong>bold<\/strong>, <code>code<\/code>/);
    assert.match(html, /<span class="math-tex" data-type="tex">\\\(x\^2\\\)<\/span>/);
    assert.match(html, /<a href="https:\/\/example\.org">a link<\/a>/);
    assert.doesNotMatch(html, /<p>|<body>|<section>/);
    const literal = compileInline({ sources: [{ name: "caption", content: "# Heading\n\n- item" }] });
    assert.equal(literal.html, "# Heading\n\n- item");
});

test("inline compilation preserves diagnostics and isolates prefixed links between calls", () => {
    const source = { name: "caption", content: "[target](#item) ![inline image](image.svg)" };
    const first = compileInline({ sources: [source], idPrefix: "caption-" });
    assert.match(first.html, /href="#caption-item"/);
    assert.ok(first.diagnostics.some((diagnostic) => diagnostic.severity === "error"));
    const second = compileInline({ sources: [{ name: "caption", content: "[target](#item)" }] });
    assert.equal(second.html, '<a href="#item">target</a>');
    assert.deepEqual(second.diagnostics, []);
    assert.equal(compileInline({ sources: [{ name: "caption", content: "" }] }).html, "");
    assert.throws(() => compileInline({ sources: [source, { ...source, name: "other" }] }), RangeError);
});

test("plain text is one text node and empty input gives nothing", () => {
    assert.deepEqual(inline("hello world"), [t("hello world")]);
    assert.deepEqual(inline(""), []);
    assert.deepEqual(inline("a\nb"), [t("a\nb")]);
});

test("emphasis and strong emphasis", () => {
    assert.deepEqual(inline("a *b* c"), [t("a "), em(t("b")), t(" c")]);
    assert.deepEqual(inline("a _b_ c"), [t("a "), em(t("b")), t(" c")]);
    assert.deepEqual(inline("a **b** c"), [t("a "), strong(t("b")), t(" c")]);
    assert.deepEqual(inline("a __b__ c"), [t("a "), strong(t("b")), t(" c")]);
});

test("emphasis nests and may span lines", () => {
    assert.deepEqual(inline("*a **b** c*"), [em(t("a "), strong(t("b")), t(" c"))]);
    assert.deepEqual(inline("**a *b* c**"), [strong(t("a "), em(t("b")), t(" c"))]);
    assert.deepEqual(inline("***x***"), [em(strong(t("x")))]);
    assert.deepEqual(inline("*a\nb*"), [em(t("a\nb"))]);
});

test("delimiters need a non-whitespace neighbour inside and stay text otherwise", () => {
    assert.deepEqual(inline("a * b * c"), [t("a * b * c")]);
    assert.deepEqual(inline("2 * 3 * 4"), [t("2 * 3 * 4")]);
    assert.deepEqual(inline("*a"), [t("*a")]);
    assert.deepEqual(inline("a**"), [t("a**")]);
    assert.deepEqual(inline("**"), [t("**")]);
    assert.deepEqual(inline("**a*"), [t("*"), em(t("a"))]);
});

test("underscores do not emphasize inside a word but asterisks do", () => {
    assert.deepEqual(inline("snake_case_name"), [t("snake_case_name")]);
    assert.deepEqual(inline("a__b__c"), [t("a__b__c")]);
    assert.deepEqual(inline("un*frigging*believable"), [t("un"), em(t("frigging")), t("believable")]);
});

test("different delimiter kinds do not close each other", () => {
    assert.deepEqual(inline("*a_"), [t("*a_")]);
    assert.deepEqual(inline("_a*"), [t("_a*")]);
    assert.deepEqual(inline("*a _b_ c*"), [em(t("a "), em(t("b")), t(" c"))]);
});

test("code spans keep their content verbatim", () => {
    assert.deepEqual(inline("a `b *c* [d]` e"), [t("a "), { type: "inlineCode", value: "b *c* [d]" }, t(" e")]);
    assert.deepEqual(inline("` a `"), [{ type: "inlineCode", value: " a " }]);
    assert.deepEqual(inline("`a\\`b`"), [{ type: "inlineCode", value: "a`b" }]);
    assert.deepEqual(inline("`a\\*b\\\\`"), [{ type: "inlineCode", value: "a\\*b\\\\" }]);
    assert.deepEqual(inline("`a\nb`"), [{ type: "inlineCode", value: "a\nb" }]);
});

test("inline mathematics keeps its content verbatim", () => {
    assert.deepEqual(inline("a ``E = mc^2`` b"), [t("a "), { type: "inlineMath", tex: "E = mc^2" }, t(" b")]);
    assert.deepEqual(inline("``a_b * c`d``"), [{ type: "inlineMath", tex: "a_b * c`d" }]);
    assert.deepEqual(inline("`` x ``"), [{ type: "inlineMath", tex: " x " }]);
});

test("a run of three or more backticks is plain text", () => {
    assert.deepEqual(inline("```a```"), [t("```a```")]);
});

test("literal nodes protect their content from every other rule", () => {
    assert.deepEqual(inline("*a `b*` c*"), [em(t("a "), { type: "inlineCode", value: "b*" }, t(" c"))]);
    assert.deepEqual(inline("`[#x]` ``[@k]`` `{t}` `<b>`"), [
        { type: "inlineCode", value: "[#x]" },
        t(" "),
        { type: "inlineMath", tex: "[@k]" },
        t(" "),
        { type: "inlineCode", value: "{t}" },
        t(" "),
        { type: "inlineCode", value: "<b>" },
    ]);
});

test("unterminated code and math stay text and are reported at the opening run", () => {
    const code = run("a `b c");
    assert.deepEqual(strip(code.nodes), [t("a `b c")]);
    assert.deepEqual(
        code.diagnostics.map((diagnostic) => diagnostic.code),
        ["PARSE_UNTERMINATED_INLINE_CODE"],
    );
    assert.deepEqual([code.diagnostics[0]?.location?.start.offset, code.diagnostics[0]?.location?.end.offset], [2, 3]);

    const math = run("a ``b c");
    assert.deepEqual(strip(math.nodes), [t("a ``b c")]);
    assert.deepEqual(
        math.diagnostics.map((diagnostic) => diagnostic.code),
        ["PARSE_UNTERMINATED_INLINE_MATH"],
    );
    assert.deepEqual([math.diagnostics[0]?.location?.start.offset, math.diagnostics[0]?.location?.end.offset], [2, 4]);
});

test("text after an unterminated code opener is still parsed", () => {
    const { nodes, diagnostics } = run("`a *b*");
    assert.deepEqual(strip(nodes), [t("`a "), em(t("b"))]);
    assert.equal(diagnostics.length, 1);
});

test("links parse their label", () => {
    assert.deepEqual(inline("[a *b*](https://example.org/x?y=1)"), [
        { type: "link", href: "https://example.org/x?y=1", children: [t("a "), em(t("b"))] },
    ]);
    assert.deepEqual(inline("see [a](#sec) now"), [
        t("see "),
        { type: "link", href: "#sec", children: [t("a")] },
        t(" now"),
    ]);
    assert.deepEqual(inline("[`c`](u)"), [{ type: "link", href: "u", children: [{ type: "inlineCode", value: "c" }] }]);
});

test("malformed links stay text", () => {
    assert.deepEqual(inline("[a](b c)"), [t("[a](b c)")]);
    assert.deepEqual(inline("[a]()"), [t("[a]()")]);
    assert.deepEqual(inline("[a](b"), [t("[a](b")]);
    assert.deepEqual(inline("[a] (b)"), [t("[a] (b)")]);
    assert.deepEqual(inline("[a]"), [t("[a]")]);
    assert.deepEqual(inline("see https://example.org"), [t("see https://example.org")]);
});

test("a link label contains no other link", () => {
    assert.deepEqual(inline("[a [b](c) d](e)"), [
        t("[a "),
        { type: "link", href: "c", children: [t("b")] },
        t(" d](e)"),
    ]);
});

test("images", () => {
    assert.deepEqual(inline("![a b](x.png)"), [{ type: "image", src: "x.png", alt: "a b" }]);
    assert.deepEqual(inline('![a](x.png "The title")'), [t('![a](x.png "The title")')]);
    assert.deepEqual(inline("![](x.png)"), [{ type: "image", src: "x.png", alt: "" }]);
    assert.deepEqual(inline("![a *b*](x.png)"), [{ type: "image", src: "x.png", alt: "a *b*" }]);
    assert.deepEqual(inline("![a](x y)"), [t("![a](x y)")]);
});

test("cross references, citations and footnote references", () => {
    assert.deepEqual(inline("see [#eq1] and [#sec:a.b-c_d]"), [
        t("see "),
        { type: "crossReference", target: "eq1" },
        t(" and "),
        { type: "crossReference", target: "sec:a.b-c_d" },
    ]);
    assert.deepEqual(inline("[@knuth84]"), [{ type: "citation", key: "knuth84" }]);
    assert.deepEqual(inline("note[^n1]."), [t("note"), { type: "footnoteReference", label: "n1" }, t(".")]);
});

test("invalid reference names and empty references stay text", () => {
    assert.deepEqual(inline("[#]"), [t("[#]")]);
    assert.deepEqual(inline("[@]"), [t("[@]")]);
    assert.deepEqual(inline("[^]"), [t("[^]")]);
    assert.deepEqual(inline("[#-a]"), [t("[#-a]")]);
    assert.deepEqual(inline("[#.a]"), [t("[#.a]")]);
    assert.deepEqual(inline("[#a b]"), [t("[#a b]")]);
});

test("a bracket pair followed by a parenthesis is a link even when its label looks like a reference", () => {
    assert.deepEqual(inline("[#a](u)"), [{ type: "link", href: "u", children: [t("#a")] }]);
    assert.deepEqual(inline("[@k](u)"), [{ type: "link", href: "u", children: [t("@k")] }]);
});

test("names are Unicode and may start with a digit", () => {
    assert.deepEqual(inline("[#2024-report] [#größe-maß] [@été]"), [
        { type: "crossReference", target: "2024-report" },
        t(" "),
        { type: "crossReference", target: "größe-maß" },
        t(" "),
        { type: "citation", key: "été" },
    ]);
});

test("index terms", () => {
    assert.deepEqual(inline("the {HTMLBook} format"), [
        t("the "),
        { type: "indexTerm", term: "HTMLBook" },
        t(" format"),
    ]);
    assert.deepEqual(inline("{ two words }"), [{ type: "indexTerm", term: "two words" }]);
    assert.deepEqual(inline("{a *b*}"), [{ type: "indexTerm", term: "a *b*" }]);
});

test("braces that are not index terms stay text", () => {
    assert.deepEqual(inline("{#id}"), [t("{#id}")]);
    assert.deepEqual(inline("{.class}"), [t("{.class}")]);
    assert.deepEqual(inline("{a=b}"), [t("{a=b}")]);
    assert.deepEqual(inline("{}"), [t("{}")]);
    assert.deepEqual(inline("{  }"), [t("{  }")]);
    assert.deepEqual(inline("{open"), [t("{open")]);
    assert.deepEqual(inline("{a\nb}"), [t("{a\nb}")]);
});

test("inline HTML is preserved exactly and its content is parsed", () => {
    assert.deepEqual(inline('a <span class="x">b *c*</span> d'), [
        t("a "),
        { type: "inlineHtml", html: '<span class="x">' },
        t("b "),
        em(t("c")),
        { type: "inlineHtml", html: "</span>" },
        t(" d"),
    ]);
    assert.deepEqual(inline("a<br/>b <br> <!-- note *x* --> c"), [
        t("a"),
        { type: "inlineHtml", html: "<br/>" },
        t("b "),
        { type: "inlineHtml", html: "<br>" },
        t(" "),
        { type: "inlineHtml", html: "<!-- note *x* -->" },
        t(" c"),
    ]);
    assert.deepEqual(inline('<a href="*x*_y_">'), [{ type: "inlineHtml", html: '<a href="*x*_y_">' }]);
});

test("a less-than sign that is not a tag stays text", () => {
    assert.deepEqual(inline("a < b > c"), [t("a < b > c")]);
    assert.deepEqual(inline("1<2 and 3>2"), [t("1<2 and 3>2")]);
    assert.deepEqual(inline("<3 <"), [t("<3 <")]);
    assert.deepEqual(inline("<a"), [t("<a")]);
});

test("escapes remove the backslash and suppress the syntax", () => {
    assert.deepEqual(inline("\\*a\\* \\_b\\_ \\[c\\] \\{d\\} \\` \\\\ \\|"), [t("*a* _b_ [c] {d\\} ` \\ |")]);
    assert.deepEqual(inline("\\[#x]"), [t("[#x]")]);
    assert.deepEqual(inline("\\[a](b)"), [t("[a](b)")]);
    assert.deepEqual(inline("\\{t}"), [t("{t}")]);
    assert.deepEqual(inline("\\`a`"), [t("`a`")]);
    assert.deepEqual(inline("\\*a *b*"), [t("*a "), em(t("b"))]);
});

test("a hash is unescaped only at the start of a line", () => {
    assert.deepEqual(inline("\\# a"), [t("# a")]);
    assert.deepEqual(inline("a\n\\# b"), [t("a\n# b")]);
    assert.deepEqual(inline("a \\# b"), [t("a \\# b")]);
});

test("other backslashes are kept, including those that typography consumes later", () => {
    assert.deepEqual(inline("\\a \\... \\-- \\\" \\' \\"), [t("\\a \\... \\-- \\\" \\' \\")]);
    assert.deepEqual(inline("\\}"), [t("\\}")]);
});

test("an escaped delimiter is not an opener or closer", () => {
    assert.deepEqual(inline("*a\\*"), [t("*a*")]);
    assert.deepEqual(inline("*a\\**"), [em(t("a*"))]);
});

test("backslashes are not interpreted inside HTML or math", () => {
    assert.deepEqual(inline("``\\*a\\\\``"), [{ type: "inlineMath", tex: "\\*a\\\\" }]);
    assert.deepEqual(inline('<a title="\\*">'), [{ type: "inlineHtml", html: '<a title="\\*">' }]);
});

test("locations are exact source offsets", () => {
    const text = "a *b* `c` [d](e) ``f`` [#g] {h} <i> \\* j";
    const { nodes } = run(text);
    const spans = nodes.map((node) => [node.type, ...range(node)]);
    assert.deepEqual(spans, [
        ["text", 0, 2],
        ["emphasis", 2, 5],
        ["text", 5, 6],
        ["inlineCode", 6, 9],
        ["text", 9, 10],
        ["link", 10, 16],
        ["text", 16, 17],
        ["inlineMath", 17, 22],
        ["text", 22, 23],
        ["crossReference", 23, 27],
        ["text", 27, 28],
        ["indexTerm", 28, 31],
        ["text", 31, 32],
        ["inlineHtml", 32, 35],
        ["text", 35, 40],
    ]);
    assert.deepEqual(range(nodes[1]?.children?.[0]), [3, 4]);
    assert.deepEqual(range(nodes[5]?.children?.[0]), [11, 12]);
});

test("a text node with an escape covers the whole escaped source", () => {
    const { nodes } = run("a\\*b");
    assert.deepEqual(strip(nodes), [t("a*b")]);
    assert.deepEqual(range(nodes[0]), [0, 4]);
});

test("locations map through the lines of a block", () => {
    const text = "ab\n  *cd\nef*";
    const [source] = collectSources({ sources: [{ name: "a.md", content: text }] });
    assert.ok(source);
    // The block parser trims leading whitespace of the lines it passes.
    const parts = [
        { start: 0, end: 2 },
        { start: 5, end: 8 },
        { start: 9, end: 12 },
    ];
    const nodes = parseInline({ source, parts }, []) as unknown as Node[];
    assert.deepEqual(strip(nodes), [t("ab\n"), em(t("cd\nef"))]);
    assert.deepEqual(range(nodes[0]), [0, 5]);
    assert.deepEqual(range(nodes[1]), [5, 12]);
    assert.deepEqual(range(nodes[1]?.children?.[0]), [6, 11]);
    assert.deepEqual(
        [nodes[1]?.location?.start, nodes[1]?.location?.end].map((position) => (position as { line: number }).line),
        [2, 3],
    );
});

test("nodes have canonical key order: type, own fields, location", () => {
    const [link] = run("[a](b)").nodes;
    assert.deepEqual(Object.keys(link ?? {}), ["type", "href", "children", "location"]);
    const [image] = run("![a](b)").nodes;
    assert.deepEqual(Object.keys(image ?? {}), ["type", "src", "alt", "location"]);
});

test("the parser is deterministic and never produces empty or adjacent text nodes", () => {
    const samples = [
        "a *b* **c** `d` ``e`` [f](g) [#h] [@i] [^j] {k} <l> \\* m",
        "*a **b *c* d** e*",
        "[a [b] c](d) [e]( f) ![g](h) {i",
        "``a `b",
        "_a_b_ __c__d__ ***e** f*",
    ];
    for (const sample of samples) {
        const first = run(sample);
        assert.deepEqual(first, run(sample));
        const check = (nodes: Node[]) => {
            nodes.forEach((node, i) => {
                if (node.type === "text") {
                    assert.notEqual(node.value, "");
                    assert.notEqual(nodes[i + 1]?.type, "text", sample);
                }
                if (node.children) check(node.children);
            });
        };
        check(first.nodes);
    }
});

test("fuzz: random input never throws and yields ordered, in-range locations", () => {
    let seed = 20260101;
    const random = (n: number) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % n;
    };
    const alphabet = [
        "*",
        "_",
        "`",
        "``",
        "[",
        "]",
        "(",
        ")",
        "{",
        "}",
        "<",
        ">",
        "!",
        "#",
        "@",
        "^",
        "\\",
        "\n",
        " ",
        "a",
        "b",
        "/",
        "=",
    ];
    for (let round = 0; round < 400; round++) {
        let text = "";
        for (let i = random(40); i > 0; i--) text += alphabet[random(alphabet.length)];
        const { nodes, diagnostics } = run(text);
        const check = (list: Node[], from: number, to: number) => {
            let previous = from;
            for (const node of list) {
                const [start, end] = range(node) as [number, number];
                assert.ok(start >= previous && end >= start && end <= to, `${JSON.stringify(text)} ${node.type}`);
                previous = end;
                if (node.children) check(node.children, start, end);
            }
        };
        check(nodes, 0, text.length);
        for (const diagnostic of diagnostics) assert.ok(diagnostic.location);
    }
});

test("the block parser uses the inline parser for every inline position", () => {
    const source = [
        "# A *title*",
        "",
        "A *paragraph* with `code`.",
        "",
        "![Alt](x.png)",
        "",
        "| H *1* | H2 |",
        "| ----- | -- |",
        "| a \\| b | `c` |",
        "",
        "Term *x*",
        ": Definition *y*",
        "",
        "> Quote",
        ">",
        "> Second *p*",
        "",
        '!!! note "A *warn*"',
        "",
        "    Body *z*",
        "",
    ].join("\n");
    const { document, diagnostics } = parseDocument(collectSources({ sources: [{ name: "a.md", content: source }] }), {
        parseInline,
    });
    assert.deepEqual(diagnostics, []);
    const section = strip(document.children[0]) as Node;
    assert.deepEqual(section.title, [t("A "), em(t("title"))]);
    const body = section.children as Node[];
    assert.deepEqual(body[0], {
        type: "paragraph",
        children: [t("A "), em(t("paragraph")), t(" with "), { type: "inlineCode", value: "code" }, t(".")],
    });
    const table = body.find((node) => node.type === "table") as Node;
    assert.deepEqual(table.header, [[t("H "), em(t("1"))], [t("H2")]]);
    assert.deepEqual(table.rows, [[[t("a | b")], [{ type: "inlineCode", value: "c" }]]]);
    const list = body.find((node) => node.type === "definitionList") as Node;
    assert.deepEqual(list.entries, [{ terms: [[t("Term "), em(t("x"))]], definition: [t("Definition "), em(t("y"))] }]);
    const admonition = body.find((node) => node.type === "admonition") as Node;
    assert.deepEqual(admonition.title, [t("A "), em(t("warn"))]);
});

test("inline diagnostics join the document diagnostics with exact locations", () => {
    const source = "# T\n\nfirst `open\n\nsecond ``open\n";
    const { diagnostics } = parseDocument(collectSources({ sources: [{ name: "a.md", content: source }] }), {
        parseInline,
    });
    assert.deepEqual(
        diagnostics.map((diagnostic) => [
            diagnostic.code,
            diagnostic.location?.start.offset,
            diagnostic.location?.end.offset,
        ]),
        [
            ["PARSE_UNTERMINATED_INLINE_CODE", 11, 12],
            ["PARSE_UNTERMINATED_INLINE_MATH", 25, 27],
        ],
    );
});

test("the example book parses with the inline parser and every inline node has a location", () => {
    const directory = new URL("../../examples/book/", import.meta.url);
    const names = readdirSync(directory)
        .filter((name) => name.endsWith(".md"))
        .sort();
    assert.ok(names.length > 10);
    const sources = names.map((name) => ({ name, content: readFileSync(new URL(name, directory), "utf8") }));
    const { document, diagnostics } = parseDocument(collectSources({ sources }), { parseInline });
    assert.deepEqual(
        diagnostics.filter((diagnostic) => diagnostic.code.startsWith("PARSE_UNTERMINATED_INLINE")),
        [],
    );
    const types = new Set<string>();
    const walk = (value: unknown) => {
        if (Array.isArray(value)) value.forEach(walk);
        else if (value && typeof value === "object") {
            const node = value as Node;
            if (typeof node.type === "string") {
                assert.ok(node.location, `${node.type} without location`);
                types.add(node.type);
            }
            Object.values(node).forEach(walk);
        }
    };
    walk(document);
    for (const type of [
        "emphasis",
        "strong",
        "inlineCode",
        "inlineMath",
        "link",
        "crossReference",
        "citation",
        "footnoteReference",
        "indexTerm",
    ]) {
        assert.ok(types.has(type), `example book lacks ${type}`);
    }
});
