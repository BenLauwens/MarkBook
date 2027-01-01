// Copies the pinned example assets (Temml, Paged.js, fonts) into examples/vendor and examples/fonts.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { patchPagedJS } from "./pagedjs-compat.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const manifest = JSON.parse(readFileSync(join(root, "scripts/assets.json"), "utf8"));

function copy(from, to) {
    const target = join(root, to);
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(from, target);
    console.log(`  ${to}`);
}

for (const entry of manifest.npm) {
    const directory = join(root, "node_modules", entry.package);
    const installed = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).version;
    if (installed !== entry.version) {
        throw new Error(`${entry.package} ${installed} is installed, the manifest pins ${entry.version}`);
    }
    for (const file of entry.files) {
        if (entry.package === "pagedjs" && file.from === "dist/paged.polyfill.js") {
            const target = join(root, file.to);
            mkdirSync(dirname(target), { recursive: true });
            writeFileSync(target, patchPagedJS(readFileSync(join(directory, file.from), "utf8")));
            console.log(`  ${file.to}`);
        } else copy(join(directory, file.from), file.to);
    }
}

// highlight.js ships CommonJS; wrap the core and the example languages into one browser ES module.
{
    const directory = join(root, "node_modules/highlight.js");
    const installed = JSON.parse(readFileSync(join(directory, "package.json"), "utf8")).version;
    if (installed !== manifest.highlight.version) {
        throw new Error(`highlight.js ${installed} is installed, the manifest pins ${manifest.highlight.version}`);
    }
    const wrap = (file) =>
        `(() => { const module = { exports: {} }; ((module, exports) => {\n${readFileSync(join(directory, file), "utf8")}\n})(module, module.exports); return module.exports; })()`;
    const registrations = manifest.highlight.languages
        .map((name) => `hljs.registerLanguage(${JSON.stringify(name)}, ${wrap(`lib/languages/${name}.js`)});`)
        .join("\n");
    const target = "examples/vendor/highlightjs/highlight.js";
    mkdirSync(dirname(join(root, target)), { recursive: true });
    writeFileSync(join(root, target), `const hljs = ${wrap("lib/core.js")};\n${registrations}\nexport default hljs;\n`);
    console.log(`  ${target}`);
    copy(join(directory, "LICENSE"), "examples/vendor/highlightjs/LICENSE");
}

for (const entry of manifest.downloads) {
    if (!/^\d+\.\d+\.\d+$/.test(entry.version) || !entry.url.includes(`/releases/download/v${entry.version}/`)) {
        throw new Error(`${entry.name}: release URL does not match the pinned version ${entry.version}`);
    }
    if (entry.files.every((file) => existsSync(join(root, file.to)))) {
        console.log(`${entry.name}: present`);
        continue;
    }
    console.log(`${entry.name}: downloading`);
    const curl = spawnSync("curl", ["-fsSL", entry.url], { maxBuffer: 1 << 28 });
    if (curl.status !== 0) throw new Error(`${entry.url}: download failed`);
    const data = curl.stdout;
    const digest = createHash("sha256").update(data).digest("hex");
    if (digest !== entry.sha256) throw new Error(`${entry.name}: checksum mismatch (${digest})`);
    const temp = mkdtempSync(join(tmpdir(), "markbook-"));
    try {
        const archive = join(temp, "archive.tar.gz");
        writeFileSync(archive, data);
        const tar = spawnSync("tar", ["xzf", archive, "-C", temp], { stdio: "inherit" });
        if (tar.status !== 0) throw new Error(`${entry.name}: tar failed`);
        for (const file of entry.files) copy(join(temp, file.from), file.to);
    } finally {
        rmSync(temp, { recursive: true, force: true });
    }
}
