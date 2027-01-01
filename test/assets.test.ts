import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

interface FileEntry {
    from: string;
    to: string;
}
interface Manifest {
    npm: { package: string; version: string; files: FileEntry[] }[];
    downloads: { name: string; version: string; url: string; sha256: string; files: FileEntry[] }[];
}

const root = new URL("../../", import.meta.url);
const read = (path: string): string => readFileSync(new URL(path, root), "utf8");
const manifest = JSON.parse(read("scripts/assets.json")) as Manifest;
const pkg = JSON.parse(read("package.json")) as {
    devDependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    scripts: Record<string, string>;
    exports: Record<string, unknown>;
};
const destinations = [...manifest.npm, ...manifest.downloads].flatMap((entry) => entry.files.map((file) => file.to));

test("every destination is inside examples/vendor or examples/fonts and listed once", () => {
    for (const to of destinations) assert.match(to, /^examples\/(?:vendor|fonts)\/[^/].*[^/]$/, to);
    assert.equal(new Set(destinations).size, destinations.length);
    for (const to of destinations) assert.ok(!to.includes(".."), to);
});

test("environment content inherits body colour while generated labels retain the accent", () => {
    const css = read("examples/book.css");
    const environment =
        'div[data-type]:not([data-type="equation"]):not([data-type="footnote"]):not([data-type="part"]):not([data-type="abstract"])';
    assert.ok(css.includes(`${environment} {\n    padding: 0.4em 0.8em;\n    color: inherit;`));
    assert.ok(css.includes(`${environment}::before {\n    color: var(--admonition-color);`));
    assert.match(css, /div\[data-type\] > h5\s*\{[^}]*color: var\(--admonition-color, inherit\);/);
    assert.match(css, /--admonition-left: #[0-9a-f]{6};\s*min-width: 0;\s*overflow-wrap: anywhere;/);
});

test("print footnotes reserve a compact hanging column for superscript numbers and keep paragraphs as blocks", () => {
    const css = read("examples/book.css");
    const note = css.match(/div\[data-type="footnote"\]\s*\{([^}]+)\}/)?.[1] ?? "";
    const marker = css.match(/div\[data-type="footnote"\]\[data-number\]::before\s*\{([^}]+)\}/)?.[1] ?? "";
    assert.match(note, /display: none;/);
    assert.match(note, /position: relative;/);
    assert.match(note, /padding-left: 1em;/);
    assert.match(marker, /content: attr\(data-number\);/);
    assert.match(marker, /position: absolute;/);
    assert.match(marker, /top: 0\.1em;/);
    assert.match(marker, /left: 0;/);
    assert.match(marker, /width: 1em;/);
    assert.match(marker, /font-size: 0\.7em;/);
    assert.match(marker, /font-weight: normal;/);
    assert.doesNotMatch(css, /div\[data-type="footnote"\] > p:first-child\s*\{[^}]*display: inline;/);
});

