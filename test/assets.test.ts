import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

interface FileEntry {
    from: string;
    to: string;
}
interface Manifest {
    npm: { package: string; version: string; files: FileEntry[] }[];
    downloads: { name: string; url: string; sha256: string; files: FileEntry[] }[];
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

test("every font file named in book.css is produced by the asset step", () => {
    const css = read("examples/book.css");
    const used = [...css.matchAll(/url\("(fonts\/[^"]+)"\)/g)].map((match) => `examples/${match[1]}`);
    assert.ok(used.length >= 6);
    for (const file of used) assert.ok(destinations.includes(file), `${file} is not in the asset manifest`);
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
        assert.match(entry.url, /^https:\/\/github\.com\/.+\/releases\/download\/v\d+\.\d+\.\d+\//);
        assert.match(entry.sha256, /^[0-9a-f]{64}$/);
    }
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
