import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { diagnosticCatalog } from "../src/diagnostics/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";

// Step 5: the block parser. It turns the line tokens of every source into the block AST of docs/ast.md:
// document, parts, sections, nested sections and all block nodes. Inline content is produced by an inline
// parser hook; until Step 6 the default hook returns one `text` node holding the raw text, with the lines of a
// paragraph joined by "\n" and surrounding whitespace removed. Inline syntax (including the `\|` escape in table
// cells) is therefore still raw here.
//
// Diagnostics of this step: those of the lexer, the section structure (SECTION_*), attribute association
// (ATTRIBUTE_*), LIST_INVALID_INDENTATION, TABLE_STRUCTURE_INVALID and PARSE_UNEXPECTED_TOKEN. The content model
// checks (LIST_MAX_DEPTH_EXCEEDED, *_INVALID_CHILD, ADMONITION_INVALID_PARENT, TABLE_INVALID_CELL_CONTENT) belong to
// Step 7: the parser keeps whatever it finds so that validation can report it.

interface Node {
    type: string;
    children?: Node[];
    location?: {
        source: string;
        start: { line: number; column: number; offset: number };
        end: { line: number; column: number; offset: number };
    };
    [key: string]: unknown;
}

const parse = (...contents: string[]) =>
    parseDocument(collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }));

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

const t = (value: string) => ({ type: "text", value });
const p = (value: string) => ({ type: "paragraph", children: [t(value)] });

/** The blocks of the only top-level section of `# T` followed by `markdown`, without locations. */
const blocks = (markdown: string) => strip(top(markdown).children);
const top = (markdown: string): Node => parse(`# T\n\n${markdown}\n`).document.children[0] as unknown as Node;
const codes = (...contents: string[]) => parse(...contents).diagnostics.map((diagnostic) => diagnostic.code);
const blockCodes = (markdown: string) => codes(`# T\n\n${markdown}\n`);

test("one source is an article and several sources are a book", () => {
    const article = parse("# A\n");
    assert.equal(article.document.type, "document");
    assert.equal(article.document.mode, "article");
    assert.equal(article.document.children.length, 1);

    const book = parse("# A\n", "# B\n");
    assert.equal(book.document.mode, "book");
    assert.deepEqual(
        book.document.children.map((child) => (child as unknown as Node).type),
        ["section", "section"],
    );
});

test("a top-level section has a type, a title and children", () => {
    assert.deepEqual(strip(parse("# Intro\n\nText\n").document), {
        type: "document",
        mode: "article",
        children: [{ type: "section", sectionType: "chapter", title: [t("Intro")], children: [p("Text")] }],
    });
});

test("data-type and toc-level are consumed, other attributes stay", () => {
    const section = strip(
        parse('{#intro .featured data-type="appendix" toc-level="3" data-x="1"}\n# Intro\n').document.children[0],
    );
    assert.deepEqual(section, {
        type: "section",
        sectionType: "appendix",
        title: [t("Intro")],
        tocLevel: 3,
        children: [],
        attributes: { id: "intro", classes: ["featured"], named: { "data-x": "1" } },
    });
});

test("attributes are collected as id, classes and named values in source order", () => {
    const [paragraph] = top('{#a .b .c x="1" y="two words"}\nText').children as Node[];
    assert.deepEqual(paragraph?.attributes, { id: "a", classes: ["b", "c"], named: { x: "1", y: "two words" } });
    const [plain] = top("{.only}\nText").children as Node[];
    assert.deepEqual(plain?.attributes, { classes: ["only"] });
});

test("an unknown section type is reported and kept", () => {
    const result = parse('{data-type="nonsense"}\n# T\n');
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => diagnostic.code),
        ["SECTION_INVALID_TYPE"],
    );
    assert.equal((result.document.children[0] as unknown as Node).sectionType, "nonsense");
});

