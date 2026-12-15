import assert from "node:assert/strict";
import { test } from "node:test";
import * as markbook from "../src/index.js";

test("the public entry point exports the five API functions", () => {
    for (const name of ["parse", "validate", "render", "compile", "compileInline"] as const) {
        assert.equal(typeof markbook[name], "function", `${name} is a function`);
    }
});

test("the public entry point exports only the documented runtime names", () => {
    assert.deepEqual(Object.keys(markbook).sort(), [
        "compile",
        "compileInline",
        "diagnosticCatalog",
        "parse",
        "render",
        "validate",
    ]);
});
