/* eslint-disable @typescript-eslint/no-explicit-any -- tests inspect nodes loosely */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { DocumentNode } from "../src/ast/index.js";
import { parseInline } from "../src/inline/index.js";
import { parseDocument } from "../src/parser/index.js";
import { collectSources } from "../src/source/index.js";
import { synthesize } from "../src/synthesis/index.js";
import { applyTypography, typographize } from "../src/typography/index.js";

// Step 9: typography (docs/language.md "Typography"). `typographize(text, previous)` is the pure text rule;
// `previous` is the character before the text ("" at the start of an inline sequence). `applyTypography(ast)`
// works in place on the synthesized tree and touches only `text` nodes (and the plain strings that are displayed:
// part titles and index entry terms). Literal content (code, math, raw HTML, listings, equations) has no text
// nodes and is never changed.
//
// Rules: `...` becomes an ellipsis, `---` an em dash, `--` an en dash (longest match first, left to right; a
// single hyphen never changes). A straight `"` becomes “ when the previous character is the start, whitespace or
// one of `( [ { “ ‘ – —`, otherwise ”. A straight `'` becomes ‘ in the same positions and ’ otherwise (apostrophe);
// a `'` directly before a digit is always ’ (`'90s`). A backslash directly before `.`, `-`, `"` or `'` is removed
// and the whole run of that character is kept literal. Any other backslash is kept. (Limitation: the inline parser
// has already turned `\\` into `\`, so `\\"` cannot be told apart from `\"`.)

test("an ellipsis", () => {
    assert.equal(typographize("Wait... what", ""), "Wait… what");
    assert.equal(typographize("....", ""), "….");
    assert.equal(typographize("a.b..c", ""), "a.b..c");
});

test("dashes, longest first, left to right", () => {
    assert.equal(typographize("1--2", ""), "1–2");
    assert.equal(typographize("so---yes", ""), "so—yes");
    assert.equal(typographize("----", ""), "—-");
    assert.equal(typographize("-----", ""), "—–");
    assert.equal(typographize("a-b", ""), "a-b");
});

test("double quotes: opening after start, whitespace and opening punctuation, otherwise closing", () => {
    assert.equal(typographize('"Hi" he said', ""), "“Hi” he said");
    assert.equal(typographize('say "Hi"', ""), "say “Hi”");
    assert.equal(typographize('("Hi")', ""), "(“Hi”)");
    assert.equal(typographize('[a "b"]', ""), "[a “b”]");
    assert.equal(typographize('a--"b"', ""), "a–“b”");
    assert.equal(typographize('"', "a"), "”");
    assert.equal(typographize('"', " "), "“");
});

test("single quotes: apostrophes and quotation marks", () => {
    assert.equal(typographize("don't", ""), "don’t");
    assert.equal(typographize("'quoted'", ""), "‘quoted’");
    assert.equal(typographize("He said \"it's 'fine'\"", ""), "He said “it’s ‘fine’”");
    assert.equal(typographize("the '90s", ""), "the ’90s");
    assert.equal(typographize("rock 'n' roll", ""), "rock ‘n’ roll");
});

test("the previous character decides at the start of a text", () => {
    assert.equal(typographize("'a'", "x"), "’a’");
    assert.equal(typographize("'a'", ""), "‘a’");
    assert.equal(typographize("'a'", "("), "‘a’");
});

test("a backslash suppresses the typography of the following run", () => {
    assert.equal(typographize("\\...", ""), "...");
    assert.equal(typographize("\\....", ""), "....");
    assert.equal(typographize("\\--", ""), "--");
    assert.equal(typographize("\\---", ""), "---");
    assert.equal(typographize('\\"a\\"', ""), '"a"');
    assert.equal(typographize("\\'a\\'", ""), "'a'");
    assert.equal(typographize("x\\-- y--z", ""), "x-- y–z");
});

test("a straight quote that was escaped counts as an ordinary character for the next quote", () => {
    assert.equal(typographize('\\"a" b', ""), '"a” b');
});

test("any other backslash is kept", () => {
    assert.equal(typographize("a\\b \\ c\\", ""), "a\\b \\ c\\");
    assert.equal(typographize("\\\\...", ""), "\\...");
});

test("text without typography characters is unchanged, including non-ASCII", () => {
    assert.equal(typographize("Größe – “fertig” …", ""), "Größe – “fertig” …");
    assert.equal(typographize("", ""), "");
});

// --- tree application -------------------------------------------------------------------------------------

