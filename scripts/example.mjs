// Compiles examples/book and writes examples/book.built.html next to its assets.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const run = (script) => {
    const result = spawnSync(process.execPath, [join(root, "scripts", script)], { stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
};

if (!existsSync(join(root, "examples/vendor/temml/temml.min.js"))) run("assets.mjs");
run("build.mjs");

const { compile } = await import(join(root, "dist/index.js"));
const { fillTemplate } = await import(join(root, "dist/browser.js"));

const result = compile({
    sources: readdirSync(join(root, "examples/book"))
        .filter((file) => file.endsWith(".md"))
        .sort()
        .map((file) => ({ name: file, content: readFileSync(join(root, "examples/book", file), "utf8") })),
});
for (const diagnostic of result.diagnostics)
    console.error(`${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`);

mkdirSync(join(root, "examples/vendor/markbook"), { recursive: true });
copyFileSync(join(root, "dist/browser.js"), join(root, "examples/vendor/markbook/browser.js"));
const template = readFileSync(join(root, "examples/book.html"), "utf8");
writeFileSync(join(root, "examples/book.built.html"), fillTemplate(template, result.html));
console.log("examples/book.built.html");
