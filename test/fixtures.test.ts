import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { compile } from "../src/index.js";
import { checkFixture, discoverFixtures, isUpdateMode, loadFixture } from "./support/fixture-runner.js";

const root = fileURLToPath(new URL("../../fixtures/", import.meta.url));
const dirs = discoverFixtures(root);

test("the fixtures directory contains the example book in the rendering category", () => {
    assert.ok(existsSync(root), "fixtures/ exists");
    const fixture = loadFixture(`${root}rendering/example-book`);
    assert.equal(fixture.name, "rendering/example-book");
    assert.ok(fixture.sources.length > 1);
    assert.ok(dirs.some((dir) => dir.endsWith("rendering/example-book")));
});

for (const dir of dirs) {
    const name = loadFixture(dir).name;
    test(`fixture ${name}`, () => {
        const outcome = checkFixture(dir, compile, { update: isUpdateMode(process.env) });
        assert.deepEqual(outcome.failures, []);
    });
}
