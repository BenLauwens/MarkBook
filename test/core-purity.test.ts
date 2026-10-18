import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

// Compiled tests run from build/test, so the project root is two levels up.
const root = fileURLToPath(new URL("../../", import.meta.url));
const srcRoot = join(root, "src");

function sourceFiles(directory: string): string[] {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) return sourceFiles(path);
        return path.endsWith(".ts") ? [path] : [];
    });
}

const coreFiles = sourceFiles(srcRoot).filter((file) => !file.startsWith(join(srcRoot, "browser")));

test("the core has source files", () => {
    assert.ok(coreFiles.length > 0);
});

test("the core imports no Node-only module, DOM global or forbidden parser", () => {
    const nodeOnly = /from\s+["'](?:node:[^"']+|fs|path|os|child_process|http|https|url|util|buffer|stream|crypto)["']/;
    const parsers = /from\s+["'](?:markdown-it|marked|remark[^"']*|unified|micromark[^"']*|mdast[^"']*|hast[^"']*)["']/;
    const domGlobals = /\b(?:document|window|navigator|localStorage)\s*\./;
    for (const file of coreFiles) {
        const text = readFileSync(file, "utf8");
        assert.doesNotMatch(text, nodeOnly, `${file} imports a Node-only module`);
        assert.doesNotMatch(text, parsers, `${file} imports a forbidden parser`);
        assert.doesNotMatch(text, domGlobals, `${file} uses a DOM global`);
        assert.doesNotMatch(text, /from\s+["'][^"']*browser\//, `${file} imports from browser/`);
    }
});
