import assert from "node:assert/strict";
import { test } from "node:test";
import { collectSources, locationOf, positionAt } from "../src/source/index.js";

test("sources are collected in the given order as copies", () => {
    const input = [
        { name: "b.md", content: "# B\n" },
        { name: "a.md", content: "# A\n" },
    ];
    const sources = collectSources({ sources: input });
    assert.deepEqual(
        sources.map((source) => [source.name, source.content]),
        [
            ["b.md", "# B\n"],
            ["a.md", "# A\n"],
        ],
    );
    assert.notEqual(sources[0], input[0]);
});

test("collection does not modify its input and ignores later changes to it", () => {
    const input = [Object.freeze({ name: "a.md", content: "x" })];
    const options = Object.freeze({ sources: Object.freeze(input) as never });
    const first = collectSources(options);
    const second = collectSources(options);
    assert.deepEqual(first, second);
    assert.notEqual(first, second);
});

test("extra properties on source documents are ignored", () => {
    const sources = collectSources({ sources: [{ name: "a.md", content: "x", extra: 1 } as never] });
    assert.deepEqual(Object.keys(sources[0] ?? {}).sort(), ["content", "lineStarts", "name"]);
});

test("a leading byte order mark is removed", () => {
    const [source] = collectSources({ sources: [{ name: "a.md", content: "\uFEFF# A" }] });
    assert.equal(source?.content, "# A");
});

test("programming errors throw TypeError or RangeError", () => {
    const rejects = (options: unknown, error: ErrorConstructor) =>
        assert.throws(() => collectSources(options as never), error);

    rejects(undefined, TypeError);
    rejects(null, TypeError);
    rejects("sources", TypeError);
    rejects({}, TypeError);
    rejects({ sources: "a" }, TypeError);
    rejects({ sources: [] }, RangeError);
    rejects({ sources: [null] }, TypeError);
    rejects({ sources: ["a.md"] }, TypeError);
    rejects({ sources: [{ content: "x" }] }, TypeError);
    rejects({ sources: [{ name: 1, content: "x" }] }, TypeError);
    rejects({ sources: [{ name: "", content: "x" }] }, RangeError);
    rejects({ sources: [{ name: "a.md" }] }, TypeError);
    rejects({ sources: [{ name: "a.md", content: 1 }] }, TypeError);
    rejects(
        {
            sources: [
                { name: "a.md", content: "x" },
                { name: "a.md", content: "y" },
            ],
        },
        RangeError,
    );
});

test("an empty content string is valid", () => {
    const [source] = collectSources({ sources: [{ name: "a.md", content: "" }] });
    assert.equal(source?.content, "");
});

const source = (content: string) => collectSources({ sources: [{ name: "a.md", content }] })[0]!;

test("positions are 1-based line and column with a 0-based offset", () => {
    const s = source("ab\ncd");
    assert.deepEqual(positionAt(s, 0), { line: 1, column: 1, offset: 0 });
    assert.deepEqual(positionAt(s, 1), { line: 1, column: 2, offset: 1 });
    assert.deepEqual(positionAt(s, 2), { line: 1, column: 3, offset: 2 });
    assert.deepEqual(positionAt(s, 3), { line: 2, column: 1, offset: 3 });
    assert.deepEqual(positionAt(s, 5), { line: 2, column: 3, offset: 5 });
});

test("\\n, \\r\\n and \\r each end one line", () => {
    const crlf = source("a\r\nb");
    assert.deepEqual(positionAt(crlf, 1), { line: 1, column: 2, offset: 1 });
    assert.deepEqual(positionAt(crlf, 2), { line: 1, column: 3, offset: 2 });
    assert.deepEqual(positionAt(crlf, 3), { line: 2, column: 1, offset: 3 });

    const cr = source("a\rb");
    assert.deepEqual(positionAt(cr, 2), { line: 2, column: 1, offset: 2 });

    const mixed = source("a\nb\r\nc\rd");
    assert.equal(positionAt(mixed, 2).line, 2);
    assert.equal(positionAt(mixed, 5).line, 3);
    assert.equal(positionAt(mixed, 7).line, 4);
});

test("columns count UTF-16 code units", () => {
    const s = source("😀x");
    assert.deepEqual(positionAt(s, 2), { line: 1, column: 3, offset: 2 });
});

test("the end of the content is a valid position, anything outside it is a RangeError", () => {
    const s = source("ab\n");
    assert.deepEqual(positionAt(s, 3), { line: 2, column: 1, offset: 3 });
    assert.throws(() => positionAt(s, 4), RangeError);
    assert.throws(() => positionAt(s, -1), RangeError);
    assert.throws(() => positionAt(s, 1.5), RangeError);
});

test("an empty source has one empty line", () => {
    assert.deepEqual(positionAt(source(""), 0), { line: 1, column: 1, offset: 0 });
});

test("locations carry the source name and both positions", () => {
    const s = source("ab\ncd");
    assert.deepEqual(locationOf(s, 1, 4), {
        source: "a.md",
        start: { line: 1, column: 2, offset: 1 },
        end: { line: 2, column: 2, offset: 4 },
    });
    assert.throws(() => locationOf(s, 4, 1), RangeError);
});
