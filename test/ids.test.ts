import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { assignIds, slugify } from "../src/synthesis/ids.js";
import type { Diagnostic } from "../src/types.js";

// Step 8a: ID assignment (docs/language.md "Identifiers", docs/synthesis.md "ID assignment"). `assignIds` works in place
// on a tree the caller owns (the public pipeline hands it a copy); explicit IDs are reserved first, then IDs are
// generated in document order for parts, sections, nested sections and figures that have a caption. Footnote
// definitions take their label as ID. Equations, tables and other blocks get an ID only when the author wrote one.

const documentOf = (...contents: string[]): DocumentNode =>
    parseDocument(collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }), {
        parseInline,
    }).document;

interface Entry {
    type: string;
    id: string | undefined;
}

// Every node that can own an ID, in document order.
function entries(node: unknown, found: Entry[] = []): Entry[] {
    if (typeof node !== "object" || node === null) return found;
    const record = node as { type?: string; attributes?: { id?: string }; children?: unknown[] };
    const owners = ["part", "section", "nestedSection", "figure", "footnoteDefinition", "equation", "table"];
    if (record.type && owners.includes(record.type)) found.push({ type: record.type, id: record.attributes?.id });
    for (const child of record.children ?? []) entries(child, found);
    return found;
}

const idsOf = (...contents: string[]) => {
    const document = documentOf(...contents);
    const diagnostics = assignIds(document);
    return { document, diagnostics, ids: entries(document).map((entry) => entry.id) };
};

const codes = (diagnostics: Diagnostic[]) => diagnostics.map((diagnostic) => diagnostic.code);

test("slugify follows the language.md Identifiers section", () => {
    assert.equal(slugify("Installation Guide"), "installation-guide");
    assert.equal(slugify("Größe & Maß"), "größe-maß");
    assert.equal(slugify("  Many   spaces\tand\nlines  "), "many-spaces-and-lines");
    assert.equal(slugify("Hello, World!"), "hello-world");
    assert.equal(slugify("Version 2.0"), "version-20");
    assert.equal(slugify("Well-known"), "wellknown");
    assert.equal(slugify("2024 Plans"), "2024-plans");
});

test("slugify normalizes to NFC and lowercases independent of the locale", () => {
    assert.equal(slugify("E\u0301te\u0301"), "\u00e9t\u00e9");
    assert.equal(slugify("ÉTÉ"), "été");
    assert.equal(slugify("İ"), "i\u0307");
});

test("slugify uses the given base for an empty slug", () => {
    assert.equal(slugify("!!!", "figure"), "figure");
    assert.equal(slugify("Real", "figure"), "real");
});

test("a title without letters, marks or digits yields the base section", () => {
    assert.equal(slugify("!!!"), "section");
    assert.equal(slugify(""), "section");
});

test("a generated ID never starts with a digit", () => {
    const { ids } = idsOf("# 1. Documents\n\n## 2024 Plans\n\n## 2024 Plans\n");
    assert.deepEqual(ids, ["section-1-documents", "section-2024-plans", "section-2024-plans-2"]);
});

test("sections, nested sections and parts get IDs from their titles in document order", () => {
    const { ids } = idsOf(
        '{part="Part I"}\n# Alpha\n\n## Beta\n\n### Gamma\n\n#### Delta\n\n##### Epsilon\n\n###### Zeta\n',
        '{part="Part I"}\n# Eta\n',
    );
    assert.deepEqual(ids, ["part-i", "alpha", "beta", "gamma", "delta", "epsilon", "zeta", "eta"]);
});

test("the plain text of a title ignores markup", () => {
    const { ids } = idsOf("# The *Big* `code` [link](u) **Title**\n");
    assert.deepEqual(ids, ["the-big-code-link-title"]);
});

test("inline nodes without text contribute nothing to a title", () => {
    const { ids } = idsOf("# A ``x^2`` B <br/> C\n");
    assert.deepEqual(ids, ["a-b-c"]);
});

