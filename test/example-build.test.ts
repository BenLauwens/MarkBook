import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Script } from "node:vm";

const root = new URL("../../", import.meta.url);

test("the built example embeds its libraries, styles, fonts and images", () => {
    const result = spawnSync(process.execPath, [fileURLToPath(new URL("scripts/example.mjs", root))], {
        encoding: "utf8",
    });
    assert.equal(result.status, 0, result.error?.message ?? `${result.stdout}\n${result.stderr}`);
    const html = readFileSync(new URL("examples/book.built.html", root), "utf8");
    assert.ok(html.includes('<body data-type="book">'));
    assert.ok(!html.includes("<!-- markbook:body -->"));
    assert.doesNotMatch(html, /<script\b[^>]*\bsrc=/i);
    assert.doesNotMatch(html, /<link\b[^>]*rel="stylesheet"/i);

    const scripts = [...html.matchAll(/<script(?![^>]*type="application\/octet-stream")\b[^>]*>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, 4);
    for (const [, code] of scripts) {
        assert.ok(code);
        assert.doesNotThrow(() => new Script(code));
    }
    for (const id of ["markbook-mermaid-runtime", "markbook-mermaid-font"]) {
        const content = html.match(
            new RegExp(`<script id="${id}" type="application/octet-stream">([^<]+)</script>`),
        )?.[1];
        assert.match(content ?? "", /^[A-Za-z0-9+/]+=*$/);
        assert.ok(Buffer.from(content ?? "", "base64").length > 1000);
    }
    for (const library of ["temml", "PagedPolyfill", "highlightListings", "renderBook"]) {
        assert.ok(
            scripts.some(([, code]) => code?.includes(library)),
            library,
        );
    }

    const styles = [...html.matchAll(/<style>([\s\S]*?)<\/style>/g)].map(([, css]) => css).join("\n");
    assert.ok(styles.includes("@page"));
    assert.doesNotMatch(styles, /url\(["']?(?!data:)[^"')]+\.woff2/);
    const fonts = [...styles.matchAll(/url\("(data:font\/woff2;[^"]+)"\)/g)];
    assert.equal(fonts.length, 7);
    for (const [, url] of fonts) assert.match(url ?? "", /^data:font\/woff2;base64,[A-Za-z0-9+/]+=*$/);

    const images = [...html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)];
    assert.ok(images.length >= 2);
    for (const [, url] of images) {
        assert.match(url ?? "", /^data:image\/svg\+xml;base64,[A-Za-z0-9+/]+=*$/);
    }
    assert.ok(html.includes("Bundled asset licenses"));
    assert.ok(html.includes('id="svg174"'));
    assert.doesNotMatch(html, /const defaultBadgeSvg = ""/);
    for (const license of [
        "LICENSE-STIXTwo",
        "LICENSE-JuliaMono",
        "temml/LICENSE",
        "pagedjs/LICENSE",
        "highlightjs/LICENSE",
        "mermaid/LICENSE",
        "mermaid/THIRD_PARTY_NOTICES",
        "dompurify/LICENSE",
    ]) {
        assert.ok(html.includes(license), license);
    }

    const article = readFileSync(new URL("examples/article.built.html", root), "utf8");
    assert.ok(article.includes("<title>MarkBook Article Example</title>"));
    assert.ok(article.includes('<body data-type="article">'));
    assert.ok(article.includes('<section data-type="bibliography" id="references">'));
    assert.ok(article.includes('<dl data-type="bibliography">'));
    assert.doesNotMatch(article, /<script\b[^>]*\bsrc=/i);
    assert.doesNotMatch(article, /<link\b[^>]*rel="stylesheet"/i);
});
