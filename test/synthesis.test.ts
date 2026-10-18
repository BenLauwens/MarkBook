import assert from "node:assert/strict";
import { test } from "node:test";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { synthesize } from "../src/synthesis/index.js";

// Step 8: the synthesis pipeline. `synthesize` is pure: it works on a deep copy, runs the sub-steps in the order of
// docs/synthesis.md and returns the new document with the diagnostics of all steps. This file covers the pipeline
// itself; each step has its own test file.

const documentOf = (...contents: string[]) =>
    parseDocument(collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }), {
        parseInline,
    }).document;

test("synthesize returns a new document and leaves its input untouched", () => {
    const input = documentOf("# Setup\n\n## Notes\n\nSee [#notes].\n");
    const before = JSON.stringify(input);
    const { document } = synthesize(input);
    assert.equal(JSON.stringify(input), before);
    assert.notEqual(document, input);
    assert.deepEqual((document.children[0] as { attributes?: unknown }).attributes, { id: "setup" });
});

test("synthesize reports the diagnostics of every step in processing order", () => {
    const { diagnostics } = synthesize(documentOf("# A\n\n## A\n\nSee [#missing].\n"));
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        ["AUTO_ID_GENERATED", "XREF_NOT_FOUND"],
    );
});

test("a reference to a generated ID resolves because IDs are assigned first", () => {
    const { diagnostics } = synthesize(documentOf("# A\n\n## A\n\nSee [#a-2].\n"));
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        ["AUTO_ID_GENERATED"],
    );
});

test("synthesize is deterministic", () => {
    const input = documentOf("# A\n\n## A\n\nSee [#a-2].\n");
    assert.deepEqual(synthesize(input), synthesize(input));
});

test("synthesize rejects a value that is not a document", () => {
    assert.throws(() => synthesize(null as never), TypeError);
    assert.throws(() => synthesize({ type: "section" } as never), TypeError);
});

test("the steps run in the documented order and produce the generated nodes", () => {
    const { document, diagnostics } = synthesize(
        documentOf(
            "# A\n\n## A\n\nSee [#nowhere], [@gone] and [@k]. A {term} and {term}.\n",
            '{data-type="bibliography"}\n# References\n\n@k\n:   Entry.\n\n@k\n:   Again.\n',
            '{data-type="glossary"}\n# Glossary\n\nT\n:   One.\n\nT\n:   Two.\n',
            '{data-type="index"}\n# Index\n',
        ),
    );
    assert.deepEqual(
        diagnostics.map((diagnostic) => diagnostic.code),
        [
            "AUTO_ID_GENERATED",
            "XREF_NOT_FOUND",
            "BIBLIO_DUPLICATE_KEY",
            "BIBLIO_REFERENCE_NOT_FOUND",
            "GLOSSARY_DUPLICATE_TERM",
        ],
    );
    const types = document.children.map((section) =>
        (section as { children: { type: string }[] }).children.map((node) => node.type),
    );
    assert.deepEqual(types, [["nestedSection"], ["bibliography"], ["glossary"], ["index"]]);
});

test("the input document keeps its definition lists", () => {
    const input = documentOf('{data-type="glossary"}\n# Glossary\n\nT\n:   One.\n');
    synthesize(input);
    assert.equal((input.children[0] as { children: { type: string }[] }).children[0]?.type, "definitionList");
});
