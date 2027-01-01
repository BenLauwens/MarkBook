// Compiles examples/book into a self-contained examples/book.built.html.
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild-wasm";
const root = fileURLToPath(new URL("../", import.meta.url));
const run = (script) => {
    const result = spawnSync(process.execPath, [join(root, "scripts", script)], { stdio: "inherit" });
    if (result.status !== 0) process.exit(result.status ?? 1);
};

const manifest = JSON.parse(readFileSync(join(root, "scripts/assets.json"), "utf8"));
const assets = [...manifest.npm, ...manifest.downloads].flatMap((entry) => entry.files.map((file) => file.to));
assets.push("examples/vendor/highlightjs/highlight.js", "examples/vendor/highlightjs/LICENSE");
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
const result = compile({ sources: book, print: true });
const article = compile({
    sources: [{ name: "article.md", content: readFileSync(join(root, "examples/article.md"), "utf8") }],
    print: true,
});
for (const compilation of [result, article]) {
    for (const diagnostic of compilation.diagnostics)
        console.error(`${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`);
}

mkdirSync(join(root, "examples/vendor/markbook"), { recursive: true });
copyFileSync(join(root, "dist/browser.js"), join(root, "examples/vendor/markbook/browser.js"));
const template = readFileSync(join(root, "examples/book.html"), "utf8");
const examples = join(root, "examples");
const dataURL = (path, type) => `data:${type};base64,${readFileSync(path).toString("base64")}`;
const mermaidFrame = await build({
    entryPoints: [join(root, "scripts/example-mermaid-frame.mjs")],
    bundle: true,
    format: "iife",
    platform: "browser",
    target: "es2022",
    write: false,
});
const mermaidRuntime = Buffer.concat([
    readFileSync(join(examples, "vendor/mermaid/mermaid.tiny.js")),
    Buffer.from(`;\n${mermaidFrame.outputFiles[0].text}`),
]).toString("base64");
const mermaidFont = readFileSync(join(examples, "fonts/JuliaMono-Regular.woff2")).toString("base64");
const licenses = assets
    .filter((file) => /\/(?:LICENSE[^/]*|THIRD_PARTY_NOTICES)$/.test(file))
    .map((file) => `${file}\n${readFileSync(join(root, file), "utf8")}`)
    .join("\n\n");

async function writeStandalone(compilation, output, title) {
    let html = fillTemplate(template, compilation.html)
        .replace("<title>The MarkBook Example</title>", `<title>${title}</title>`)
        .replace(/<link rel="stylesheet" href="([^"]+)"\s*\/>/g, (_, href) => {
            const path = join(examples, href);
            const css = readFileSync(path, "utf8").replace(
                /url\(["']?([^"')]+\.woff2)["']?\)/g,
                (_, font) => `url("${dataURL(join(dirname(path), font), "font/woff2")}")`,
            );
            return `<style>\n${css}\n</style>`;
        })
        .replace(/<script src="([^"]+)"><\/script>/g, (_, src) => {
            const code = readFileSync(join(examples, src), "utf8").replace(/<\/script/gi, "<\\/script");
            return `<script>\n${code}\n</script>`;
        })
        .replace(/<img\b([^>]*?)\bsrc="([^"]+)"/g, (_, attributes, src) => {
            if (!src.endsWith(".svg")) throw new Error(`Unsupported example image: ${src}`);
            return `<img${attributes}src="${dataURL(join(examples, src), "image/svg+xml")}"`;
        });

    html = html.replace(
        'const defaultBadgeSvg = "";',
        `const defaultBadgeSvg = ${JSON.stringify(readFileSync(join(examples, "images/erm-badge.svg"), "utf8"))};`,
    );
    html = html.replace(
        "</head>",
        `<script id="markbook-mermaid-runtime" type="application/octet-stream">${mermaidRuntime}</script>\n` +
            `<script id="markbook-mermaid-font" type="application/octet-stream">${mermaidFont}</script>\n</head>`,
    );
    for (const match of html.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)) {
        const bundle = await build({
            stdin: { contents: match[1], resolveDir: examples, sourcefile: "book.html.js" },
            bundle: true,
            format: "iife",
            platform: "browser",
            target: "es2022",
            write: false,
        });
        const code = bundle.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
        html = html.replace(match[0], () => `<script type="module">\n${code}\n</script>`);
    }

    html = html.replace(
        /\n<\/head>\n(?=<body\b)/,
        () => `\n<!-- Bundled asset licenses\n${licenses.replace(/-->/g, "--&gt;")}\n-->\n</head>\n`,
    );
    writeFileSync(join(examples, output), html);
    console.log(`examples/${output}`);
}

await writeStandalone(result, "book.built.html", "The MarkBook Example");
await writeStandalone(article, "article.built.html", "MarkBook Article Example");