test("consecutive sections with the same part form one part", () => {
    const result = parse(
        '{part="Part I"}\n# One\n',
        '{part="Part I"}\n# Two\n',
        '{part="Part II"}\n# Three\n',
        "# Four\n",
        '{data-type="appendix" part="Part II"}\n# Five\n',
    );
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(strip(result.document.children), [
        {
            type: "part",
            title: "Part I",
            children: [
                { type: "section", sectionType: "chapter", title: [t("One")], children: [] },
                { type: "section", sectionType: "chapter", title: [t("Two")], children: [] },
            ],
        },
        {
            type: "part",
            title: "Part II",
            children: [{ type: "section", sectionType: "chapter", title: [t("Three")], children: [] }],
        },
        { type: "section", sectionType: "chapter", title: [t("Four")], children: [] },
        { type: "section", sectionType: "appendix", title: [t("Five")], children: [] },
    ]);
});

test("a section that is not a chapter ends the part even when it names the part", () => {
    const result = parse('{part="P"}\n# One\n', '{part="P" data-type="appendix"}\n# Two\n', '{part="P"}\n# Three\n');
    assert.deepEqual(
        result.document.children.map((child) => (child as unknown as Node).type),
        ["part", "section", "part"],
    );
});

test("the part attribute is consumed and the part has a location", () => {
    const result = parse('{part="P" .x}\n# One\n', '{part="P"}\n# Two\n');
    const part = result.document.children[0] as unknown as Node;
    assert.equal(part.type, "part");
    assert.deepEqual((part.children?.[0] as Node).attributes, { classes: ["x"] });
    assert.equal(part.location?.source, "s1.md");
    assert.equal(part.location?.start.offset, 0);
    assert.equal(part.location?.end.line, 2);
});

test("headings of level 2 to 6 create nested sections that close at the next heading of the same or a lower level", () => {
    const section = strip(top("## A\n\na\n\n### B\n\nb\n\n#### C\n\n##### D\n\n###### E\n\ne\n\n## F\n\nf")) as Node;
    const [a, f] = section.children as Node[];
    assert.equal(a?.type, "nestedSection");
    assert.equal(a?.level, 1);
    assert.deepEqual(a?.title, [t("A")]);
    assert.deepEqual(
        a?.children?.map((child) => [child.type, child.level]),
        [
            ["paragraph", undefined],
            ["nestedSection", 2],
        ],
    );
    const b = a?.children?.[1] as Node;
    const c = b.children?.[1] as Node;
    const d = c.children?.[0] as Node;
    const e = d.children?.[0] as Node;
    assert.deepEqual([c.level, d.level, e.level], [3, 4, 5]);
    assert.deepEqual(e.children, [p("e")]);
    assert.deepEqual(f, { type: "nestedSection", level: 1, title: [t("F")], children: [p("f")] });
});

test("an attribute block before a heading applies to its section", () => {
    const section = top("{#sub .x}\n## Sub\n\ntext");
    const nested = section.children?.[0] as Node;
    assert.deepEqual(nested.attributes, { id: "sub", classes: ["x"] });
});

test("data-type overrides the semantic type of a nested section", () => {
    const section = top('{data-type="bibliography"}\n## References\n');
    const nested = section.children?.[0] as Node;
    assert.equal(nested.sectionType, "bibliography");
    assert.equal(nested.attributes, undefined);
});

test("chapter is not a valid data-type on a nested section", () => {
    const result = parse('# Chapter\n\n{data-type="chapter"}\n## Subsection\n');
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => diagnostic.code),
        ["SECTION_INVALID_TYPE"],
    );
    const nested = (result.document.children[0] as unknown as Node).children?.[0] as Node;
    assert.equal(nested.sectionType, undefined);
});

test("outside sections cannot contain subsections", () => {
    const result = parse('# Chapter\n\n{data-type="glossary" .outside}\n## Glossary\n\n### Terms\n');
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["OUTSIDE_SECTION_HAS_SUBSECTIONS", 6]],
    );
});

test("a skipped heading level is reported and the section is still created", () => {
    const result = parse("# Introduction\n\n#### Invalid\n\ntext\n\n## Installation\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["SECTION_LEVEL_SKIP", 3]],
    );
    const [invalid, installation] = (result.document.children[0] as unknown as Node).children as Node[];
    assert.deepEqual([invalid?.type, invalid?.level, installation?.level], ["nestedSection", 3, 1]);
});

