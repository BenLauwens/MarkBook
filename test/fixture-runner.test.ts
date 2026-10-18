import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import {
    categories,
    checkFixture,
    compareFixture,
    discoverFixtures,
    isUpdateMode,
    loadFixture,
    type FixtureResult,
} from "./support/fixture-runner.js";

let root: string;

function write(path: string, content: string): void {
    const full = join(root, path);
    mkdirSync(join(full, ".."), { recursive: true });
    writeFileSync(full, content);
}

before(() => {
    root = mkdtempSync(join(tmpdir(), "markbook-fixtures-"));
});

after(() => {
    rmSync(root, { recursive: true, force: true });
});

const result = (overrides: Partial<FixtureResult> = {}): FixtureResult => ({
    ast: { type: "document" },
    html: "<p>a</p>\n",
    diagnostics: [],
    ...overrides,
});

test("the categories are the documented ones", () => {
    assert.deepEqual([...categories], ["lexer", "parser", "validation", "synthesis", "typography", "rendering"]);
});

test("a fixture with source.md is a single source named source.md", () => {
    write("single/lexer/one/source.md", "# A\n");
    const fixture = loadFixture(join(root, "single/lexer/one"));
    assert.equal(fixture.name, "lexer/one");
    assert.equal(fixture.category, "lexer");
    assert.deepEqual(fixture.sources, [{ name: "source.md", content: "# A\n" }]);
});

test("a fixture with sources/ loads *.md files in code-point order of the file name", () => {
    write("multi/parser/book/sources/b.md", "# B\n");
    write("multi/parser/book/sources/B-upper.md", "# Upper\n");
    write("multi/parser/book/sources/a.md", "# A\n");
    write("multi/parser/book/sources/notes.txt", "ignored");
    const fixture = loadFixture(join(root, "multi/parser/book"));
    assert.deepEqual(
        fixture.sources.map((source) => source.name),
        ["B-upper.md", "a.md", "b.md"],
    );
});

test("sources.json reuses a directory of sources", () => {
    write("shared/book/00-a.md", "# A\n");
    write("shared/book/01-b.md", "# B\n");
    write("ref/rendering/book/sources.json", JSON.stringify({ directory: "../../../shared/book" }));
    const fixture = loadFixture(join(root, "ref/rendering/book"));
    assert.deepEqual(
        fixture.sources.map((source) => source.name),
        ["00-a.md", "01-b.md"],
    );
});

test("loading rejects a fixture without sources, with several source kinds, or with a bad directory", () => {
    write("bad/lexer/none/expected.html", "");
    assert.throws(() => loadFixture(join(root, "bad/lexer/none")), /no sources/i);

    write("bad/lexer/both/source.md", "# A\n");
    write("bad/lexer/both/sources/a.md", "# A\n");
    assert.throws(() => loadFixture(join(root, "bad/lexer/both")), /exactly one/i);

    write("bad/lexer/missing/sources.json", JSON.stringify({ directory: "../nowhere" }));
    assert.throws(() => loadFixture(join(root, "bad/lexer/missing")), /directory/i);

    write("bad/lexer/empty/sources/readme.txt", "x");
    assert.throws(() => loadFixture(join(root, "bad/lexer/empty")), /no sources/i);
});

test("loading rejects an unknown category", () => {
    write("bad/unknown/one/source.md", "# A\n");
    assert.throws(() => loadFixture(join(root, "bad/unknown/one")), /category/i);
});

test("expected files are loaded when present and absent otherwise", () => {
    write("exp/rendering/full/source.md", "a\n");
    write("exp/rendering/full/expected.ast.json", JSON.stringify({ type: "document" }));
    write("exp/rendering/full/expected.html", "<p>a</p>\n");
    write("exp/rendering/full/expected.diagnostics.json", "[]");
    const full = loadFixture(join(root, "exp/rendering/full"));
    assert.deepEqual(full.expected.ast, { type: "document" });
    assert.equal(full.expected.html, "<p>a</p>\n");
    assert.deepEqual(full.expected.diagnostics, []);

    write("exp/rendering/bare/source.md", "a\n");
    const bare = loadFixture(join(root, "exp/rendering/bare"));
    assert.equal(bare.expected.ast, undefined);
    assert.equal(bare.expected.html, undefined);
    assert.equal(bare.expected.diagnostics, undefined);
});

test("discovery finds fixtures as category/name in sorted order and skips other directories", () => {
    write("disc/rendering/b/source.md", "a\n");
    write("disc/lexer/a/source.md", "a\n");
    write("disc/lexer/c/sources/x.md", "a\n");
    write("disc/lexer/d/sources.json", "{}");
    write("disc/README.md", "ignored");
    assert.deepEqual(
        discoverFixtures(join(root, "disc")).map((dir) => dir.slice(join(root, "disc").length + 1)),
        ["lexer/a", "lexer/c", "lexer/d", "rendering/b"],
    );
});