test("explicit IDs are preserved and not marked generated", () => {
    const { document, ids, diagnostics } = idsOf("{#start}\n# Introduction\n\n{#deep}\n## Details\n");
    assert.deepEqual(ids, ["start", "deep"]);
    assert.deepEqual(diagnostics, []);
    const section = document.children[0] as { attributes?: { id?: string }; generated?: true };
    assert.equal(section.generated, undefined);
});

test("assigning an ID never marks the authored node as generated", () => {
    const { document } = idsOf("# Introduction\n");
    const section = document.children[0] as { attributes?: { id?: string }; generated?: true };
    assert.deepEqual(section.attributes, { id: "introduction" });
    assert.equal(section.generated, undefined);
});

test("other attributes are kept when an ID is added", () => {
    const { document } = idsOf('{.wide data-x="1"}\n# Introduction\n');
    const section = document.children[0] as { attributes?: unknown };
    assert.deepEqual(section.attributes, { id: "introduction", classes: ["wide"], named: { "data-x": "1" } });
});

test("colliding generated IDs get numeric suffixes in document order", () => {
    const { ids } = idsOf("# Setup\n\n## Notes\n\n## Notes\n\n## Notes\n", "# Setup\n");
    assert.deepEqual(ids, ["setup", "notes", "notes-2", "notes-3", "setup-2"]);
});

test("a generated ID never collides with an explicit one, wherever the explicit one is", () => {
    const { ids } = idsOf("# Setup\n\n{#setup-2}\n## Other\n", "{#setup}\n# Later\n");
    assert.deepEqual(ids, ["setup-3", "setup-2", "setup"]);
});

test("a generated suffix skips a name that is already taken", () => {
    const { ids } = idsOf("# A\n\n## A\n\n{#a-2}\n## B\n\n## A\n");
    assert.deepEqual(ids, ["a", "a-3", "a-2", "a-4"]);
});

test("explicit IDs on other blocks reserve their name", () => {
    const { ids } = idsOf('# Figure\n\n{#figure-2}\nText.\n\n{title="Figure"}\n![Alt](a.png)\n');
    assert.deepEqual(ids, ["figure", "figure-3"]);
    const { ids: more } = idsOf("# Eq\n\n{#eq-2}\n```math\nE\n```\n\n## Eq\n\n## Eq\n");
    assert.deepEqual(more, ["eq", "eq-2", "eq-3", "eq-4"]);
});

test("a title without a slug uses the base section", () => {
    const { ids } = idsOf("# !!!\n\n## ???\n");
    assert.deepEqual(ids, ["section", "section-2"]);
});

test("a part that repeats later gets its own suffixed ID", () => {
    const { ids } = idsOf('{part="Part I"}\n# A\n', '{part="Part II"}\n# B\n', '{part="Part I"}\n# C\n');
    assert.deepEqual(ids, ["part-i", "a", "part-ii", "b", "part-i-2", "c"]);
});

test("a part ID is assigned before the IDs of its sections", () => {
    const { ids } = idsOf('{part="Intro"}\n# Intro\n');
    assert.deepEqual(ids, ["intro", "intro-2"]);
});

test("a figure with a caption gets an ID from the caption; one without does not", () => {
    const { ids } = idsOf(
        '# T\n\n{title="A *cat*"}\n![Cat](cat.png)\n\n![Dog](dog.png)\n\n{title="!!!"}\n![Odd](odd.png)\n\n{title="A cat"}\n![Cat](cat2.png)\n',
    );
    assert.deepEqual(ids, ["t", "a-cat", undefined, "figure", "a-cat-2"]);
});

test("equations and tables get an ID only when the author wrote one", () => {
    const { ids } = idsOf(
        "# T\n\n```math\nE\n```\n\n{#eq1}\n```math\nF\n```\n\n| a |\n| - |\n| 1 |\n\n{#t1}\n| a |\n| - |\n| 1 |\n",
    );
    assert.deepEqual(ids, ["t", undefined, "eq1", undefined, "t1"]);
});