test("a missing level-1 heading is reported at the start of the source and the section is untitled", () => {
    const result = parse("Text first\n\n## A\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["SECTION_MISSING_H1", 1]],
    );
    const section = result.document.children[0] as unknown as Node;
    assert.equal(section.type, "section");
    assert.deepEqual(section.title, []);
    assert.deepEqual(
        section.children?.map((child) => child.type),
        ["paragraph", "nestedSection"],
    );
});

test("a second level-1 heading is reported and parsed as a level-2 heading", () => {
    const result = parse("# One\n\n# Two\n\ntext\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["SECTION_MULTIPLE_H1", 3]],
    );
    const section = result.document.children[0] as unknown as Node;
    assert.equal(result.document.children.length, 1);
    assert.deepEqual(strip(section.children), [
        { type: "nestedSection", level: 1, title: [t("Two")], children: [p("text")] },
    ]);
});

test("paragraphs join consecutive non-blank lines and trim the lines", () => {
    assert.deepEqual(blocks("one\n  two  \nthree\n\nfour"), [p("one\ntwo\nthree"), p("four")]);
});

test("a paragraph is ended by any other block", () => {
    assert.deepEqual(
        (blocks("text\n## H\n") as Node[]).map((node) => node.type),
        ["paragraph", "nestedSection"],
    );
    assert.deepEqual(
        (blocks("text\n```\ncode\n```\nmore") as Node[]).map((node) => node.type),
        ["paragraph", "programListing", "paragraph"],
    );
    assert.deepEqual(
        (blocks("text\n> quote") as Node[]).map((node) => node.type),
        ["paragraph", "blockquote"],
    );
});

test("a paragraph consisting of one image is a figure", () => {
    assert.deepEqual(blocks('{title="Overview of it"}\n![Architecture diagram](architecture.svg)'), [
        {
            type: "figure",
            src: "architecture.svg",
            alt: "Architecture diagram",
            caption: [t("Overview of it")],
        },
    ]);
    const titled = parse(`# T\n\n![Alt](a.svg "Cap")\n`);
    assert.deepEqual(
        titled.diagnostics.map((d) => d.code),
        ["IMAGE_TITLE_NOT_ALLOWED"],
    );
    assert.deepEqual(blocks("![Alt](a.svg)"), [{ type: "figure", src: "a.svg", alt: "Alt" }]);
    assert.deepEqual(blocks("{#fig .wide}\n![Alt](a.svg)"), [
        { type: "figure", src: "a.svg", alt: "Alt", attributes: { id: "fig", classes: ["wide"] } },
    ]);
});

test("an image inside running text or next to other content is not a figure", () => {
    assert.equal((blocks("See ![Alt](a.svg) here") as Node[])[0]?.type, "paragraph");
    assert.equal((blocks("![A](a.svg) ![B](b.svg)") as Node[])[0]?.type, "paragraph");
    assert.equal((blocks("![A](a.svg)\nmore text") as Node[])[0]?.type, "paragraph");
});

test("tables have a header, alignments and rows", () => {
    assert.deepEqual(blocks("| Name | Value |\n|:-----|------:|\n| a    |     1 |\n| b | 2 |"), [
        {
            type: "table",
            align: ["left", "right"],
            header: [[t("Name")], [t("Value")]],
            rows: [
                [[t("a")], [t("1")]],
                [[t("b")], [t("2")]],
            ],
        },
    ]);
    assert.deepEqual((blocks("| A | B | C |\n|---|:-:|---|") as Node[])[0]?.align, [null, "center", null]);
});

test("the outer pipes of a table are optional and an escaped pipe does not split a cell", () => {
    assert.deepEqual((blocks("A | B\n--|--\na \\| b | c") as Node[])[0], {
        type: "table",
        align: [null, null],
        header: [[t("A")], [t("B")]],
        rows: [[[t("a \\| b")], [t("c")]]],
    });
});

test("an attribute block gives the table its ID", () => {
    assert.deepEqual(((blocks("{#t1}\n| A |\n|---|\n| 1 |") as Node[])[0] as Node).attributes, { id: "t1" });
});

