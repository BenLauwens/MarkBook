import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";
import { diagnosticCatalog } from "../src/diagnostics/index.js";

// Compiled tests run from build/test, so the project root is two levels up.
const docs = new URL("../../docs/", import.meta.url);
const byCode = ([a]: [string, string], [b]: [string, string]) => (a < b ? -1 : 1);

function catalogFromDocs(): Map<string, string> {
    const text = readFileSync(new URL("diagnostics.md", docs), "utf8");
    const entries = new Map<string, string>();
    for (const match of text.matchAll(/^\| `([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)`\s*\| (error|warning|info)\s*\|/gm)) {
        const code = match[1] as string;
        const severity = match[2] as string;
        assert.ok(!entries.has(code), `${code} is listed twice in diagnostics.md`);
        entries.set(code, severity);
    }
    return entries;
}

test("the diagnostic catalog module matches docs/diagnostics.md", () => {
    const documented = catalogFromDocs();
    assert.ok(documented.size > 0, "diagnostics.md lists codes");
    assert.deepEqual(Object.entries(diagnosticCatalog).sort(byCode), [...documented.entries()].sort(byCode));
});

test("every code used in the other documents is in the catalog", () => {
    const reserved = new Set([
        "API_DEPRECATED",
        "FEATURE_DEPRECATED",
        "FEATURE_REMOVED",
        "SYNTAX_DEPRECATED",
        "BEHAVIOR_CHANGED",
        // Lexer token names documented in language.md
        "FENCE_OPEN",
        "FENCE_CLOSE",
        "FENCE_LINE",
        "ENVIRONMENT_OPEN",
        "ENVIRONMENT_CLOSE",
        "FOOTNOTE_DEF",
        "LIST_ITEM",
        "TABLE_ROW",
    ]);
    for (const file of readdirSync(docs)) {
        if (!file.endsWith(".md") || file === "diagnostics.md") continue;
        const text = readFileSync(new URL(file, docs), "utf8");
        for (const match of text.matchAll(/`([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+)`/g)) {
            const code = match[1] as string;
            if (reserved.has(code)) continue;
            assert.ok(code in diagnosticCatalog, `${file} mentions unknown diagnostic code ${code}`);
        }
    }
});

test("severities are valid", () => {
    for (const [code, severity] of Object.entries(diagnosticCatalog)) {
        assert.ok(["error", "warning", "info"].includes(severity), `${code} has a valid severity`);
    }
});
