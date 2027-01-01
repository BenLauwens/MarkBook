// Runs the compiled tests. Node 22 does not expand globs for `node --test`, so the files are listed here.
import { spawnSync } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

if (process.argv.includes("--update")) process.env.MARKBOOK_UPDATE_FIXTURES = "1";

const root = fileURLToPath(new URL("../", import.meta.url));

function testFiles(directory) {
    return readdirSync(directory).flatMap((name) => {
        const path = join(directory, name);
        if (statSync(path).isDirectory()) return testFiles(path);
        return path.endsWith(".test.js") || path.endsWith(".test.mjs") ? [path] : [];
    });
}

const tsc = spawnSync(process.execPath, [join(root, "node_modules/typescript/bin/tsc"), "-p", root], {
    stdio: "inherit",
});
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

const files = [...testFiles(join(root, "build", "test")), ...testFiles(join(root, "scripts"))].sort();
const coverage = process.argv.includes("--coverage")
    ? [
          "--experimental-test-coverage",
          "--test-coverage-include=build/src/**",
          "--test-coverage-exclude=build/src/browser/**",
          "--test-coverage-lines=90",
          "--test-coverage-branches=80",
          "--test-coverage-functions=90",
      ]
    : [];
const result = spawnSync(process.execPath, ["--test", ...coverage, ...files], { stdio: "inherit", env: process.env });
process.exit(result.status ?? 1);