test("the title attribute is the table caption and is not kept as an attribute", () => {
    const table = (blocks('{#t1 title="Values"}\n| A |\n|---|\n| 1 |') as Node[])[0] as Node;
    assert.deepEqual(table.caption, [t("Values")]);
    assert.deepEqual(table.attributes, { id: "t1" });
    const bare = (blocks('{title="Values"}\n| A |\n|---|\n| 1 |') as Node[])[0] as Node;
    assert.deepEqual(bare.caption, [t("Values")]);
    assert.equal(bare.attributes, undefined);
    assert.equal(((blocks("| A |\n|---|\n| 1 |") as Node[])[0] as Node).caption, undefined);
});

test("a table without a separator row or with ragged rows is reported and kept", () => {
    assert.deepEqual(blockCodes("| A | B |\n| 1 | 2 |"), ["TABLE_STRUCTURE_INVALID"]);
    assert.deepEqual(blockCodes("| A | B |\n|---|---|\n| 1 |"), ["TABLE_STRUCTURE_INVALID"]);
    assert.deepEqual(blockCodes("| A | B |\n|---|---|\n| 1 | 2 | 3 |"), ["TABLE_STRUCTURE_INVALID"]);
    assert.deepEqual(blockCodes("| A | B |\n|---|\n| 1 | 2 |"), ["TABLE_STRUCTURE_INVALID"]);
    const table = (blocks("| A | B |\n| 1 | 2 |") as Node[])[0] as Node;
    assert.equal(table.type, "table");
    assert.deepEqual(table.header, [[t("A")], [t("B")]]);
});

test("a fence is a program listing with an exact text", () => {
    assert.deepEqual(blocks("```ts\nconst x = 1;\n\n  indented   \n```"), [
        { type: "programListing", language: "ts", text: "const x = 1;\n\n  indented   " },
    ]);
    assert.deepEqual(blocks("```\nplain\n```"), [{ type: "programListing", text: "plain" }]);
    assert.deepEqual(blocks("```ts\n```"), [{ type: "programListing", language: "ts", text: "" }]);
    assert.deepEqual(blocks("````markdown\n```ts\nx\n```\n````"), [
        { type: "programListing", language: "markdown", text: "```ts\nx\n```" },
    ]);
});

test("a listing keeps Markdown, attribute lines and line endings literally", () => {
    const result = parse("# T\r\n\r\n```md\r\n# not a heading\r\n{#x}\r\n- item\r\n```\r\n");
    const listing = (result.document.children[0] as unknown as Node).children?.[0] as Node;
    assert.equal(listing.text, "# not a heading\r\n{#x}\r\n- item");
    assert.deepEqual(result.diagnostics, []);
});

test("a math fence is an equation and keeps the explicit ID only", () => {
    assert.deepEqual(blocks("```math\nE = mc^2\n```"), [{ type: "equation", tex: "E = mc^2" }]);
    assert.deepEqual(blocks("{#einstein}\n```math\n\\frac{a}{b}\n```"), [
        { type: "equation", tex: "\\frac{a}{b}", attributes: { id: "einstein" } },
    ]);
});

test("an unterminated fence is reported once and runs to the end of the source", () => {
    const result = parse("# T\n\n```ts\nconst x = 1;\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["PARSE_UNTERMINATED_FENCE", 3]],
    );
    const listing = (result.document.children[0] as unknown as Node).children?.[0] as Node;
    assert.equal(listing.type, "programListing");
    assert.equal(listing.text, "const x = 1;");
});

test("an admonition has a kind, an optional title and indented block content", () => {
    assert.deepEqual(blocks('!!! note "Important"\n\n    First.\n\n    Second.\n\nAfter.'), [
        { type: "admonition", kind: "note", title: [t("Important")], children: [p("First."), p("Second.")] },
        p("After."),
    ]);
    assert.deepEqual(blocks("{.inline}\n!!! sidebar\n\n    Aside."), [
        { type: "admonition", kind: "sidebar", attributes: { classes: ["inline"] }, children: [p("Aside.")] },
    ]);
});

