import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { validate } from "../src/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { RESERVED_KINDS, validateDocument } from "../src/validate/index.js";

// Step 7: structural validation (docs/language.md, "Validation"). `validateDocument` is the pure function behind the
// public `validate`. It checks identifiers, TOC levels, the content model, list depth and inline-only content on
// the AST that the parser produced; references and the like belong to synthesis (Step 8).

const documentOf = (...contents: string[]) =>
    parseDocument(collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }), {
        parseInline,
    }).document;

const run = (...contents: string[]) => validateDocument(documentOf(...contents));
const codes = (...contents: string[]) => run(...contents).map((diagnostic) => diagnostic.code);
const body = (markdown: string) => `# T\n\n${markdown}\n`;
const bodyCodes = (markdown: string) => codes(body(markdown));

test("a valid document has no diagnostics", () => {
    assert.deepEqual(codes("# A\n\nText.\n\n## B\n\nMore.\n"), []);
    assert.deepEqual(run(body("")), []);
});

test("structural HTMLBook kinds are rejected for both environments and admonitions", () => {
    for (const kind of RESERVED_KINDS) {
        for (const [source, code] of [
            [`::: ${kind}\nBody.\n:::`, "ENVIRONMENT_RESERVED_KIND"],
            [`!!! ${kind}\n\n    Body.`, "ADMONITION_RESERVED_KIND"],
        ] as const) {
            const diagnostics = run(body(source));
            assert.deepEqual(
                diagnostics.map((item) => item.code),
                [code],
                `${kind}: ${source}`,
            );
            assert.equal(diagnostics[0]?.severity, "error");
            assert.equal(diagnostics[0]?.location?.start.line, 3);
            assert.ok(diagnostics[0]?.message.includes(kind));
        }
    }
    for (const kind of ["abstract", "theorem", "proof", "template", "custom-kind", "note"]) {
        assert.deepEqual(bodyCodes(`::: ${kind}\nBody.\n:::`), []);
        assert.deepEqual(bodyCodes(`!!! ${kind}\n\n    Body.`), []);
    }
});

test("diagnostics carry the catalog severity, a message and the location of the offending node", () => {
    const [diagnostic] = run("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n");
    assert.equal(diagnostic?.code, "ID_DUPLICATE");
    assert.equal(diagnostic?.severity, "error");
    assert.ok(diagnostic?.message);
    assert.equal(diagnostic?.location?.source, "s1.md");
    assert.equal(diagnostic?.location?.start.offset, 21);
    assert.equal(diagnostic?.location?.start.line, 7);
});

test("explicit identifiers: duplicates are reported at every later use", () => {
    assert.deepEqual(codes("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n\n{#a}\nThree.\n"), ["ID_DUPLICATE", "ID_DUPLICATE"]);
});

test("identifiers are unique across sections, nested sections, blocks and sources", () => {
    assert.deepEqual(codes("{#x}\n# T\n\n{#x}\n## S\n"), ["ID_DUPLICATE"]);
    assert.deepEqual(codes("{#x}\n# One\n", "{#x}\n# Two\n"), ["ID_DUPLICATE"]);
    assert.deepEqual(codes("# One\n\n{#x}\nPara.\n", "# Two\n\n```math\nE\n```\n\n{#x}\n```math\nF\n```\n"), [
        "ID_DUPLICATE",
    ]);
    assert.deepEqual(bodyCodes("* a\n\n  b"), []);
});

test("identifiers are case-sensitive", () => {
    assert.deepEqual(codes("# T\n\n{#a}\nOne.\n\n{#A}\nTwo.\n"), []);
});

test("an explicit identifier shall be a name", () => {
    for (const id of ["-x", ":x", "a$b", "a/b"]) {
        assert.deepEqual(codes(`# T\n\n{#${id}}\nPara.\n`), ["ID_INVALID"], id);
    }
    for (const id of ["x", "x1", "2024", "_x", "größe-maß", "a:b.c-d_e", "été"]) {
        assert.deepEqual(codes(`# T\n\n{#${id}}\nPara.\n`), [], id);
    }
});

test("an invalid identifier is not also a duplicate", () => {
    assert.deepEqual(codes("# T\n\n{#-x}\nOne.\n\n{#-x}\nTwo.\n"), ["ID_INVALID", "ID_INVALID"]);
});

