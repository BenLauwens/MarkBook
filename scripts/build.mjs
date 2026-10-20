// Builds the library: type declarations with tsc and the ES module bundle with esbuild (esbuild-wasm when the native binary is unavailable).
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// Native esbuild may be blocked (for example by group policy); fall back to the WASM build.
let esbuildModule = "esbuild";
try {
    execFileSync(process.execPath, ["-e", "require('esbuild').transformSync('')"], { stdio: "ignore" });
} catch {
    esbuildModule = "esbuild-wasm";
}
const { build } = await import(esbuildModule);

const root = fileURLToPath(new URL("../", import.meta.url));

rmSync(join(root, "dist"), { recursive: true, force: true });

const tsc = spawnSync(
    process.execPath,
    [join(root, "node_modules/typescript/bin/tsc"), "-p", join(root, "tsconfig.build.json")],
    { stdio: "inherit" },
);
if (tsc.status !== 0) process.exit(tsc.status ?? 1);

await build({
    entryPoints: [join(root, "src/index.ts")],
    outfile: join(root, "dist/index.js"),
    bundle: true,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    sourcemap: true,
});

await build({
    entryPoints: [join(root, "src/browser/index.ts")],
    outfile: join(root, "dist/browser.js"),
    bundle: true,
    format: "esm",
    platform: "browser",
    target: "es2022",
    sourcemap: true,
});

copyFileSync(join(root, "examples/book.css"), join(root, "dist/default.css"));