test("an environment has a kind, an optional title and unindented content closed by :::", () => {
    assert.deepEqual(blocks('::: theorem "Pythagoras"\nFirst.\n\nSecond.\n:::\nAfter.'), [
        { type: "environment", kind: "theorem", title: [t("Pythagoras")], children: [p("First."), p("Second.")] },
        p("After."),
    ]);
    assert.deepEqual(blocks("{.wide #e}\n::: remark\nText.\n:::"), [
        {
            type: "environment",
            kind: "remark",
            attributes: { id: "e", classes: ["wide"] },
            children: [p("Text.")],
        },
    ]);
});

test("a ::: line inside a listing is content and a nested environment stays nested", () => {
    assert.deepEqual(blocks("::: a\n```\n:::\n```\n:::"), [
        {
            type: "environment",
            kind: "a",
            children: [{ type: "programListing", text: ":::" }],
        },
    ]);
    const [outer] = blocks("::: a\n::: b\nInner.\n:::\n:::") as { children: { type: string }[] }[];
    assert.deepEqual(
        outer?.children.map((child) => child.type),
        ["environment"],
    );
});

test("a tab counts as four spaces and blank lines inside a container do not end it", () => {
    assert.deepEqual(blocks("!!! tip\n\n\tOne.\n\n\n\tTwo."), [
        { type: "admonition", kind: "tip", children: [p("One."), p("Two.")] },
    ]);
});

test("containers strip their indentation from nested listings, lists and quotes", () => {
    assert.deepEqual(
        blocks("!!! note\n\n    ```ts\n    if (a) {\n        b();\n    }\n    ```\n\n    - x\n\n    > q"),
        [
            {
                type: "admonition",
                kind: "note",
                children: [
                    { type: "programListing", language: "ts", text: "if (a) {\n    b();\n}" },
                    {
                        type: "list",
                        ordered: false,
                        tight: true,
                        children: [{ type: "listItem", children: [p("x")] }],
                    },
                    { type: "blockquote", children: [p("q")] },
                ],
            },
        ],
    );
});

test("an admonition marker without the blank line is reported and its body still parsed", () => {
    assert.deepEqual(blockCodes("!!! note\n    Body."), ["PARSE_UNEXPECTED_TOKEN"]);
    assert.deepEqual(blocks("!!! note\n    Body."), [{ type: "admonition", kind: "note", children: [p("Body.")] }]);
});

test("an admonition without a body is empty", () => {
    assert.deepEqual(blocks("!!! note\n\nText"), [{ type: "admonition", kind: "note", children: [] }, p("Text")]);
});

test("an admonition inside an admonition is parsed so that validation can reject it", () => {
    const [outer] = blocks("!!! note\n\n    !!! warning\n\n        Deep.") as Node[];
    assert.deepEqual(outer, {
        type: "admonition",
        kind: "note",
        children: [{ type: "admonition", kind: "warning", children: [p("Deep.")] }],
    });
});

test("a block quote strips its markers and splits paragraphs at an empty quote line", () => {
    assert.deepEqual(blocks("> One\n> two\n>\n> Three"), [
        { type: "blockquote", children: [p("One\ntwo"), p("Three")] },
    ]);
    assert.deepEqual(blocks(">tight"), [{ type: "blockquote", children: [p("tight")] }]);
});

test("the attribution attribute turns a quote into an epigraph and is consumed", () => {
    assert.deepEqual(blocks('{attribution="Author" .x}\n> Quote'), [
        { type: "blockquote", children: [p("Quote")], attribution: [t("Author")], attributes: { classes: ["x"] } },
    ]);
});

test("a block quote keeps non-paragraph content so that validation can reject it", () => {
    const [quote] = blocks("> - a\n> - b") as Node[];
    assert.equal(quote?.children?.[0]?.type, "list");
});

test("unordered lists are tight unless an item has several blocks or a blank line separates items", () => {
    assert.deepEqual(blocks("- a\n- b"), [
        {
            type: "list",
            ordered: false,
            tight: true,
            children: [
                { type: "listItem", children: [p("a")] },
                { type: "listItem", children: [p("b")] },
            ],
        },
    ]);
    assert.equal(((blocks("- a\n\n- b") as Node[])[0] as Node).tight, false);
    assert.equal(((blocks("- a\n\n    more\n- b") as Node[])[0] as Node).tight, false);
    assert.equal(((blocks("- a\n    - nested\n- b") as Node[])[0] as Node).tight, true);
    assert.equal(((blocks("- a\n\n    more\n    - nested\n- b") as Node[])[0] as Node).tight, false);
    assert.equal(((blocks("- a\n    - n1\n\n    - n2\n- b") as Node[])[0] as Node).tight, true);
    assert.equal(
        (
            (((blocks("- a\n    - n1\n\n    - n2\n- b") as Node[])[0] as Node).children as Node[])[0]
                ?.children as Node[]
        )[1]?.tight,
        false,
    );
});

