import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";

export const categories = ["lexer", "parser", "validation", "synthesis", "typography", "rendering"] as const;

export interface FixtureSource {
    name: string;
    content: string;
}

export interface FixtureResult {
    ast: unknown;
    html: string;
    diagnostics: unknown[];
}

export interface FixtureExpectations {
    ast?: unknown;
    html?: string;
    diagnostics?: unknown;
}

export interface Fixture {
    name: string;
    category: string;
    sources: FixtureSource[];
    expected: FixtureExpectations;
}

export interface FixtureOutcome {
    name: string;
    failures: string[];
    updated: boolean;
}

export type FixtureCompile = (options: { sources: FixtureSource[]; reportInfo: boolean }) => FixtureResult;

const expectedFiles = {
    ast: "expected.ast.json",
    html: "expected.html",
    diagnostics: "expected.diagnostics.json",
} as const;

function isDirectory(path: string): boolean {
    return existsSync(path) && statSync(path).isDirectory();
}

function readSources(directory: string): FixtureSource[] {
    return readdirSync(directory)
        .filter((file) => file.endsWith(".md") && statSync(join(directory, file)).isFile())
        .sort()
        .map((file) => ({ name: file, content: readFileSync(join(directory, file), "utf8") }));
}

function loadSources(dir: string): FixtureSource[] {
    const single = join(dir, "source.md");
    const multiple = join(dir, "sources");
    const reference = join(dir, "sources.json");
    const kinds = [existsSync(single), isDirectory(multiple), existsSync(reference)].filter(Boolean).length;
    if (kinds === 0) throw new Error(`Fixture ${dir} has no sources`);
    if (kinds > 1) throw new Error(`Fixture ${dir} must have exactly one of source.md, sources/ or sources.json`);

    if (existsSync(single)) return [{ name: "source.md", content: readFileSync(single, "utf8") }];

    let directory = multiple;
    if (existsSync(reference)) {
        const { directory: target } = JSON.parse(readFileSync(reference, "utf8")) as { directory?: unknown };
        directory = typeof target === "string" ? resolve(dir, target) : "";
        if (!isDirectory(directory)) throw new Error(`Fixture ${dir} references a missing directory`);
    }
    const sources = readSources(directory);
    if (sources.length === 0) throw new Error(`Fixture ${dir} has no sources`);
    return sources;
}

export function loadFixture(dir: string): Fixture {
    const category = basename(dirname(dir));
    if (!(categories as readonly string[]).includes(category)) {
        throw new Error(`Fixture ${dir} has unknown category "${category}"`);
    }
    const expected: FixtureExpectations = {};
    const ast = join(dir, expectedFiles.ast);
    const html = join(dir, expectedFiles.html);
    const diagnostics = join(dir, expectedFiles.diagnostics);
    if (existsSync(ast)) expected.ast = JSON.parse(readFileSync(ast, "utf8"));
    if (existsSync(html)) expected.html = readFileSync(html, "utf8");
    if (existsSync(diagnostics)) expected.diagnostics = JSON.parse(readFileSync(diagnostics, "utf8"));
    return { name: `${category}/${basename(dir)}`, category, sources: loadSources(dir), expected };
}

function subdirectories(directory: string): string[] {
    if (!isDirectory(directory)) return [];
    return readdirSync(directory)
        .sort()
        .map((name) => join(directory, name))
        .filter(isDirectory);
}

export function discoverFixtures(root: string): string[] {
    return subdirectories(root).flatMap((category) =>
        subdirectories(category).filter(
            (dir) =>
                existsSync(join(dir, "source.md")) ||
                isDirectory(join(dir, "sources")) ||
                existsSync(join(dir, "sources.json")),
        ),
    );
}

export function compareFixture(actual: FixtureResult, expected: FixtureExpectations): string[] {
    const failures: string[] = [];
    if (expected.ast === undefined) failures.push(`missing expected file ${expectedFiles.ast}`);
    else if (!isDeepStrictEqual(actual.ast, expected.ast)) failures.push("ast differs from expected");
    if (expected.html === undefined) failures.push(`missing expected file ${expectedFiles.html}`);
    else if (actual.html !== expected.html) failures.push("html differs from expected");
    if (expected.diagnostics === undefined) failures.push(`missing expected file ${expectedFiles.diagnostics}`);
    else if (!isDeepStrictEqual(actual.diagnostics, expected.diagnostics)) {
        failures.push("diagnostics differ from expected");
    }
    return failures;
}

export function isUpdateMode(env: Record<string, string | undefined>): boolean {
    return env["MARKBOOK_UPDATE_FIXTURES"] === "1";
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

export function checkFixture(dir: string, compile: FixtureCompile, options: { update: boolean }): FixtureOutcome {
    const fixture = loadFixture(dir);
    const actual = compile({ sources: fixture.sources, reportInfo: true });
    if (options.update) {
        writeFileSync(join(dir, expectedFiles.ast), json(actual.ast));
        writeFileSync(join(dir, expectedFiles.html), actual.html);
        writeFileSync(join(dir, expectedFiles.diagnostics), json(actual.diagnostics));
        return { name: fixture.name, failures: [], updated: true };
    }
    return { name: fixture.name, failures: compareFixture(actual, fixture.expected), updated: false };
}