test("TOC levels are integers from 1 to 6", () => {
    for (const level of ["0", "7", "10"]) {
        assert.deepEqual(codes(`{data-type="toc" toc-level="${level}"}\n# Contents\n`), ["TOC_INVALID_LEVEL"], level);
    }
    assert.deepEqual(codes('{data-type="toc" toc-level="abc"}\n# Contents\n'), ["TOC_INVALID_LEVEL"]);
    for (const level of ["1", "2", "6"]) {
        assert.deepEqual(codes(`{data-type="toc" toc-level="${level}"}\n# Contents\n`), [], level);
    }
    assert.deepEqual(codes('{data-type="toc"}\n# Contents\n'), []);
});

test("admonitions, list items and footnotes accept paragraphs, lists, listings, equations and block quotes", () => {
    const content = [
        "Paragraph.",
        "",
        "* item",
        "",
        "```js",
        "code",
        "```",
        "",
        "```math",
        "E = mc^2",
        "```",
        "",
        "> quote",
    ];
    const indented = content.map((line) => (line === "" ? "" : `    ${line}`)).join("\n");
    assert.deepEqual(bodyCodes(`!!! note\n\n${indented}`), []);
    assert.deepEqual(bodyCodes(`[^n]:\n\n${indented}`), []);
    assert.deepEqual(bodyCodes(`* item\n\n${indented}`), []);
});

test("an environment in an environment, an admonition or a list item is ENVIRONMENT_INVALID_PARENT", () => {
    assert.deepEqual(bodyCodes("::: a\n::: b\nInner.\n:::\n:::"), ["ENVIRONMENT_INVALID_PARENT"]);
    assert.deepEqual(bodyCodes("!!! note\n\n    ::: b\n    Inner.\n    :::"), ["ENVIRONMENT_INVALID_PARENT"]);
});

test("an environment accepts the children of an admonition only", () => {
    assert.deepEqual(bodyCodes("::: a\n!!! note\n\n    X.\n:::"), ["ADMONITION_INVALID_PARENT"]);
    assert.deepEqual(bodyCodes("::: a\n![x](u)\n:::"), ["ENVIRONMENT_INVALID_CHILD"]);
});

test("an admonition in an admonition, a list item or a footnote is ADMONITION_INVALID_PARENT", () => {
    assert.deepEqual(bodyCodes("!!! note\n\n    !!! tip\n\n        Inner."), ["ADMONITION_INVALID_PARENT"]);
    assert.deepEqual(bodyCodes("* item\n\n    !!! tip\n\n        Inner."), ["ADMONITION_INVALID_PARENT"]);
    assert.deepEqual(bodyCodes("[^n]:\n\n    !!! tip\n\n        Inner."), ["ADMONITION_INVALID_PARENT"]);
});

test("figures, tables, definition lists and footnote definitions are invalid in every container", () => {
    const figure = "![Alt](x.png)";
    const table = "| a | b |\n| - | - |\n| 1 | 2 |";
    const definition = "Term\n: Meaning";
    const footnote = "[^f]:\n\n        Note.";
    const indent = (text: string) =>
        text
            .split("\n")
            .map((line) => (line === "" ? "" : `    ${line}`))
            .join("\n");

    for (const child of [figure, table, definition, footnote]) {
        assert.deepEqual(bodyCodes(`!!! note\n\n${indent(child)}`), ["ADMONITION_INVALID_CHILD"], child);
        assert.deepEqual(bodyCodes(`* item\n\n${indent(child)}`), ["LIST_INVALID_CHILD"], child);
    }
    for (const child of [figure, table, definition]) {
        assert.deepEqual(bodyCodes(`[^n]:\n\n${indent(child)}`), ["FOOTNOTE_INVALID_CHILD"], child);
    }
});

test("an image is only allowed as a figure: every inline image is INLINE_IMAGE_NOT_ALLOWED", () => {
    assert.deepEqual(bodyCodes("![Alt](x.png)"), []);
    assert.deepEqual(bodyCodes("See ![Alt](x.png) here."), ["INLINE_IMAGE_NOT_ALLOWED"]);
    assert.deepEqual(bodyCodes("*![Alt](x.png)*"), ["INLINE_IMAGE_NOT_ALLOWED"]);
    assert.deepEqual(bodyCodes("![A](a.png) ![B](b.png)"), ["INLINE_IMAGE_NOT_ALLOWED", "INLINE_IMAGE_NOT_ALLOWED"]);
    assert.deepEqual(bodyCodes("| a |\n| - |\n| ![A](a.png) |"), ["INLINE_IMAGE_NOT_ALLOWED"]);
    assert.deepEqual(codes("# T ![A](a.png)\n"), ["INLINE_IMAGE_NOT_ALLOWED"]);
    const [diagnostic] = run(body("See ![Alt](x.png) here."));
    assert.equal(diagnostic?.location?.start.line, 3);
});