test("ordered lists record their start number", () => {
    assert.deepEqual(blocks("3. a\n4. b"), [
        {
            type: "list",
            ordered: true,
            start: 3,
            tight: true,
            children: [
                { type: "listItem", children: [p("a")] },
                { type: "listItem", children: [p("b")] },
            ],
        },
    ]);
    assert.equal(((blocks("1) a\n2) b") as Node[])[0] as Node).start, 1);
});

test("a change of marker or ordered style starts a new list", () => {
    assert.deepEqual(
        (blocks("- a\n+ b\n* c") as Node[]).map((node) => [node.type, node.children?.length]),
        [
            ["list", 1],
            ["list", 1],
            ["list", 1],
        ],
    );
    assert.deepEqual(
        (blocks("1. a\n2) b") as Node[]).map((node) => node.type),
        ["list", "list"],
    );
});

test("list items nest with four spaces per level and may hold several blocks", () => {
    assert.deepEqual(blocks("- a\n\n    More.\n\n    ```js\n    x()\n    ```\n\n    - nested\n- b"), [
        {
            type: "list",
            ordered: false,
            tight: false,
            children: [
                {
                    type: "listItem",
                    children: [
                        p("a"),
                        p("More."),
                        { type: "programListing", language: "js", text: "x()" },
                        {
                            type: "list",
                            ordered: false,
                            tight: true,
                            children: [{ type: "listItem", children: [p("nested")] }],
                        },
                    ],
                },
                { type: "listItem", children: [p("b")] },
            ],
        },
    ]);
});

test("a lazy continuation line belongs to the item paragraph", () => {
    assert.deepEqual(blocks("- a\nb"), [
        { type: "list", ordered: false, tight: true, children: [{ type: "listItem", children: [p("a\nb")] }] },
    ]);
});

test("indentation that is not four spaces per level is reported", () => {
    assert.deepEqual(blockCodes("- a\n    - ok"), []);
    assert.deepEqual(blockCodes("- a\n  - two spaces"), ["LIST_INVALID_INDENTATION"]);
    assert.deepEqual(blockCodes("- a\n\n      six spaces"), ["LIST_INVALID_INDENTATION"]);
    const [list] = blocks("- a\n  - two spaces") as Node[];
    assert.equal(list?.children?.[0]?.children?.[1]?.type, "list");
});

test("definition lists have terms and an inline definition", () => {
    assert.deepEqual(blocks("HTMLBook\n:   Publishing vocabulary.\n\nJS\nJavaScript\n:   Programming language."), [
        {
            type: "definitionList",
            entries: [
                { terms: [[t("HTMLBook")]], definition: [t("Publishing vocabulary.")] },
                { terms: [[t("JS")], [t("JavaScript")]], definition: [t("Programming language.")] },
            ],
        },
    ]);
});

test("a definition may continue on indented lines", () => {
    assert.deepEqual(blocks("Term\n:   First line\n    second line"), [
        { type: "definitionList", entries: [{ terms: [[t("Term")]], definition: [t("First line\nsecond line")] }] },
    ]);
});

test("a footnote definition has a label and indented block content", () => {
    assert.deepEqual(blocks("[^history]:\n\n    Historical remark.\n\n    - and a list\n\nAfter."), [
        {
            type: "footnoteDefinition",
            label: "history",
            children: [
                p("Historical remark."),
                {
                    type: "list",
                    ordered: false,
                    tight: true,
                    children: [{ type: "listItem", children: [p("and a list")] }],
                },
            ],
        },
        p("After."),
    ]);
    assert.deepEqual(blockCodes("[^n]:\n    Body."), ["PARSE_UNEXPECTED_TOKEN"]);
});

