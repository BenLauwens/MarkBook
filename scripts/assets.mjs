// Copies the pinned example assets (Temml, Paged.js, fonts) into examples/vendor and examples/fonts.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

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
    for (const file of entry.files) copy(join(directory, file.from), file.to);
}

for (const entry of manifest.downloads) {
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
