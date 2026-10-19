import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { tokenize } from "../src/lexer/index.js";
import { collectSources } from "../src/source/index.js";

// The lexer is line oriented: every line is an optional content token followed by an EOL token.
// An empty line has no content token; a line of spaces or tabs is BLANK. Content tokens never include the
// line terminator. Inside a fenced block only FENCE_LINE and FENCE_CLOSE are produced.

const lex = (content: string) => tokenize(collectSources({ sources: [{ name: "a.md", content }] })[0]!);
const pairs = (content: string) => lex(content).tokens.map((token) => [token.type, token.image]);
const types = (content: string) => lex(content).tokens.map((token) => token.type);
const single = (content: string) => {
    const tokens = lex(content).tokens;
    assert.equal(tokens.length, 1, `${JSON.stringify(content)} is one token`);
    return tokens[0]!.type;
};

test("empty content has no tokens and a single line has no EOL", () => {
    assert.deepEqual(pairs(""), []);
    assert.deepEqual(pairs("a"), [["TEXT", "a"]]);
    assert.deepEqual(pairs("a\n"), [
        ["TEXT", "a"],
        ["EOL", "\n"],
    ]);
});

test("\\n, \\r\\n and \\r are each one EOL token", () => {
    assert.deepEqual(pairs("a\r\nb\rc\nd"), [
        ["TEXT", "a"],
        ["EOL", "\r\n"],
        ["TEXT", "b"],
        ["EOL", "\r"],
        ["TEXT", "c"],
        ["EOL", "\n"],
        ["TEXT", "d"],
    ]);
});

test("empty lines are a lone EOL and whitespace-only lines are BLANK", () => {
    assert.deepEqual(pairs("a\n\nb"), [
        ["TEXT", "a"],
        ["EOL", "\n"],
        ["EOL", "\n"],
        ["TEXT", "b"],
    ]);
    assert.deepEqual(pairs("a\n \t \nb"), [
        ["TEXT", "a"],
        ["EOL", "\n"],
        ["BLANK", " \t "],
        ["EOL", "\n"],
        ["TEXT", "b"],
    ]);
});