test("raw HTML is allowed in admonitions, list items and footnotes but not in block quotes", () => {
    const html = "    <div>x</div>\n\n    <!-- c -->";
    assert.deepEqual(bodyCodes(`!!! note\n\n${html}`), []);
    assert.deepEqual(bodyCodes(`* item\n\n${html}`), []);
    assert.deepEqual(bodyCodes(`[^n]:\n\n${html}`), []);
    assert.deepEqual(bodyCodes("> <div>x</div>"), ["BLOCKQUOTE_INVALID_CHILD"]);
});

test("a footnote definition in a footnote is FOOTNOTE_INVALID_CHILD", () => {
    assert.deepEqual(bodyCodes("[^a]:\n\n    [^b]:\n\n        Inner."), ["FOOTNOTE_INVALID_CHILD"]);
});

test("a block quote accepts paragraphs only", () => {
    assert.deepEqual(bodyCodes("> One.\n>\n> Two."), []);
    assert.deepEqual(bodyCodes("> * item"), ["BLOCKQUOTE_INVALID_CHILD"]);
    assert.deepEqual(bodyCodes("> ![Alt](x.png)"), ["BLOCKQUOTE_INVALID_CHILD"]);
    assert.deepEqual(bodyCodes("> ```js\n> code\n> ```"), ["BLOCKQUOTE_INVALID_CHILD"]);
    assert.deepEqual(bodyCodes("> !!! note\n>\n>     Body."), ["BLOCKQUOTE_INVALID_CHILD"]);
    assert.deepEqual(bodyCodes("> > nested"), ["BLOCKQUOTE_INVALID_CHILD"]);
});

test("every invalid child is reported at the child, in document order", () => {
    const diagnostics = run("# T\n\n!!! note\n\n    ![A](a.png)\n\n    Fine.\n\n    Term\n    : Meaning\n");
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [
            ["ADMONITION_INVALID_CHILD", 5],
            ["ADMONITION_INVALID_CHILD", 9],
        ],
    );
});

test("validation continues below an offending node", () => {
    assert.deepEqual(
        bodyCodes("!!! note\n\n    !!! tip\n\n        * a\n\n            !!! deep\n\n                X."),
        ["ADMONITION_INVALID_PARENT", "ADMONITION_INVALID_PARENT"],
    );
});

test("lists may nest three deep; the fourth level is reported once", () => {
    const list = (depth: number) =>
        Array.from({ length: depth }, (_, level) => `${" ".repeat(level * 4)}* level ${level + 1}`).join("\n");
    assert.deepEqual(bodyCodes(list(3)), []);
    assert.deepEqual(bodyCodes(list(4)), ["LIST_MAX_DEPTH_EXCEEDED"]);
    assert.deepEqual(bodyCodes(list(6)), ["LIST_MAX_DEPTH_EXCEEDED"]);
    const diagnostics = run(body(list(4)));
    assert.equal(diagnostics[0]?.location?.start.line, 6);
});

test("list depth counts list ancestors through other containers", () => {
    const text = ["* one", "", "    > quote", "", "    * two", "", "        * three", "", "            * four"].join(
        "\n",
    );
    assert.deepEqual(bodyCodes(text), ["LIST_MAX_DEPTH_EXCEEDED"]);
    assert.deepEqual(bodyCodes("* a\n\n* b\n\n* c\n\n* d"), []);
});

test("sibling lists at depth three are not reported", () => {
    assert.deepEqual(bodyCodes("* a\n    * b\n        * c\n        * d\n    * e\n        * f"), []);
});

test("table cells and definitions are inline content: block-level tags are reported", () => {
    assert.deepEqual(bodyCodes("| a <div>x</div> | b |\n| - | - |\n| 1 | 2 |"), [
        "TABLE_INVALID_CELL_CONTENT",
        "TABLE_INVALID_CELL_CONTENT",
    ]);
    assert.deepEqual(bodyCodes("| a | b |\n| - | - |\n| <ul> | `<ul>` |"), ["TABLE_INVALID_CELL_CONTENT"]);
    assert.deepEqual(bodyCodes("Term <p>\n: Meaning"), ["DEFINITION_INVALID_CHILD"]);
    assert.deepEqual(bodyCodes("Term\n: Meaning <P>x</P>"), ["DEFINITION_INVALID_CHILD", "DEFINITION_INVALID_CHILD"]);
});