test("discovery returns nothing for a missing root", () => {
    assert.deepEqual(discoverFixtures(join(root, "does-not-exist")), []);
});

test("comparison passes for equal results and reports each mismatching part", () => {
    const expected = { ast: { type: "document" }, html: "<p>a</p>\n", diagnostics: [] };
    assert.deepEqual(compareFixture(result(), expected), []);

    const failures = compareFixture(result({ html: "<p>b</p>\n", diagnostics: [diagnostic()] }), expected);
    assert.equal(failures.length, 2);
    assert.match(failures[0] ?? "", /html/);
    assert.match(failures[1] ?? "", /diagnostics/);
});

test("comparison treats key order in the AST as irrelevant but array order as relevant", () => {
    const expected = { ast: { type: "document", children: [1, 2] }, html: "<p>a</p>\n", diagnostics: [] };
    assert.deepEqual(compareFixture(result({ ast: { children: [1, 2], type: "document" } }), expected), []);
    assert.equal(compareFixture(result({ ast: { type: "document", children: [2, 1] } }), expected).length, 1);
});

test("comparison reports missing expected files", () => {
    const failures = compareFixture(result(), {});
    assert.equal(failures.length, 3);
    for (const failure of failures) assert.match(failure, /missing expected/i);
});

test("checkFixture compiles the sources and returns the failures", () => {
    write("chk/rendering/ok/source.md", "a\n");
    write("chk/rendering/ok/expected.ast.json", JSON.stringify({ type: "document" }));
    write("chk/rendering/ok/expected.html", "<p>a</p>\n");
    write("chk/rendering/ok/expected.diagnostics.json", "[]");
    let seen: unknown;
    const outcome = checkFixture(
        join(root, "chk/rendering/ok"),
        (options) => {
            seen = options;
            return result();
        },
        { update: false },
    );
    assert.deepEqual(seen, { sources: [{ name: "source.md", content: "a\n" }], reportInfo: true });
    assert.deepEqual(outcome, { name: "rendering/ok", failures: [], updated: false });
});

test("checkFixture never writes expectations unless update mode is on", () => {
    write("chk/rendering/nowrite/source.md", "a\n");
    const outcome = checkFixture(join(root, "chk/rendering/nowrite"), () => result(), { update: false });
    assert.equal(outcome.updated, false);
    assert.equal(outcome.failures.length, 3);
    assert.throws(() => readFileSync(join(root, "chk/rendering/nowrite/expected.html")), /ENOENT/);
});

test("update mode writes the expected files in a stable format and then the fixture passes", () => {
    write("chk/rendering/update/source.md", "a\n");
    const compile = () => result({ ast: { type: "document", id: "x" }, diagnostics: [diagnostic()] });
    const first = checkFixture(join(root, "chk/rendering/update"), compile, { update: true });
    assert.deepEqual(first, { name: "rendering/update", failures: [], updated: true });

    const dir = join(root, "chk/rendering/update");
    assert.equal(readFileSync(join(dir, "expected.html"), "utf8"), "<p>a</p>\n");
    assert.equal(
        readFileSync(join(dir, "expected.ast.json"), "utf8"),
        `${JSON.stringify({ type: "document", id: "x" }, null, 2)}\n`,
    );
    assert.equal(
        readFileSync(join(dir, "expected.diagnostics.json"), "utf8"),
        `${JSON.stringify([diagnostic()], null, 2)}\n`,
    );

    const second = checkFixture(dir, compile, { update: false });
    assert.deepEqual(second, { name: "rendering/update", failures: [], updated: false });
});

test("update mode is on only when MARKBOOK_UPDATE_FIXTURES is 1", () => {
    assert.equal(isUpdateMode({ MARKBOOK_UPDATE_FIXTURES: "1" }), true);
    assert.equal(isUpdateMode({ MARKBOOK_UPDATE_FIXTURES: "0" }), false);
    assert.equal(isUpdateMode({ MARKBOOK_UPDATE_FIXTURES: "true" }), false);
    assert.equal(isUpdateMode({}), false);
});

function diagnostic() {
    return {
        severity: "error" as const,
        code: "ID_DUPLICATE",
        message: "Duplicate ID",
        location: {
            source: "source.md",
            start: { line: 1, column: 1, offset: 0 },
            end: { line: 1, column: 2, offset: 1 },
        },
    };
}