const documentOf = (...contents: string[]): DocumentNode =>
    parseDocument(collectSources({ sources: contents.map((content, i) => ({ name: `s${i + 1}.md`, content })) }), {
        parseInline,
    }).document;

const text = (inline: any[]): string => inline.map((node) => node.value ?? text(node.children ?? [])).join("");
const paragraph = (document: DocumentNode): any => (document.children[0] as any).children[0];

test("text nodes of paragraphs are converted", () => {
    const document = documentOf('# T\n\nHe said "yes"... and left--quickly.\n');
    applyTypography(document);
    assert.equal(text(paragraph(document).children), "He said “yes”… and left–quickly.");
});

test("literal content is never changed", () => {
    const source = [
        "# T",
        "",
        'Code `"a"... --` math ``"b"...`` end.',
        "",
        "```js",
        'const s = "x"; // ... --',
        "```",
        "",
        '<div class="x">"raw" ...</div>',
        "",
    ].join("\n");
    const document = documentOf(source);
    const before = JSON.stringify(document);
    applyTypography(document);
    assert.equal(JSON.stringify(document), before);
    const children = paragraph(document).children;
    assert.equal(children[1].value, '"a"... --');
    assert.equal(children[3].tex, '"b"...');
});

test("the quote context continues across inline nodes", () => {
    const document = documentOf('# T\n\n*"a"* and "**b**" and `c`"d" and "[l](u)".\n');
    applyTypography(document);
    assert.equal(text(paragraph(document).children), "“a” and “b” and c”d” and “l”.");
});

test("a node without text (index term) is transparent for the quote context", () => {
    const document = documentOf('# T\n\nsay {term}"x" done\n');
    applyTypography(document);
    assert.equal(text(paragraph(document).children), "say “x” done");
});

test("typography reaches every inline position", () => {
    const source = [
        '# Title "t"',
        "",
        '## Sub "s"',
        "",
        "!!! note \"Adm 'a'\"",
        "",
        '    Body "b".',
        "",
        '| Head "h" |',
        "| - |",
        '| Cell "c" |',
        "",
        '{title="Caption \'c\'..."}\n![Alt "x"](a.png)',
        "",
        '{attribution="Who"}',
        '> Quote "q"',
        "",
        'Term "m"',
        ':   Meaning "d"',
        "",
    ].join("\n");
    const document = documentOf(source);
    applyTypography(document);
    const json = JSON.stringify(document);
    for (const expected of ["“t”", "“s”", "‘a’", "“b”", "“h”", "“c”", "‘c’…", "“q”", "“m”", "“d”"]) {
        assert.ok(json.includes(expected), expected);
    }
    // The image alt text is an attribute value, not text: it keeps its straight quotes.
    assert.ok(json.includes('Alt \\"x\\"'));
});

test("part titles and index entry terms are converted", () => {
    const { document } = synthesize(
        documentOf('{part="Part -- one..."}\n# A\n\nSee {say "x"}.\n', '{data-type="index"}\n# Index\n'),
    );
    applyTypography(document);
    assert.equal((document.children[0] as any).title, "Part – one…");
    const index = (document.children[1] as any).children.at(-1);
    assert.equal(index.type, "index");
    assert.equal(index.entries[0].term, "say “x”");
});

test("nodes shared by generated entries are converted once", () => {
    const { document } = synthesize(
        documentOf(
            '{data-type="toc"}\n# Contents\n',
            '# A \\"b\\"\n',
            '{data-type="glossary"}\n# Glossary\n\nX\nY\n:   Say \\"hi\\"\n',
        ),
    );
    applyTypography(document);
    const json = JSON.stringify(document);
    assert.equal(json.includes("“b”"), false);
    assert.equal(json.includes("“hi”"), false);
    assert.ok(json.includes('Say \\"hi\\"'));
});

test("applying typography again leaves a converted tree unchanged", () => {
    const document = documentOf('# T\n\n"a"... --\n');
    applyTypography(document);
    const once = JSON.stringify(document);
    applyTypography(document);
    assert.equal(JSON.stringify(document), once);
});

test("locations and attributes are untouched", () => {
    const document = documentOf('{#x .c}\n# "T"\n');
    const before = JSON.stringify({
        location: (document.children[0] as any).location,
        a: (document.children[0] as any).attributes,
    });
    applyTypography(document);
    const section = document.children[0] as any;
    assert.equal(JSON.stringify({ location: section.location, a: section.attributes }), before);
    assert.equal(text(section.title), "“T”");
});