test("rendering documentation matches equation numbering, captions and Roman footer rules", () => {
    const docs = read("docs/rendering.md");
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(docs, /browser script assigns `data-number` to equations/);
    assert.match(template, /element\.setAttribute\("data-number", \+\+numbers\[kind\]\)/);
    assert.match(css, /\nfigcaption\s*\{\s*font-size: 9pt;/);
    assert.match(css, /\.pagedjs_margin-content figcaption\s*\{\s*font-size: 8pt;/);
    assert.match(docs, /Captions in main text.*9pt/);
    assert.match(docs, /Captions in outer margins.*8pt/);
    assert.match(docs, /Both Roman and Arabic page numbers are centered on the section's opening page/);
});

test("TOC typography uses body-sized level 2 entries with larger level 1 and smaller deeper entries", () => {
    const css = read("examples/book.css");
    for (const [level, size] of [
        [1, "1.1em"],
        [2, "1em"],
        [3, "0.9em"],
        [4, "0.9em"],
        [5, "0.9em"],
    ] as const) {
        const selector = `nav[data-type="toc"] a[data-level="${level}"]`;
        const start = css.lastIndexOf(selector);
        assert.ok(start >= 0);
        const block = css.slice(css.indexOf("{", start) + 1, css.indexOf("}", start));
        assert.ok(block.includes(`font-size: ${size};`), `TOC level ${level} must use ${size}`);
    }
});

test("TOC continuation links keep their page-number spacer only on the final fragment", () => {
    const css = read("examples/book.css");
    assert.match(
        css,
        /\.pagedjs_pages > \.pagedjs_page > \.pagedjs_sheet > \.pagedjs_pagebox > \.pagedjs_area > div nav\[data-type="toc"\] a\[data-split-from\]:not\(\[data-split-to\]\)::before\s*\{\s*content: "";/,
    );
    assert.match(css, /nav\[data-type="toc"\] a\[data-split-to\]::before\s*\{\s*content: none;/);
});

test("level-2 sections with top-level types are excluded from section numbering", () => {
    const docs = read("docs/rendering.md");
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(docs, /A level-2 section using a top-level `data-type` instead of `sect1` is not numbered/);
    assert.match(
        template,
        /chapter\.querySelectorAll\(':scope > section\[data-type="sect1"\] > h1, :scope > section\[data-type="slide"\]\[data-level="2"\] > h1'\)/,
    );
    assert.match(css, /section\[data-type="sect1"\] > h1\[data-number\]::before/);
    assert.doesNotMatch(css, /section\[data-type="bibliography"\] > h1\[data-number\]::before/);
});

test("page breaks and page assignment apply only to top-level mainmatter sections", () => {
    const docs = read("docs/rendering.md");
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(docs, /Nested sections stay in the flow/);
    assert.match(template, /child\.setAttribute\("data-top-level", ""\)/);
    assert.match(css, /section\[data-top-level\]\[data-type="bibliography"\]/);
    assert.doesNotMatch(css, /(?:^|,)\s*section\[data-type="bibliography"\]/m);
    assert.match(css, /section\[data-top-level\]\[data-type="chapter"\]/);
    assert.match(css, /div\[data-type="part"\] > section\[data-type="chapter"\]/);
});

test("nested sections with top-level types are not treated as book chapters", () => {
    const template = read("examples/book.html");
    assert.match(template, /querySelectorAll\("section\[data-top-level\], div\[data-type='part'\] > section"\)/);
    assert.match(
        template,
        /for \(let section = target\?\.closest\("section"\); section; section = section\.parentElement\?\.closest\("section"\) \?\? null\)/,
    );
});

test("level-2 sections with top-level types use level-2 heading size", () => {
    const docs = read("docs/rendering.md");
    const css = read("examples/book.css");
    assert.match(docs, /Level-2 sections with a top-level `data-type` use the same heading style/);
    assert.match(
        css,
        /section\[data-type="sect1"\] > h1,\s*section\[data-type="slide"\]\[data-level="2"\] > h1,\s*section > section > h1\s*\{\s*font-size: calc\(1\.3em \+ 0\.3pt\);/,
    );
});

test("Roman page numbers match Arabic placement with centered section openings and outer continuation corners", () => {
    const css = read("examples/book.css");
    for (const [name, counter] of [
        ["roman", "counter(page, lower-roman)"],
        ["numbered", "counter(page)"],
    ]) {
        const pageRule = (pseudo: string): string => {
            const start = css.indexOf(`@page ${name}:${pseudo} {`);
            assert.ok(start >= 0);
            const end = css.indexOf("\n@page ", start + 1);
            return css.slice(start, end === -1 ? undefined : end);
        };
        assert.ok(
            pageRule("left").includes(
                `@bottom-left-corner {\n        content: ${counter};\n        text-align: left;\n        vertical-align: bottom;\n        padding: 0 0 0.5cm 0.5cm;`,
            ),
        );
        assert.ok(
            pageRule("right").includes(
                `@bottom-right-corner {\n        content: ${counter};\n        text-align: right;\n        vertical-align: bottom;\n        padding: 0 0.5cm 0.5cm 0;`,
            ),
        );
        assert.ok(pageRule("first").includes(`@bottom-center {\n        content: ${counter};`));
        for (const side of ["left", "right"]) {
            assert.ok(pageRule("first").includes(`@bottom-${side}-corner {\n        content: none;`));
            assert.ok(pageRule("blank").includes(`@bottom-${side}-corner {\n        content: none;`));
        }
        assert.ok(pageRule("blank").includes("@bottom-center {\n        content: none;"));
        assert.ok(!pageRule("left").includes("@bottom-center"));
        assert.ok(!pageRule("right").includes("@bottom-center"));
    }
});

test("print cross-references are labeled after numbering and retain a visible fallback", () => {
    const template = read("examples/book.html");
    const css = read("examples/book.css");
    assert.ok(
        template.indexOf("labelCrossReferences(template.content)") >
            template.indexOf('element.setAttribute("data-label"'),
    );
    assert.match(css, /a\[data-type="xref"\]:not\(\[data-title\]\)::after\s*\{\s*content: attr\(href\);/);
    assert.ok(template.includes('console.error("Cross-reference:", error)'));
});

test("print numbering labels equation references separately from figures and tables", () => {
    const template = read("examples/book.html");
    const start = template.indexOf("const labels = { figure:");
    const end = template.indexOf("for (const error of labelCrossReferences", start);
    assert.ok(start >= 0 && end > start);
    const elements = ["equation", "figure", "table", "equation"].map((kind) => {
        const attributes = new Map<string, string>([["data-type", kind]]);
        return {
            attributes,
            matches: (selector: string) => selector === "figure" && kind !== "equation",
            getAttribute: (name: string) => attributes.get(name) ?? null,
            setAttribute: (name: string, value: string) => attributes.set(name, String(value)),
            querySelector: () => null,
        };
    });
    runInNewContext(template.slice(start, end), {
        template: { content: { querySelectorAll: () => elements } },
    });
    assert.deepEqual(
        elements.map((element) => [element.attributes.get("data-number"), element.attributes.get("data-label")]),
        [
            ["1", "eq. 1"],
            ["1", "Figure 1"],
            ["1", "Table 1"],
            ["2", "eq. 2"],
        ],
    );
});

test("template environments use a soft dusty-rose palette", () => {
    const css = read("examples/book.css");
    assert.match(
        css,
        /:is\(div, aside\)\[data-type="template"\]\s*\{\s*--admonition-background: #f8eef2;\s*--admonition-color: #75445c;\s*--admonition-border: #dfc1ce;\s*--admonition-left: #ab718c;/,
    );
});

test("every font file named in book.css is produced by the asset step", () => {
    const css = read("examples/book.css");
    const used = [...css.matchAll(/url\("(fonts\/[^"]+)"\)/g)].map((match) => `examples/${match[1]}`);
    assert.ok(used.length >= 6);
    for (const file of used) assert.ok(destinations.includes(file), `${file} is not in the asset manifest`);
});

test("printed code blocks inside admonitions and environments use a thin left border", () => {
    const css = read("examples/book.css");
    assert.match(
        css,
        /:is\(div, aside\)\[data-type\]:not\(\[data-type="equation"\]\):not\(\[data-type="footnote"\]\):not\(\[data-type="part"\]\):not\(\[data-type="abstract"\]\) pre\[data-type="program-listing"\]\s*\{\s*border-left-width: 1px;\s*\}/,
    );
    assert.match(css, /pre\[data-type="program-listing"\]\s*\{[^}]*border-left: 4px solid #315f86;/);
});

test("printed admonitions have a continuous light header and body-coloured content", () => {
    const css = read("examples/book.css");
    const aside =
        'aside[data-type]:not([data-type="abstract"]):not([data-type="equation"]):not([data-type="footnote"]):not([data-type="part"])';
    const rule = (selector: string): string => {
        const start = css.indexOf(`${selector} {`);
        assert.ok(start >= 0, selector);
        return css.slice(start, css.indexOf("}", start));
    };
    assert.match(rule("html"), /color-scheme: light;/);
    assert.match(rule(aside), /display: flow-root;/);
    assert.match(rule(aside), /color: inherit;/);
    assert.match(rule(aside), /background: none;/);
    assert.match(rule(aside), /print-color-adjust: exact;/);
    for (const selector of ["aside > .admonition-heading"]) {
        assert.match(rule(selector), /color: var\(--admonition-color\);/);
        assert.match(rule(selector), /background: var\(--admonition-background\);/);
        assert.match(rule(selector), /min-width: 0;/);
        assert.match(rule(selector), /overflow-wrap: anywhere;/);
    }
    assert.match(rule("aside > .admonition-heading > h5"), /display: inline;/);
    assert.match(css, /aside > \.admonition-heading\s*\{\s*text-align: justify;/);
    assert.match(rule("aside > .admonition-heading::before"), /content: attr\(data-label\);/);
    const hiddenLabel = rule(`${aside}:has(> .admonition-heading)::before`);
    assert.match(hiddenLabel, /display: none;/);
    assert.match(hiddenLabel, /content: none;/);
});

test("proof labels include the dot and titles have normal weight without generated punctuation", () => {
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(css, /\[data-type="proof"\]::before\s*\{\s*content: "Proof\.";/);
    assert.match(
        css,
        /:is\(div, aside\)\[data-type\] > h5,\s*aside\[data-type\] > \.admonition-heading > h5\s*\{\s*font-weight: normal;/,
    );
    assert.doesNotMatch(css, /\[data-type="proof"\][^{]*h5::after/);
    assert.ok(template.includes('header.dataset.label = `${type}${number ? ` ${number}` : ""}.`;'));
});

test("printed template headers show bold Template. before the inline title", () => {
    const css = read("examples/book.css");
    assert.match(css, /:is\(div, aside\)\[data-type="template"\]::before\s*\{\s*content: "Template\.";/);
    assert.match(css, /:is\(div, aside\)\[data-type="template"\]::before\s*\{\s*font-weight: bold;/);
    assert.match(css, /:is\(div, aside\)\[data-type="template"\] > h5\s*\{\s*display: inline;/);
});

test("margin clones preserve admonition layout and reveal hidden figures and footnotes", () => {
    const template = read("examples/book.html");
    assert.match(template, /clone\.style\.display = clone\.matches\("aside"\) \? "" : "block";/);
    assert.doesNotMatch(template, /clone\.style\.display = "block";/);
    assert.match(template, /header\.className = "admonition-heading";/);
    assert.match(template, /header\.append\(title\);/);
});

test("printed footnotes use justified text", () => {
    const css = read("examples/book.css");
    assert.match(css, /div\[data-type="footnote"\]\s*\{[^}]*text-align:\s*justify;/);
});

test("print bibliography entries stay together but the list can break between entries", () => {
    const css = read("examples/book.css");
    assert.match(css, /dl\[data-type="bibliography"\] dt\s*\{[^}]*break-after:\s*avoid;/);
    assert.match(css, /dl\[data-type="bibliography"\] dd\s*\{[^}]*break-inside:\s*avoid;/);
    assert.doesNotMatch(css, /dl\[data-type="bibliography"\]\s*\{[^}]*break-inside:\s*avoid;/);
});

test("inline figures and tables stay in the text, even with wide", () => {
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(css, /figure:not\(\.wide\):not\(\.inline\):not\(aside figure\)\s*\{\s*display: none;/);
    for (const side of ["left", "right"]) {
        assert.ok(css.includes(`.pagedjs_${side}_page :is(figure, aside).wide:not(.inline) {`));
    }
    assert.ok(template.includes(".pagedjs_page_content figure:not(.wide):not(.inline):not(aside figure)"));
    assert.ok(template.includes('.pagedjs_page_content :is(figure, aside).wide:not(.inline)"'));
});

test("wide admonitions stay in flow and reserve outer-margin space; inline takes precedence", () => {
    const css = read("examples/book.css");
    const template = read("examples/book.html");
    assert.match(css, /aside:not\(\.inline\):not\(\.wide\)\s*\{\s*position: running\(aside\);/);
    assert.match(css, /aside:is\(\.inline, \.wide\)\s*\{\s*margin: 0\.8em 0;/);
    assert.ok(template.includes(".pagedjs_page_content aside:not(.inline):not(.wide)"));
    assert.ok(template.includes(".pagedjs_page_content :is(figure, aside).wide:not(.inline)"));
});

test("admonitions use the same print font size in every placement", () => {
    const css = read("examples/book.css");
    assert.match(css, /aside\s*\{\s*font-size: 8pt;\s*\}/);
});

test("flow tables paginate between rows while their headers and captions stay with following content", () => {
    const css = read("examples/book.css");
    const rule = (selector: string): string => {
        const start = css.indexOf(`\n${selector} {`);
        assert.ok(start >= 0, selector);
        return css.slice(start, css.indexOf("}", start));
    };
    assert.match(rule('figure[data-type="table"].inline > table'), /break-inside: auto;/);
    assert.match(rule('figure[data-type="table"].inline thead'), /break-after: avoid;/);
    assert.match(rule('figure[data-type="table"]:is(.wide, .inline) > table'), /width: 100%;/);
    assert.doesNotMatch(rule('figure[data-type="table"]:is(.wide, .inline) > table'), /overflow-wrap: anywhere;/);
    assert.match(rule('figure[data-type="table"].inline td'), /break-inside: avoid;/);
    assert.match(rule("figure"), /break-inside: avoid;/);
    assert.match(rule("table"), /break-inside: avoid;/);
});

test("every local script and stylesheet of book.html is produced by the asset step or the build", () => {
    const html = read("examples/book.html");
    const local = [...html.matchAll(/(?:src|href)="(vendor\/[^"]+)"/g)].map((match) => `examples/${match[1]}`);
    assert.ok(local.length >= 3);
    for (const file of local) {
        assert.ok(destinations.includes(file) || file === "examples/vendor/markbook/browser.js", file);
    }
});

test("the Temml stylesheet finds its font next to it", () => {
    assert.ok(destinations.includes("examples/vendor/temml/Temml.woff2"));
    assert.ok(destinations.includes("examples/vendor/temml/Temml-Local.css"));
});

test("npm assets are pinned to exact versions that match package.json", () => {
    for (const entry of manifest.npm) {
        assert.match(entry.version, /^\d+\.\d+\.\d+$/);
        assert.equal(pkg.devDependencies[entry.package], entry.version, `${entry.package} devDependency`);
        if (entry.package in pkg.peerDependencies) {
            assert.equal(pkg.peerDependencies[entry.package], entry.version, `${entry.package} peer`);
        }
    }
});

test("downloads are pinned by https URL with a version and a SHA-256 checksum", () => {
    for (const entry of manifest.downloads) {
        assert.match(entry.version, /^\d+\.\d+\.\d+$/);
        assert.match(entry.url, /^https:\/\/github\.com\/.+\/releases\/download\/v\d+\.\d+\.\d+\//);
        assert.ok(entry.url.includes(`/releases/download/v${entry.version}/`), entry.name);
        assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
});

test("JuliaMono is an explicit font dependency from its official release, including its license", () => {
    const font = manifest.downloads.find((entry) => entry.name === "JuliaMono");
    assert.ok(font);
    assert.equal(
        font.url,
        `https://github.com/cormullion/juliamono/releases/download/v${font.version}/JuliaMono-webfonts.tar.gz`,
    );
    assert.deepEqual(font.files, [
        { from: "webfonts/JuliaMono-Regular.woff2", to: "examples/fonts/JuliaMono-Regular.woff2" },
        { from: "LICENSE", to: "examples/fonts/LICENSE-JuliaMono.txt" },
    ]);
});

test("every font has a license file next to it", () => {
    for (const name of ["STIXTwo", "JuliaMono"]) {
        assert.ok(destinations.includes(`examples/fonts/LICENSE-${name}.txt`), name);
    }
});

test("the documented scripts exist", () => {
    for (const script of ["assets", "example"]) assert.ok(script in (pkg.scripts as object), script);
});

test("the package exports the browser helpers as a separate entry", () => {
    assert.deepEqual(pkg.exports["./browser"], { types: "./dist/browser/index.d.ts", import: "./dist/browser.js" });
});

test("the build script writes the browser bundle and the default stylesheet", () => {
    const build = read("scripts/build.mjs");
    assert.ok(build.includes("src/browser/index.ts"));
    assert.ok(build.includes("dist/browser.js"));
    assert.ok(build.includes("dist/default.css"));
});
