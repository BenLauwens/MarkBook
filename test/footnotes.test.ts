import assert from "node:assert/strict";
import { test } from "node:test";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { checkFootnotes } from "../src/synthesis/footnotes.js";

// Step 8c: footnote checks (docs/synthesis.md "Footnotes"). Footnote definitions stay where authored and their ID
// is the label (ID step), so this step only reports and never changes the tree. Diagnostic order: duplicate
// definitions (at the later definition, document order), then missing definitions (at each reference), then unused
// definitions (warning, at the definition). A duplicated label with a reference is not unused.

const run = (...contents: string[]) => {
    const document = parseDocument(
        collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }),
        { parseInline },
    ).document;
    const before = JSON.stringify(document);
    const diagnostics = checkFootnotes(document);
    assert.equal(JSON.stringify(document), before, "the tree is not modified");
    return diagnostics;
};
const codes = (...contents: string[]) => run(...contents).map((diagnostic) => diagnostic.code);

const def = (label: string, text = "Note.") => `[^${label}]:\n\n    ${text}\n`;

test("a referenced and defined footnote has no diagnostics, even across sources", () => {
    assert.deepEqual(codes(`# A\n\nText[^a].\n\n${def("a")}`), []);
    assert.deepEqual(codes("# A\n\nText[^a].\n", `# B\n\n${def("a")}`), []);
});

test("a reference without definition is FOOTNOTE_MISSING_DEFINITION (error) at each reference", () => {
    const diagnostics = run("# A\n\nOne[^x] two[^x].\n");
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.start.column]),
        [
            ["FOOTNOTE_MISSING_DEFINITION", "error", 4],
            ["FOOTNOTE_MISSING_DEFINITION", "error", 12],
        ],
    );
    assert.match(diagnostics[0]?.message ?? "", /x/);
});

test("a second definition of a label is FOOTNOTE_DUPLICATE_DEFINITION (error) at the later definition", () => {
    const diagnostics = run(`# A\n\nText[^a].\n\n${def("a", "One.")}\n${def("a", "Two.")}`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.start.line]),
        [["FOOTNOTE_DUPLICATE_DEFINITION", "error", 9]],
    );
});

test("duplicates are detected across sources", () => {
    const diagnostics = run(`# A\n\nText[^a].\n\n${def("a")}`, `# B\n\n${def("a")}`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.location?.source]),
        [["FOOTNOTE_DUPLICATE_DEFINITION", "s2.md"]],
    );
});

test("a definition without any reference is FOOTNOTE_UNUSED (warning) at the definition", () => {
    const diagnostics = run(`# A\n\nText.\n\n${def("a")}`);
    assert.deepEqual(
        diagnostics.map((diagnostic) => [diagnostic.code, diagnostic.severity, diagnostic.location?.start.line]),
        [["FOOTNOTE_UNUSED", "warning", 5]],
    );
});

test("references are found in every place that holds inline content, including other footnotes", () => {
    const text = `# T[^t]\n\n| H[^h] |\n| - |\n| C[^c] |\n\n> Q[^q]\n\n${def("f", "Inner[^g].")}\n${def("g")}`;
    const defs = ["t", "h", "c", "q"].map((label) => def(label)).join("\n");
    assert.deepEqual(codes(`${text}\nUses[^f].\n\n${defs}`), []);
});

test("labels are case-sensitive", () => {
    assert.deepEqual(codes(`# A\n\nText[^A].\n\n${def("a")}`), ["FOOTNOTE_MISSING_DEFINITION", "FOOTNOTE_UNUSED"]);
});

test("the order is duplicates, then missing definitions, then unused definitions", () => {
    const text = `# A\n\nOne[^m] two[^d].\n\n${def("d")}\n${def("d")}\n${def("u")}`;
    assert.deepEqual(codes(text), ["FOOTNOTE_DUPLICATE_DEFINITION", "FOOTNOTE_MISSING_DEFINITION", "FOOTNOTE_UNUSED"]);
});

test("a document without footnotes has no diagnostics", () => {
    assert.deepEqual(codes("# A\n\nText.\n"), []);
});