test("a footnote definition may sit anywhere, in any source, in document order", () => {
    const result = parse("# A\n\n[^x]:\n\n    X.\n", "# B\n\ntext\n\n[^y]:\n\n    Y.\n");
    const [a, b] = result.document.children as unknown as Node[];
    assert.deepEqual([a?.children?.[0]?.type, a?.children?.[0]?.label], ["footnoteDefinition", "x"]);
    assert.deepEqual([b?.children?.[1]?.type, b?.children?.[1]?.label], ["footnoteDefinition", "y"]);
});

test("raw HTML runs to the next blank line and is kept exactly", () => {
    assert.deepEqual(blocks('<div class="x">\n  <p>a &amp; b</p>\n</div>\n\ntext'), [
        { type: "rawHtml", html: '<div class="x">\n  <p>a &amp; b</p>\n</div>' },
        p("text"),
    ]);
    assert.deepEqual(blocks("   <!-- note -->"), [{ type: "rawHtml", html: "   <!-- note -->" }]);
});

test("an attribute block before raw HTML is reported and dropped", () => {
    assert.deepEqual(blockCodes("{#x}\n<div></div>"), ["ATTRIBUTE_ON_RAW_HTML"]);
    assert.deepEqual(blocks("{#x}\n<div></div>"), [{ type: "rawHtml", html: "<div></div>" }]);
});

test("a blank line between an attribute block and its target orphans the attribute", () => {
    const result = parse("# T\n\n{#x}\n\ntext\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["ATTRIBUTE_ORPHANED", 3]],
    );
    assert.deepEqual(strip(top("{#x}\n\ntext").children), [p("text")]);
    assert.deepEqual(blockCodes("text\n\n{#x}"), ["ATTRIBUTE_ORPHANED"]);
});

test("a second attribute block on the same target is reported and the first one applies", () => {
    const result = parse("# T\n\n{#a}\n{#b}\ntext\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.start.line]),
        [["ATTRIBUTE_MULTIPLE_BLOCKS", 4]],
    );
    assert.deepEqual(((top("{#a}\n{#b}\ntext").children as Node[])[0] as Node).attributes, { id: "a" });
});

test("a line that only looks like an attribute block is text with an index term", () => {
    assert.deepEqual(blocks("{HTMLBook}"), [p("{HTMLBook}")]);
    assert.deepEqual(blockCodes("{HTMLBook}"), []);
});

test("an unterminated attribute block is reported by the lexer and kept as text", () => {
    assert.deepEqual(blockCodes("{#x\ntext"), ["PARSE_UNTERMINATED_ATTRIBUTE_BLOCK"]);
});

test("nodes are plain JSON in canonical key order and omit absent fields", () => {
    const section = parse("{#a}\n# T\n\n{#p}\ntext\n").document.children[0];
    assert.deepEqual(JSON.parse(JSON.stringify(section)), section);
    assert.deepEqual(Object.keys(section as object), [
        "type",
        "sectionType",
        "title",
        "children",
        "attributes",
        "location",
    ]);
    const paragraph = (section as unknown as Node).children?.[0] as Node;
    assert.deepEqual(Object.keys(paragraph), ["type", "children", "attributes", "location"]);
    const plain = (parse("# T\n\ntext\n").document.children[0] as unknown as Node).children?.[0] as Node;
    assert.deepEqual(Object.keys(plain), ["type", "children", "location"]);
    assert.equal(JSON.stringify(plain).includes("null"), false);
});

test("locations are exact and name the source", () => {
    const result = parse("# T\n\nfirst\nsecond\n\n```ts\ncode\n```\n");
    const [paragraph, listing] = (result.document.children[0] as unknown as Node).children as Node[];
    assert.deepEqual(paragraph?.location, {
        source: "s1.md",
        start: { line: 3, column: 1, offset: 5 },
        end: { line: 4, column: 7, offset: 17 },
    });
    assert.deepEqual(listing?.location?.start, { line: 6, column: 1, offset: 19 });
    assert.deepEqual(listing?.location?.end, { line: 8, column: 4, offset: 33 });
});