test("block-level tags are found inside emphasis and links; other inline HTML is fine", () => {
    assert.deepEqual(bodyCodes("| *<p>x* | [<div>](u) |\n| - | - |\n| 1 | 2 |"), [
        "TABLE_INVALID_CELL_CONTENT",
        "TABLE_INVALID_CELL_CONTENT",
    ]);
    assert.deepEqual(
        bodyCodes('| <span class="x">a</span> <br/> <!-- <div> --> | <b>b</b> |\n| - | - |\n| 1 | 2 |'),
        [],
    );
    assert.deepEqual(bodyCodes("A paragraph may hold <div>anything</div>."), []);
});

test("every listed block-level tag is recognized, in any case", () => {
    const tags = (
        "address article aside blockquote dd details dialog div dl dt fieldset figcaption figure footer form " +
        "h1 h2 h3 h4 h5 h6 header hgroup hr li main nav ol p pre section table tbody td tfoot th thead tr ul"
    ).split(" ");
    for (const tag of tags) {
        assert.deepEqual(bodyCodes(`Term\n: x <${tag}>`), ["DEFINITION_INVALID_CHILD"], tag);
        assert.deepEqual(bodyCodes(`Term\n: x </${tag.toUpperCase()}>`), ["DEFINITION_INVALID_CHILD"], tag);
    }
    for (const tag of ["span", "a", "em", "code", "img", "br", "sub", "abbr"]) {
        assert.deepEqual(bodyCodes(`Term\n: x <${tag}>`), [], tag);
    }
});

test("diagnostics are in document order across passes and sources", () => {
    const diagnostics = run(
        "# One\n\n{#a}\nA.\n\n{#a}\nB.\n\n> * x\n",
        '{data-type="toc" toc-level="9"}\n# Two\n\n{#a}\nC.\n',
    );
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.source]),
        [
            ["ID_DUPLICATE", "s1.md"],
            ["BLOCKQUOTE_INVALID_CHILD", "s1.md"],
            ["TOC_INVALID_LEVEL", "s2.md"],
            ["ID_DUPLICATE", "s2.md"],
        ],
    );
});

test("validation is pure and deterministic", () => {
    const document = documentOf("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n\n!!! note\n\n    !!! tip\n\n        X.\n");
    const before = JSON.stringify(document);
    const first = validateDocument(document);
    assert.equal(JSON.stringify(document), before);
    assert.deepEqual(validateDocument(document), first);
    assert.ok(first.length >= 2);
});

test("a node without a location still produces a diagnostic without one", () => {
    const document = documentOf("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n");
    const stripped = JSON.parse(JSON.stringify(document, (key, value) => (key === "location" ? undefined : value)));
    const [diagnostic] = validateDocument(stripped);
    assert.equal(diagnostic?.code, "ID_DUPLICATE");
    assert.equal(diagnostic?.location, undefined);
});

test("the public validate returns the same diagnostics and rejects non-documents", () => {
    const document = documentOf("# T\n\n{#a}\nOne.\n\n{#a}\nTwo.\n");
    assert.deepEqual(validate(document), validateDocument(document));
    assert.throws(() => validate({ type: "section" } as never), TypeError);
    assert.throws(() => validateDocument(null as never), TypeError);
});

test("fuzz: validation never throws on parsed random documents", () => {
    let seed = 7;
    const random = (n: number) => {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        return seed % n;
    };
    const fragments = [
        "# H",
        "## S",
        "{#a}",
        "{#-b}",
        "{.c}",
        "!!! note",
        "    ",
        "* x",
        "1. y",
        "> q",
        "| a | b |",
        "| - | - |",
        "Term",
        ": def <div>",
        "```",
        "```math",
        "![f](g.png)",
        "[^n]:",
        "<p>",
        "text *e* `c`",
        "",
        "",
    ];
    for (let round = 0; round < 200; round++) {
        const lines = Array.from({ length: random(30) }, () => fragments[random(fragments.length)]);
        const document = documentOf(`# T\n\n${lines.join("\n")}\n`);
        const before = JSON.stringify(document);
        const diagnostics = validateDocument(document);
        assert.equal(JSON.stringify(document), before);
        for (const diagnostic of diagnostics) assert.ok(diagnostic.code && diagnostic.severity);
    }
});

test("the example book is valid", () => {
    const directory = new URL("../../examples/book/", import.meta.url);
    const names = readdirSync(directory)
        .filter((name) => name.endsWith(".md"))
        .sort();
    const sources = names.map((name) => readFileSync(new URL(name, directory), "utf8"));
    assert.deepEqual(run(...sources), []);
});
