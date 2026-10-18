import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { diagnosticCatalog } from "../src/diagnostics/index.js";
import { categories, discoverFixtures } from "./support/fixture-runner.js";

const root = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const dirs = discoverFixtures(root);
const codesOf = (dir: string): string[] =>
    (JSON.parse(readFileSync(`${dir}/expected.diagnostics.json`, "utf8")) as { code: string }[]).map((d) => d.code);
const codeOfName = (dir: string): string => (dir.split("/").pop() as string).toUpperCase().replaceAll("-", "_");

test("every diagnostic code has at least one fixture", () => {
    const covered = new Set(dirs.flatMap(codesOf));
    const missing = Object.keys(diagnosticCatalog).filter((code) => !covered.has(code));
    assert.deepEqual(missing, []);
});

test("a fixture named after a diagnostic code produces that code", () => {
    for (const dir of dirs) {
        const code = codeOfName(dir);
        if (code in diagnosticCatalog) assert.ok(codesOf(dir).includes(code), dir);
    }
});

test("every category has at least one fixture", () => {
    for (const category of categories) {
        assert.ok(
            dirs.some((dir) => dir.includes(`/${category}/`)),
            category,
        );
    }
});
