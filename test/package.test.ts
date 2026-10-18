import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

interface PackageJson {
    name: string;
    type: string;
    engines: { node: string };
    scripts: Record<string, string>;
    dependencies: Record<string, string>;
    peerDependencies: Record<string, string>;
    peerDependenciesMeta: Record<string, { optional: boolean }>;
}

// Compiled tests run from build/test, so the project root is two levels up.
const root = new URL("../../", import.meta.url);
const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8")) as PackageJson;

test("package metadata follows the project rules", () => {
    assert.equal(pkg.name, "markbook");
    assert.equal(pkg.type, "module");
    assert.equal(pkg.engines.node, ">=22.12.0");
});

test("the documented scripts exist", () => {
    for (const script of ["typecheck", "test", "fixtures:update", "lint", "format", "format:check", "build"]) {
        assert.ok(script in pkg.scripts, `script ${script} exists`);
    }
});

test("chevrotain is the only runtime dependency", () => {
    assert.deepEqual(Object.keys(pkg.dependencies), ["chevrotain"]);
});

test("temml and pagedjs are optional peer dependencies", () => {
    assert.deepEqual(Object.keys(pkg.peerDependencies).sort(), ["pagedjs", "temml"]);
    for (const name of ["pagedjs", "temml"]) {
        assert.equal(pkg.peerDependenciesMeta[name]?.optional, true, `${name} is optional`);
    }
});

test("runtime dependencies are pinned exactly", () => {
    for (const [name, version] of Object.entries(pkg.dependencies)) {
        assert.match(version, /^\d+\.\d+\.\d+$/, `${name} is pinned`);
    }
});

test("the CI workflow runs the documented checks on the documented Node versions", () => {
    const ci = readFileSync(new URL(".github/workflows/ci.yml", root), "utf8");
    for (const version of ["22.12.0", "24.x"]) {
        assert.ok(ci.includes(`"${version}"`), `CI runs on Node ${version}`);
    }
    for (const command of [
        "npm ci",
        "npm run typecheck",
        "npm run test:coverage",
        "npm run lint",
        "npm run format:check",
        "npm run build",
    ]) {
        assert.ok(ci.includes(command), `CI runs ${command}`);
    }
});
