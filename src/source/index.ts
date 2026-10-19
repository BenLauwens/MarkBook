import type { ParseOptions, Position, SourceLocation } from "../types.js";

export interface Source {
    name: string;
    content: string;
    /** Offsets at which each line starts; the first entry is always 0. */
    lineStarts: number[];
}

function lineStartsOf(content: string): number[] {
    const starts = [0];
    for (let i = 0; i < content.length; i++) {
        const char = content.charCodeAt(i);
        if (char === 13 && content.charCodeAt(i + 1) === 10) i++;
        if (char === 10 || char === 13) starts.push(i + 1);
    }
    return starts;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null;
}

export function collectSources(options: ParseOptions): Source[] {
    if (!isRecord(options)) throw new TypeError("options must be an object");
    const { sources } = options;
    if (!Array.isArray(sources)) throw new TypeError("options.sources must be an array");
    if (sources.length === 0) throw new RangeError("options.sources must contain at least one source");
    const { fragment } = options;
    if (fragment !== undefined && typeof fragment !== "boolean")
        throw new TypeError("options.fragment must be a boolean");
    if (fragment === true && sources.length !== 1) throw new RangeError("A fragment requires exactly one source");

    const names = new Set<string>();
    return sources.map((entry: unknown, index) => {
        if (!isRecord(entry)) throw new TypeError(`sources[${index}] must be an object`);
        const { name, content } = entry;
        if (typeof name !== "string") throw new TypeError(`sources[${index}].name must be a string`);
        if (name === "") throw new RangeError(`sources[${index}].name must not be empty`);
        if (typeof content !== "string") throw new TypeError(`sources[${index}].content must be a string`);
        if (names.has(name)) throw new RangeError(`Duplicate source name "${name}"`);
        names.add(name);
        const text = content.startsWith("\uFEFF") ? content.slice(1) : content;
        return { name, content: text, lineStarts: lineStartsOf(text) };
    });
}

export function positionAt(source: Source, offset: number): Position {
    if (!Number.isInteger(offset) || offset < 0 || offset > source.content.length) {
        throw new RangeError(`Offset ${offset} is outside source "${source.name}"`);
    }
    let low = 0;
    let high = source.lineStarts.length - 1;
    while (low < high) {
        const middle = (low + high + 1) >> 1;
        if ((source.lineStarts[middle] as number) <= offset) low = middle;
        else high = middle - 1;
    }
    return { line: low + 1, column: offset - (source.lineStarts[low] as number) + 1, offset };
}

export function locationOf(source: Source, start: number, end: number): SourceLocation {
    if (end < start) throw new RangeError("The end of a location must not precede its start");
    return { source: source.name, start: positionAt(source, start), end: positionAt(source, end) };
}