test("headings are one to six # followed by whitespace", () => {
    for (const line of ["# A", "## A", "###### A", "#  A", "#\tA", "    ## nested"]) {
        assert.equal(single(line), "HEADING", line);
    }
    for (const line of ["#hashtag", "####### seven", "\\# escaped", "#", "a # b"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("an attribute block is a whole line of {...} starting with # or . or containing =", () => {
    for (const line of [
        '{#intro .featured data-type="chapter" toc-level="3"}',
        '{part="Part I"}',
        "{.a}",
        "{#a}  ",
        '{attribution="A } B"}',
        '  {name="x"}',
    ]) {
        assert.equal(single(line), "ATTRIBUTES", line);
    }
    for (const line of ["{HTMLBook}", "{HTMLBook} is a vocabulary", "{#a} trailing text", "{}", "{ }"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("an attribute block with no closing brace is text and reports PARSE_UNTERMINATED_ATTRIBUTE_BLOCK", () => {
    const result = lex("{#intro .x\n# T");
    assert.deepEqual(types("{#intro .x\n# T"), ["TEXT", "EOL", "HEADING"]);
    assert.equal(result.diagnostics.length, 1);
    const [diagnostic] = result.diagnostics;
    assert.equal(diagnostic?.code, "PARSE_UNTERMINATED_ATTRIBUTE_BLOCK");
    assert.equal(diagnostic?.severity, "error");
    assert.deepEqual(diagnostic?.location, {
        source: "a.md",
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 11, offset: 10 },
    });

    assert.equal(lex('{name="x"').diagnostics[0]?.code, "PARSE_UNTERMINATED_ATTRIBUTE_BLOCK");
    assert.equal(lex("{.cls").diagnostics[0]?.code, "PARSE_UNTERMINATED_ATTRIBUTE_BLOCK");
    assert.deepEqual(lex("{HTMLBook").diagnostics, []);
    assert.deepEqual(lex("{#a} text with a brace").diagnostics, []);
});

test("an admonition marker has a lowercase kind and an optional quoted title", () => {
    for (const line of ['!!! note "Important"', "!!! sidebar", "!!!   warning", '    !!! tip-2 "T"']) {
        assert.equal(single(line), "ADMONITION", line);
    }
    for (const line of ["!!! Note", "!!!", "!!!note", '!!! note "T" extra', "!! note"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("a footnote definition marker is alone on its line", () => {
    for (const line of ["[^history]:", "[^a]:  ", "  [^a-b]:"]) {
        assert.equal(single(line), "FOOTNOTE_DEF", line);
    }
    for (const line of ["[^a]: text", "[^a]", "[^]:", "[^a b]:"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("list items start with a bullet or an ordered marker followed by whitespace", () => {
    for (const line of ["- a", "* a", "+ a", "1. a", "12) a", "    - nested", "  1. a", "-\ta"]) {
        assert.equal(single(line), "LIST_ITEM", line);
    }
    for (const line of ["-a", "---", "-", "1.a", "1 a", "a - b"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("block quotes start with >", () => {
    for (const line of ["> Quote", ">Quote", ">", "  > Quote"]) {
        assert.equal(single(line), "QUOTE", line);
    }
});

test("table rows start with a pipe", () => {
    for (const line of ["| a | b |", "|:--|--:|", "  | a |"]) {
        assert.equal(single(line), "TABLE_ROW", line);
    }
    assert.equal(single("a | b"), "TEXT");
});

test("definitions start with a colon followed by whitespace", () => {
    for (const line of [":   Publishing vocabulary.", ": x", "    :   nested"]) {
        assert.equal(single(line), "DEFINITION", line);
    }
    for (const line of [":x", ":", "a: b"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("raw HTML starts with < and a letter, / or ! after at most three spaces", () => {
    for (const line of ["<div>", "<!-- comment -->", "</div>", "   <p>x", "<img src='a'>"]) {
        assert.equal(single(line), "HTML", line);
    }
    for (const line of ["    <p>", "< a", "<3 love", "<", "a <b>"]) {
        assert.equal(single(line), "TEXT", line);
    }
});

test("a fenced block switches to a literal mode that ends at a line of three backticks", () => {
    assert.deepEqual(pairs("```ts\nconst x = 1;\n\n- not a list\n```ts\n```\nafter"), [
        ["FENCE_OPEN", "```ts"],
        ["EOL", "\n"],
        ["FENCE_LINE", "const x = 1;"],
        ["EOL", "\n"],
        ["EOL", "\n"],
        ["FENCE_LINE", "- not a list"],
        ["EOL", "\n"],
        ["FENCE_LINE", "```ts"],
        ["EOL", "\n"],
        ["FENCE_CLOSE", "```"],
        ["EOL", "\n"],
        ["TEXT", "after"],
    ]);
});

test("fence lines keep their indentation and whitespace-only lines are fence lines", () => {
    assert.deepEqual(pairs("    ```math\n    E = mc^2\n   \n    ```  "), [
        ["FENCE_OPEN", "    ```math"],
        ["EOL", "\n"],
        ["FENCE_LINE", "    E = mc^2"],
        ["EOL", "\n"],
        ["FENCE_LINE", "   "],
        ["EOL", "\n"],
        ["FENCE_CLOSE", "    ```  "],
    ]);
});

test("a line is a fence opening only when the info string has no backtick", () => {
    assert.equal(single("```"), "FENCE_OPEN");
    assert.equal(single("```math"), "FENCE_OPEN");
    assert.equal(single("```x``` text"), "TEXT");
    assert.equal(single("````"), "FENCE_OPEN");
    assert.equal(single("`````"), "TEXT");
    assert.equal(single("````x```` text"), "TEXT");
    assert.equal(single("``inline``"), "TEXT");
});

test("a four-backtick fence keeps lines of three backticks as content", () => {
    assert.deepEqual(pairs("````markdown\n```ts\ncode\n```\n````\nafter"), [
        ["FENCE_OPEN", "````markdown"],
        ["EOL", "\n"],
        ["FENCE_LINE", "```ts"],
        ["EOL", "\n"],
        ["FENCE_LINE", "code"],
        ["EOL", "\n"],
        ["FENCE_LINE", "```"],
        ["EOL", "\n"],
        ["FENCE_CLOSE", "````"],
        ["EOL", "\n"],
        ["TEXT", "after"],
    ]);
});

test("an unterminated four-backtick fence is reported even after a three-backtick line", () => {
    const result = lex("````\n```\n");
    assert.equal(result.diagnostics[0]?.code, "PARSE_UNTERMINATED_FENCE");
});

test("environment lines", () => {
    for (const line of ['::: theorem "Title"', "::: remark", "   ::: x-1"])
        assert.equal(single(line), "ENVIRONMENT_OPEN", line);
    for (const line of [":::", "  :::  "]) assert.equal(single(line), "ENVIRONMENT_CLOSE", line);
    for (const line of ["::: Upper", "::::", ":::x"]) assert.equal(single(line), "TEXT", line);
});

test("an unterminated fence reports PARSE_UNTERMINATED_FENCE at the opening line", () => {
    const result = lex("```ts\ncode");
    assert.deepEqual(types("```ts\ncode"), ["FENCE_OPEN", "EOL", "FENCE_LINE"]);
    assert.equal(result.diagnostics.length, 1);
    assert.equal(result.diagnostics[0]?.code, "PARSE_UNTERMINATED_FENCE");
    assert.equal(result.diagnostics[0]?.severity, "error");
    assert.deepEqual(result.diagnostics[0]?.location, {
        source: "a.md",
        start: { line: 1, column: 1, offset: 0 },
        end: { line: 1, column: 6, offset: 5 },
    });
});

test("a terminated fence reports nothing, a second fence after it is tracked separately", () => {
    assert.deepEqual(lex("```\na\n```\n").diagnostics, []);
    const result = lex("```\na\n```\n\n```math\nE");
    assert.equal(result.diagnostics.length, 1);
    assert.equal(result.diagnostics[0]?.location?.start.line, 5);
});

test("tokens carry offsets into the content", () => {
    const tokens = lex("# A\n- b").tokens;
    assert.deepEqual(
        tokens.map((token) => [token.type, token.start, token.end]),
        [
            ["HEADING", 0, 3],
            ["EOL", 3, 4],
            ["LIST_ITEM", 4, 7],
        ],
    );
});

test("the tokens are lossless: their images concatenate to the content", () => {
    const content = "# T\r\n\r\n```ts\n\ncode\n```\r- a\n   \n{#x}\n> q\n| a |\n<p>\n:   d\n!!! note\n\n    x\n";
    assert.equal(
        lex(content)
            .tokens.map((token) => token.image)
            .join(""),
        content,
    );
});

test("the lexer is deterministic and keeps no state between calls", () => {
    const content = "```\nopen";
    assert.deepEqual(lex(content), lex(content));
    assert.deepEqual(types("a"), ["TEXT"]);
});

test("every file of the example book lexes losslessly without diagnostics", () => {
    const directory = new URL("../../examples/book/", import.meta.url);
    const files = readdirSync(directory)
        .filter((file) => file.endsWith(".md"))
        .sort();
    assert.ok(files.length > 0);
    for (const file of files) {
        const content = readFileSync(new URL(file, directory), "utf8");
        const result = lex(content);
        assert.deepEqual(result.diagnostics, [], file);
        assert.equal(result.tokens.map((token) => token.image).join(""), content, file);
    }
});

test("very long lines and many lines finish and stay lossless", () => {
    const long = "x".repeat(200_000);
    assert.equal(single(long), "TEXT");
    const many = Array.from({ length: 20_000 }, (_, index) => `- item ${index}`).join("\n");
    const tokens = lex(many).tokens;
    assert.equal(tokens.length, 39_999);
});