test("a section starts at its attribute block and ends with its last content", () => {
    const result = parse("{#a}\n# T\n\ntext\n\n\n");
    const section = result.document.children[0] as unknown as Node;
    assert.deepEqual(section.location?.start, { line: 1, column: 1, offset: 0 });
    assert.deepEqual(section.location?.end, { line: 4, column: 5, offset: 14 });
});

test("diagnostics from the lexer and the parser are ordered by source and position", () => {
    const result = parse("# A\n\n{#x}\n\ntext\n\n```\nopen\n", "text\n\n#### B\n");
    assert.deepEqual(
        result.diagnostics.map((diagnostic) => [
            diagnostic.code,
            diagnostic.location?.source,
            diagnostic.location?.start.line,
        ]),
        [
            ["ATTRIBUTE_ORPHANED", "s1.md", 3],
            ["PARSE_UNTERMINATED_FENCE", "s1.md", 7],
            ["SECTION_MISSING_H1", "s2.md", 1],
            ["SECTION_LEVEL_SKIP", "s2.md", 3],
        ],
    );
});

const walk = (value: unknown, visit: (node: Node) => void) => {
    if (Array.isArray(value)) {
        value.forEach((item) => walk(item, visit));
    } else if (value && typeof value === "object") {
        const node = value as Node;
        if (typeof node.type === "string") {
            visit(node);
        }
        Object.values(node).forEach((item) => walk(item, visit));
    }
};

test("the example book parses without errors and every node has a location", () => {
    const directory = new URL("../../examples/book/", import.meta.url);
    const sources = readdirSync(directory)
        .filter((name) => name.endsWith(".md"))
        .sort()
        .map((name) => ({ name, content: readFileSync(new URL(name, directory), "utf8") }));
    const result = parseDocument(collectSources({ sources }));
    assert.deepEqual(
        result.diagnostics.filter((diagnostic) => diagnostic.severity === "error"),
        [],
    );
    assert.equal(result.document.mode, "book");
    const types = new Set<string>();
    walk(result.document, (node) => {
        types.add(node.type);
        assert.ok(node.location, `${node.type} has a location`);
    });
    for (const expected of [
        "part",
        "section",
        "nestedSection",
        "paragraph",
        "figure",
        "table",
        "programListing",
        "equation",
        "admonition",
        "blockquote",
        "list",
        "listItem",
        "definitionList",
        "footnoteDefinition",
        "rawHtml",
    ]) {
        assert.ok(types.has(expected), `the example book contains a ${expected}`);
    }
});

test("lists nested hundreds of levels deep do not overflow the stack", () => {
    const content = Array.from({ length: 300 }, (_, level) => `${"    ".repeat(level)}- item`).join("\n");
    assert.doesNotThrow(() => parse(`# T\n\n${content}\n`));
});

test("arbitrary line combinations never throw and only produce catalogued diagnostics with locations", () => {
    const fragments = [
        "# H",
        "## S",
        "###### Deep",
        "#### Skip",
        "text",
        "more *text*",
        "",
        "   ",
        "{#id}",
        "{.c}",
        '{a="b"}',
        "{broken",
        "```",
        "```ts",
        "```math",
        "    code",
        "- item",
        "    - nested",
        "  - odd",
        "1. one",
        "2) two",
        "> quote",
        ">",
        "| a | b |",
        "|---|---|",
        "| 1 |",
        ":   definition",
        '!!! note "T"',
        "[^n]:",
        "<div>",
        "</div>",
        "![a](b.svg)",
        "\t\ttab",
    ];
    let seed = 12345;
    const next = (limit: number) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed % limit;
    };
    for (let round = 0; round < 400; round++) {
        const lines = Array.from({ length: 1 + next(25) }, () => fragments[next(fragments.length)]);
        const content = lines.join(next(3) === 0 ? "\r\n" : "\n");
        const { document, diagnostics } = parse(content);
        assert.equal(document.type, "document");
        for (const diagnostic of diagnostics) {
            assert.ok(diagnostic.code in diagnosticCatalog, `${diagnostic.code} is catalogued`);
            assert.ok(diagnostic.location, `${diagnostic.code} has a location`);
        }
        walk(document, (node) => assert.ok(node.location, `${node.type} has a location in ${JSON.stringify(content)}`));
    }
});
