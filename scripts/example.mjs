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

if (
    !existsSync(join(root, "examples/vendor/temml/temml.min.js")) ||
    !existsSync(join(root, "examples/vendor/highlightjs/highlight.js"))
)
    run("assets.mjs");
run("build.mjs");

const { compile } = await import(join(root, "dist/index.js"));
const { fillTemplate } = await import(join(root, "dist/browser.js"));

// Part III is built from the project documentation in docs/, read in place (never copied).
const documents = ["language", "ast", "synthesis", "rendering", "api", "diagnostics", "conformance", "open-questions"];
const book = readdirSync(join(root, "examples/book"))
    .filter((file) => file.endsWith(".md"))
    .sort()
    .map((file) => ({ name: file, content: readFileSync(join(root, "examples/book", file), "utf8") }));
const docs = documents.map((name, index) => {
    const content = readFileSync(join(root, "docs", `${name}.md`), "utf8");
    return {
        name: `15-docs-${name}.md`,
        content: index === 0 ? `{part="Part III" #documentation}\n${content}` : content,
    };
});
const afterBlocks = book.findIndex((source) => source.name >= "20");
book.splice(afterBlocks, 0, ...docs);
const result = compile({ sources: book });
for (const diagnostic of result.diagnostics)
    console.error(`${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`);

mkdirSync(join(root, "examples/vendor/markbook"), { recursive: true });
copyFileSync(join(root, "dist/browser.js"), join(root, "examples/vendor/markbook/browser.js"));
const template = readFileSync(join(root, "examples/book.html"), "utf8");
writeFileSync(join(root, "examples/book.built.html"), fillTemplate(template, result.html));
console.log("examples/book.built.html");