test("a footnote definition takes its label as ID, an explicit ID wins", () => {
    const { ids } = idsOf("# T\n\nA[^one] B[^two].\n\n[^one]:\n\n    First.\n\n{#custom}\n[^two]:\n\n    Second.\n");
    assert.deepEqual(ids, ["t", "one", "custom"]);
});

test("a footnote label is reserved: a generated ID never takes it", () => {
    const { ids } = idsOf("# Note\n\n## Note\n\n[^note]:\n\n    Text.\n");
    assert.deepEqual(ids, ["note-2", "note-3", "note"]);
});

test("an explicit ID is not renamed when it collides with a footnote label", () => {
    const { ids, diagnostics } = idsOf("{#n}\n# T\n\n[^n]:\n\n    Text.\n");
    assert.deepEqual(ids, ["n", "n"]);
    assert.deepEqual(diagnostics, []);
});

test("AUTO_ID_GENERATED (info) is reported once per generated ID that needed a numeric suffix", () => {
    const { diagnostics } = idsOf("# A\n\n## A\n\n## A\n");
    assert.deepEqual(codes(diagnostics), ["AUTO_ID_GENERATED", "AUTO_ID_GENERATED"]);
    assert.ok(diagnostics.every((diagnostic) => diagnostic.severity === "info"));
    const [first] = diagnostics;
    assert.equal(first?.location?.start.line, 3);
});

test("no diagnostic is reported when no suffix is needed", () => {
    assert.deepEqual(idsOf("# A\n\n## B\n").diagnostics, []);
});

test("IDs are deterministic and stable for identical input", () => {
    const source = "# Setup\n\n## Notes\n\n## Notes\n";
    assert.deepEqual(idsOf(source).document, idsOf(source).document);
});

test("assigning IDs twice changes nothing the second time", () => {
    const { document } = idsOf("# Setup\n\n## Notes\n\n## Notes\n");
    const before = JSON.stringify(document);
    assert.deepEqual(assignIds(document), []);
    assert.equal(JSON.stringify(document), before);
});

test("a bibliography key is reserved: a generated ID never takes it", () => {
    const { ids } = idsOf('{data-type="bibliography"}\n# References\n\n@knuth84\n:   Knuth.\n', "# Knuth84\n");
    assert.deepEqual(ids, ["references", "knuth84-2"]);
});

function indexTermIds(node: unknown, found: (string | undefined)[] = []): (string | undefined)[] {
    if (Array.isArray(node)) {
        for (const item of node) indexTermIds(item, found);
    } else if (typeof node === "object" && node !== null) {
        const record = node as { type?: string; id?: string };
        if (record.type === "indexTerm") found.push(record.id);
        for (const [key, value] of Object.entries(node)) if (key !== "location") indexTermIds(value, found);
    }
    return found;
}

test("every index term occurrence gets an idx-N ID in document order", () => {
    const { document, diagnostics } = idsOf("# T {a}\n\nText {b} and {a}.\n", "# U\n\n{c}\n");
    assert.deepEqual(indexTermIds(document), ["idx-1", "idx-2", "idx-3", "idx-4"]);
    assert.deepEqual(diagnostics, []);
});

test("an index term ID skips names that are already taken", () => {
    const { document } = idsOf("# T\n\n{#idx-2}\nOne {a} two {b} three {c}.\n");
    assert.deepEqual(indexTermIds(document), ["idx-1", "idx-3", "idx-4"]);
});

test("a generated section ID is not taken by an index term and vice versa", () => {
    const { ids, document } = idsOf("# Idx 1\n\n## Idx 1\n\n{a}\n");
    assert.deepEqual(ids, ["idx-1", "idx-1-2"]);
    assert.deepEqual(indexTermIds(document), ["idx-2"]);
});
