import assert from "node:assert/strict";
import { test } from "node:test";
import { compile } from "../src/index.js";

const one = (content: string) => ({ sources: [{ name: "a.md", content }] });

test("invalid input still yields an AST and HTML", () => {
    const result = compile(one("# T\n\n[#nope] `open *x\n\n!!! note\n\n    ```\n\n| a |\n| b | c |\n\n{#x}\n{#y}\n"));
    assert.equal(result.ast.type, "document");
    assert.ok(result.html.startsWith("<body"));
    assert.ok(result.diagnostics.length > 0);
});

test("an empty source and a source without heading still compile", () => {
    for (const content of ["", "\n\n", "text only\n", "{#a}\n"]) {
        const result = compile(one(content));
        assert.ok(result.html.startsWith("<body"), JSON.stringify(content));
    }
});

test("deeply nested and very long inputs finish in bounded time", () => {
    const started = Date.now();
    compile(one(`# T\n\n${"> ".repeat(300)}deep\n\n${"- a\n".repeat(5000)}\n${"word ".repeat(100000)}\n`));
    compile(one(`# T\n\n${"*a ".repeat(5000)}\n\n${"[".repeat(5000)}\n\n${"`".repeat(5001)}\n`));
    assert.ok(Date.now() - started < 10000);
});

test("no source or ast object is shared between calls", () => {
    const options = one("# T\n\nA\n");
    const first = compile(options);
    first.ast.mode = "book";
    assert.equal(compile(options).ast.mode, "article");
});

test("random byte soup never throws", () => {
    let seed = 7;
    const next = (): number => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
    const pieces = [
        "#",
        " ",
        "\n",
        "{",
        "}",
        "[",
        "]",
        "*",
        "`",
        "|",
        "-",
        ">",
        "!!!",
        "[^a]",
        "[#a]",
        "[@a]",
        ":",
        "\\",
        "<b>",
        "```",
        "``",
    ];
    for (let i = 0; i < 300; i++) {
        let content = "";
        for (let j = 0; j < 60; j++) content += pieces[next() % pieces.length];
        const result = compile(one(content));
        assert.equal(typeof result.html, "string");
    }
});
