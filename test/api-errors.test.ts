import assert from "node:assert/strict";
import { test } from "node:test";
import { compile, parse, render, validate } from "../src/index.js";

const invalidSources: [string, unknown, ErrorConstructor][] = [
    ["no options", undefined, TypeError],
    ["non-array sources", { sources: "a" }, TypeError],
    ["empty sources", { sources: [] }, RangeError],
    ["non-string content", { sources: [{ name: "a.md", content: 1 }] }, TypeError],
    [
        "duplicate names",
        {
            sources: [
                { name: "a.md", content: "" },
                { name: "a.md", content: "" },
            ],
        },
        RangeError,
    ],
];

for (const [label, options, error] of invalidSources) {
    test(`parse rejects ${label}`, () => {
        assert.throws(() => parse(options as never), error);
    });
    test(`compile rejects ${label}`, () => {
        assert.throws(() => compile(options as never), error);
    });
}

test("validate and render reject a value that is not a document node", () => {
    for (const value of [undefined, null, "document", 1, {}, { type: "section" }]) {
        assert.throws(() => validate(value as never), TypeError);
        assert.throws(() => render(value as never), TypeError);
    }
});

test("render rejects invalid options", () => {
    const ast = { type: "document", mode: "article", children: [] };
    for (const options of ["pretty", 1, { prettyPrint: "yes" }, { reportInfo: 1 }]) {
        assert.throws(() => render(ast as never, options as never), TypeError);
    }
});
