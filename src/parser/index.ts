import type {
    Alignment,
    Attributes,
    BlockNode,
    DefinitionEntry,
    DocumentNode,
    Inline,
    ListItemNode,
    NestedSectionNode,
    NodeBase,
    PartNode,
    SectionChild,
    SectionNode,
} from "../ast/index.js";
import { diagnosticCatalog } from "../diagnostics/index.js";
import { tokenize } from "../lexer/index.js";
import { locationOf, type Source } from "../source/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";

/** A run of source text, one entry per line, from which inline content is parsed. */
export interface InlineSpan {
    source: Source;
    parts: { start: number; end: number }[];
}

export type InlineParser = (span: InlineSpan, diagnostics: Diagnostic[]) => Inline;

export interface ParserOptions {
    parseInline?: InlineParser;
    fragment?: boolean;
}

export interface ParseResult {
    document: DocumentNode;
    diagnostics: Diagnostic[];
}

/** Containers nest at most this deep; deeper content is kept as a paragraph. */
const MAX_DEPTH = 64;

export const TOP_LEVEL_SECTION_TYPES: ReadonlySet<string> = new Set([
    "halftitlepage",
    "titlepage",
    "copyright-page",
    "dedication",
    "chapter",
    "instructions",
    "meta-data",
    "slides",
    "appendix",
    "bibliography",
    "glossary",
    "preface",
    "foreword",
    "introduction",
    "index",
    "toc",
    "acknowledgments",
    "afterword",
    "conclusion",
    "colophon",
]);

function nestedSectionType(context: Context, item: HeadingItem): string | undefined {
    const sectionType = takeNamed(item.attributes, "data-type");
    if (sectionType !== "chapter") return sectionType;
    const range = item.attributeRange ?? { start: item.start, end: item.end };
    report(context, "SECTION_INVALID_TYPE", range, 'Section type "chapter" is only valid on a level-1 heading');
    return undefined;
}

function reportOutsideSubsection(context: Context, parent: Open, item: HeadingItem): void {
    if (parent.node.type !== "nestedSection" || !parent.node.attributes?.classes?.includes("outside")) return;
    report(
        context,
        "OUTSIDE_SECTION_HAS_SUBSECTIONS",
        { start: item.start, end: item.end },
        "A section with .outside cannot contain subsections",
    );
}

export function spanText(span: InlineSpan): string {
    return span.parts.map((part) => span.source.content.slice(part.start, part.end)).join("\n");
}

/** Placeholder inline parser: one text node with the raw text. */
export const plainInline: InlineParser = (span) => {
    const text = spanText(span);
    const first = span.parts[0];
    const last = span.parts[span.parts.length - 1];
    if (text === "" || !first || !last) return [];
    return [{ type: "text", value: text, location: locationOf(span.source, first.start, last.end) }];
};

type Kind = string;

interface Line {
    text: string;
    /** Source offset of the first character of `text`. */
    start: number;
    /** The line terminator that followed the line in the source. */
    eol: string;
    kind: Kind;
}

type RawLine = Omit<Line, "kind">;

interface Range {
    start: number;
    end: number;
}

interface Context {
    source: Source;
    diagnostics: Diagnostic[];
    parseInline: InlineParser;
}

interface AttributeBlock {
    attributes: Attributes;
    /** Source ranges of the quoted or bare values, by attribute name. */
    values: Record<string, Range>;
}

interface Pending extends Range {
    block: AttributeBlock;
}

interface HeadingItem {
    type: "heading";
    level: number;
    title: Inline;
    attributes: Attributes | undefined;
    attributeRange: Range | undefined;
    start: number;
    end: number;
}

type Item = BlockNode | HeadingItem;

const endOf = (line: Line) => line.start + line.text.length;
const isBlank = (line: Line) => line.text.trim() === "";

function indentOf(text: string): number {
    let columns = 0;
    for (const char of text) {
        if (char === " ") columns++;
        else if (char === "\t") columns += 4;
        else break;
    }
    return columns;
}

/** Removes up to `columns` columns of leading whitespace. */
function strip(line: Line, columns: number): RawLine {
    let index = 0;
    let used = 0;
    while (index < line.text.length && used < columns) {
        const char = line.text[index];
        if (char === " ") used++;
        else if (char === "\t") used += 4;
        else break;
        index++;
    }
    return slice(line, index);
}

function slice(line: Line, from: number): RawLine {
    return { text: line.text.slice(from), start: line.start + from, eol: line.eol };
}

function trimmed(line: RawLine | Line, from = 0, to = line.text.length): Range {
    let start = from;
    let end = to;
    while (start < end && /\s/.test(line.text[start] as string)) start++;
    while (end > start && /\s/.test(line.text[end - 1] as string)) end--;
    return { start: line.start + start, end: line.start + end };
}

function lexKinds(texts: RawLine[]): Line[] {
    const content = texts.map((line) => line.text).join("\n");
    const virtual: Source = { name: "virtual", content, lineStarts: [0] };
    const kinds: Kind[] = texts.map(() => "EMPTY");
    let index = 0;
    for (const token of tokenize(virtual).tokens) {
        if (token.type === "EOL") index++;
        else kinds[index] = token.type === "BLANK" ? "EMPTY" : token.type;
    }
    return texts.map((line, i) => ({ ...line, kind: kinds[i] as Kind }));
}

function sourceLines(source: Source): Line[] {
    const { content, lineStarts } = source;
    const texts: RawLine[] = [];
    for (let i = 0; i < lineStarts.length; i++) {
        const start = lineStarts[i] as number;
        const next = lineStarts[i + 1];
        let end = next ?? content.length;
        let eol = "";
        if (next !== undefined) {
            eol = content[end - 1] === "\n" && content[end - 2] === "\r" ? "\r\n" : (content[end - 1] as string);
            end -= eol.length;
        } else if (start === content.length && i > 0) {
            break;
        }
        texts.push({ text: content.slice(start, end), start, eol });
    }
    return lexKinds(texts);
}

function report(context: Context, code: string, range: Range, message: string): void {
    context.diagnostics.push({
        severity: diagnosticCatalog[code] ?? "error",
        code,
        message,
        location: locationOf(context.source, range.start, range.end),
    });
}

const location = (context: Context, start: number, end: number): SourceLocation =>
    locationOf(context.source, start, end);

function make<T extends NodeBase>(
    context: Context,
    type: T["type"],
    fields: Record<string, unknown>,
    attributes: Attributes | undefined,
    range: Range | undefined,
): T {
    const node: Record<string, unknown> = { type };
    for (const [key, value] of Object.entries(fields)) {
        if (value !== undefined) node[key] = value;
    }
    if (attributes && Object.keys(attributes).length > 0) node.attributes = attributes;
    if (range) node.location = location(context, range.start, range.end);
    return node as unknown as T;
}

function inline(context: Context, parts: Range[]): Inline {
    return context.parseInline({ source: context.source, parts }, context.diagnostics);
}

const attributeItem = /#([^\s#."=]+)|\.([^\s#."=]+)|([^\s=#."][^\s="]*)=(?:"([^"]*)"|([^\s"]*))/dg;

function parseAttributes(line: Line): AttributeBlock {
    const open = line.text.indexOf("{");
    const close = line.text.lastIndexOf("}");
    const inner = line.text.slice(open + 1, close);
    const base = line.start + open + 1;
    const attributes: Attributes = {};
    const values: Record<string, Range> = {};
    for (const match of inner.matchAll(attributeItem)) {
        const indices = match.indices as unknown as ([number, number] | undefined)[];
        if (match[1] !== undefined) {
            attributes.id = match[1];
        } else if (match[2] !== undefined) {
            (attributes.classes ??= []).push(match[2]);
        } else if (match[3] !== undefined) {
            const value = match[4] ?? match[5] ?? "";
            const range = (indices[4] ?? indices[5]) as [number, number];
            (attributes.named ??= {})[match[3]] = value;
            values[match[3]] = { start: base + range[0], end: base + range[1] };
        }
    }
    return { attributes, values };
}

/** Removes a named attribute, dropping the container when it becomes empty. */
function takeNamed(attributes: Attributes | undefined, name: string): string | undefined {
    const named = attributes?.named;
    if (!attributes || !named || !(name in named)) return undefined;
    const value = named[name];
    delete named[name];
    if (Object.keys(named).length === 0) delete attributes.named;
    return value;
}

function paragraphEnd(lines: Line[], from: number, headings: boolean): number {
    let end = from + 1;
    while (end < lines.length) {
        const line = lines[end] as Line;
        if (isBlank(line)) break;
        switch (line.kind) {
            case "ATTRIBUTES":
            case "FENCE_OPEN":
            case "ADMONITION":
            case "ENVIRONMENT_OPEN":
            case "ENVIRONMENT_CLOSE":
            case "FOOTNOTE_DEF":
            case "QUOTE":
            case "TABLE_ROW":
            case "LIST_ITEM":
            case "DEFINITION":
                return end;
            case "HEADING":
                if (headings && indentOf(line.text) < 4) return end;
        }
        end++;
    }
    return end;
}

const imageOnly = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/d;

function paragraphNode(context: Context, lines: Line[], block: AttributeBlock | undefined): BlockNode {
    const attributes = block?.attributes;
    const parts = lines.map((line) => trimmed(line));
    const range = { start: (parts[0] as Range).start, end: (parts[parts.length - 1] as Range).end };
    const text = parts.map((part) => context.source.content.slice(part.start, part.end)).join("\n");
    const image = imageOnly.exec(text);
    if (image && lines.length === 1) {
        const linkTitle = (image as unknown as { indices: ([number, number] | undefined)[] }).indices[3];
        if (linkTitle) {
            report(
                context,
                "IMAGE_TITLE_NOT_ALLOWED",
                { start: range.start + linkTitle[0], end: range.start + linkTitle[1] },
                'The title of an image is written as an attribute: {title="..."}',
            );
        }
        const title = takeNamed(attributes, "title");
        const titleRange = block?.values.title;
        return make(
            context,
            "figure",
            {
                src: image[2],
                alt: image[1],
                caption:
                    title !== undefined && titleRange && title.length > 0 ? inline(context, [titleRange]) : undefined,
            },
            attributes,
            range,
        );
    }
    return make(context, "paragraph", { children: inline(context, parts) }, attributes, range);
}

type Cell = Range;

function hasUnescapedPipe(text: string): boolean {
    for (let i = 0; i < text.length; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === "|") return true;
    }
    return false;
}

function splitCells(text: string): Cell[] {
    let from = 0;
    let to = text.length;
    while (from < to && /\s/.test(text[from] as string)) from++;
    while (to > from && /\s/.test(text[to - 1] as string)) to--;
    if (text[from] === "|") from++;
    if (to > from && text[to - 1] === "|") {
        let slashes = 0;
        while (text[to - 2 - slashes] === "\\") slashes++;
        if (slashes % 2 === 0) to--;
    }
    const cells: Cell[] = [];
    let cellStart = from;
    for (let i = from; i < to; i++) {
        if (text[i] === "\\") i++;
        else if (text[i] === "|") {
            cells.push({ start: cellStart, end: i });
            cellStart = i + 1;
        }
    }
    cells.push({ start: cellStart, end: to });
    return cells;
}

const separatorCell = /^:?-+:?$/;

function separatorOf(text: string): Alignment[] | undefined {
    if (!text.includes("|")) return undefined;
    const aligns: Alignment[] = [];
    for (const cell of splitCells(text)) {
        const value = text.slice(cell.start, cell.end).trim();
        if (!separatorCell.test(value)) return undefined;
        const left = value.startsWith(":");
        const right = value.endsWith(":");
        aligns.push(left && right ? "center" : left ? "left" : right ? "right" : null);
    }
    return aligns;
}

function isTableLine(line: Line): boolean {
    return line.kind === "TABLE_ROW" || (line.kind === "TEXT" && hasUnescapedPipe(line.text));
}

function tableStarts(lines: Line[], i: number): boolean {
    const line = lines[i] as Line;
    if (line.kind === "TABLE_ROW") return true;
    const next = lines[i + 1];
    return (
        line.kind === "TEXT" &&
        hasUnescapedPipe(line.text) &&
        next !== undefined &&
        separatorOf(next.text) !== undefined
    );
}

// Literal spans keep their backslashes, so an escaped pipe of a table cell is unescaped here.
function unescapePipes(nodes: Inline): Inline {
    for (const node of nodes) {
        if (node.type === "inlineCode") node.value = node.value.replace(/\\\|/g, "|");
        else if (node.type === "inlineMath") node.tex = node.tex.replace(/\\\|/g, "|");
        else if ("children" in node) unescapePipes(node.children);
    }
    return nodes;
}

function parseTable(
    context: Context,
    lines: Line[],
    i: number,
    block: AttributeBlock | undefined,
): { node: BlockNode; next: number } {
    const attributes = block?.attributes;
    let end = i;
    while (end < lines.length && isTableLine(lines[end] as Line) && !isBlank(lines[end] as Line)) end++;
    const rowOf = (line: Line): Inline[] =>
        splitCells(line.text).map((cell) => unescapePipes(inline(context, [trimmed(line, cell.start, cell.end)])));
    const header = lines[i] as Line;
    const headerCells = rowOf(header);
    const separatorLine = lines[i + 1];
    const align = separatorLine && end > i + 1 ? separatorOf(separatorLine.text) : undefined;
    let problem: { line: Line; message: string } | undefined;
    if (!align) {
        problem = { line: header, message: "The table has no separator row" };
    } else if (align.length !== headerCells.length) {
        problem = {
            line: separatorLine as Line,
            message: "The separator row has a different number of cells than the header",
        };
    }
    const bodyFrom = align ? i + 2 : i + 1;
    const rows: Inline[][] = [];
    for (let k = bodyFrom; k < end; k++) {
        const row = rowOf(lines[k] as Line);
        if (row.length !== headerCells.length && !problem) {
            problem = { line: lines[k] as Line, message: "The row has a different number of cells than the header" };
        }
        rows.push(row);
    }
    if (problem) {
        report(context, "TABLE_STRUCTURE_INVALID", trimmed(problem.line), problem.message);
    }
    const last = lines[end - 1] as Line;
    const title = takeNamed(attributes, "title");
    const titleRange = block?.values.title;
    const node = make<BlockNode>(
        context,
        "table",
        {
            align: headerCells.map((_, index) => align?.[index] ?? null),
            header: headerCells,
            rows,
            caption: title !== undefined && titleRange && title.length > 0 ? inline(context, [titleRange]) : undefined,
        },
        attributes,
        { start: trimmed(header).start, end: trimmed(last).end },
    );
    return { node, next: end };
}

const markerPattern = /^[ \t]*(?:([*+-])|(\d+)([.)]))[ \t]+/;

function styleOf(text: string): string | undefined {
    const match = markerPattern.exec(text);
    return match ? (match[1] ?? `n${match[3]}`) : undefined;
}

function collectBody(context: Context, lines: Line[], i: number): { body: RawLine[]; next: number } {
    let first = i + 1;
    while (first < lines.length && isBlank(lines[first] as Line)) first++;
    const firstLine = lines[first];
    if (!firstLine || indentOf(firstLine.text) < 4) return { body: [], next: i + 1 };
    if (first === i + 1) {
        report(
            context,
            "PARSE_UNEXPECTED_TOKEN",
            trimmed(firstLine),
            "A blank line is required before the indented block",
        );
    }
    const body: RawLine[] = [];
    let k = first;
    while (k < lines.length) {
        const line = lines[k] as Line;
        if (isBlank(line)) {
            let next = k;
            while (next < lines.length && isBlank(lines[next] as Line)) next++;
            const following = lines[next];
            if (!following || indentOf(following.text) < 4) break;
            for (; k < next; k++) body.push(strip(lines[k] as Line, 4));
            continue;
        }
        if (indentOf(line.text) < 4) break;
        body.push(strip(line, 4));
        k++;
    }
    return { body, next: k };
}

function blocksOf(context: Context, raw: RawLine[], depth: number): BlockNode[] {
    return parseBlocks(context, lexKinds(raw), false, depth + 1) as BlockNode[];
}

function listNode(
    context: Context,
    lines: Line[],
    i: number,
    depth: number,
    attributes: Attributes | undefined,
): { node: BlockNode; next: number } {
    const firstLine = lines[i] as Line;
    const base = indentOf(firstLine.text);
    const style = styleOf(firstLine.text);
    const firstMarker = markerPattern.exec(firstLine.text) as RegExpExecArray;
    const ordered = firstMarker[2] !== undefined;
    const items: ListItemNode[] = [];
    let blankBetween = false;
    let j = i;
    let next = i;
    for (;;) {
        const line = lines[j] as Line;
        const marker = markerPattern.exec(line.text) as RegExpExecArray;
        const itemLines: RawLine[] = [slice(line, marker[0].length)];
        let k = j + 1;
        let previous: Kind = "LIST_ITEM";
        let reported = false;
        while (k < lines.length) {
            const current = lines[k] as Line;
            if (isBlank(current)) {
                let after = k;
                while (after < lines.length && isBlank(lines[after] as Line)) after++;
                const following = lines[after];
                if (!following || indentOf(following.text) <= base) break;
                for (; k < after; k++) itemLines.push(strip(lines[k] as Line, 4));
                previous = "EMPTY";
                continue;
            }
            const indent = indentOf(current.text);
            if (indent > base) {
                if ((indent - base) % 4 !== 0 && !reported) {
                    reported = true;
                    report(
                        context,
                        "LIST_INVALID_INDENTATION",
                        trimmed(current),
                        "Content of a list item is indented by four spaces per level",
                    );
                }
                itemLines.push(strip(current, 4));
            } else if (current.kind === "TEXT" && (previous === "TEXT" || previous === "LIST_ITEM")) {
                itemLines.push(strip(current, indent));
            } else {
                break;
            }
            previous = current.kind;
            k++;
        }
        let lastContent = itemLines.length - 1;
        while (lastContent > 0 && (itemLines[lastContent] as RawLine).text.trim() === "") lastContent--;
        const lastLine = itemLines[lastContent] as RawLine;
        const itemStart = line.start + (line.text.length - line.text.trimStart().length);
        items.push(
            make<ListItemNode>(context, "listItem", { children: blocksOf(context, itemLines, depth) }, undefined, {
                start: itemStart,
                end: Math.max(trimmed(lastLine).end, line.start + marker[0].length),
            }),
        );
        next = k;
        let sibling = k;
        while (sibling < lines.length && isBlank(lines[sibling] as Line)) sibling++;
        const candidate = lines[sibling];
        if (
            candidate &&
            candidate.kind === "LIST_ITEM" &&
            indentOf(candidate.text) === base &&
            styleOf(candidate.text) === style
        ) {
            if (sibling > k) blankBetween = true;
            j = sibling;
            continue;
        }
        break;
    }
    const tight =
        !blankBetween && items.every((item) => item.children.filter((child) => child.type !== "list").length <= 1);
    const first = items[0] as ListItemNode;
    const last = items[items.length - 1] as ListItemNode;
    const node = make<BlockNode>(
        context,
        "list",
        {
            ordered,
            start: ordered ? Number.parseInt(firstMarker[2] as string, 10) : undefined,
            tight,
            children: items,
        },
        attributes,
        { start: (first.location as SourceLocation).start.offset, end: (last.location as SourceLocation).end.offset },
    );
    return { node, next };
}

function definitionList(
    context: Context,
    lines: Line[],
    i: number,
    firstDefinition: number,
    attributes: Attributes | undefined,
): { node: BlockNode; next: number } {
    const entries: DefinitionEntry[] = [];
    let termsFrom = i;
    let definitionAt = firstDefinition;
    let next = firstDefinition;
    let end = 0;
    for (;;) {
        const terms = lines.slice(termsFrom, definitionAt).map((line) => inline(context, [trimmed(line)]));
        const definitionLine = lines[definitionAt] as Line;
        const colon = /^[ \t]*:[ \t]+/.exec(definitionLine.text) as RegExpExecArray;
        const parts = [trimmed(definitionLine, colon[0].length)];
        let k = definitionAt + 1;
        while (k < lines.length) {
            const line = lines[k] as Line;
            if (isBlank(line) || line.kind !== "TEXT" || indentOf(line.text) < 4) break;
            parts.push(trimmed(line));
            k++;
        }
        entries.push({ terms, definition: inline(context, parts) });
        end = (parts[parts.length - 1] as Range).end;
        next = k;
        let q = k;
        while (q < lines.length && isBlank(lines[q] as Line)) q++;
        let r = q;
        while (r < lines.length && lines[r]?.kind === "TEXT" && !isBlank(lines[r] as Line)) r++;
        if (r > q && lines[r]?.kind === "DEFINITION") {
            termsFrom = q;
            definitionAt = r;
            continue;
        }
        break;
    }
    const node = make<BlockNode>(context, "definitionList", { entries }, attributes, {
        start: trimmed(lines[i] as Line).start,
        end,
    });
    return { node, next };
}

function environmentNode(
    context: Context,
    lines: Line[],
    i: number,
    depth: number,
    attributes: Attributes | undefined,
): { node: BlockNode; next: number } {
    const open = lines[i] as Line;
    let level = 1;
    let k = i + 1;
    while (k < lines.length) {
        const kind = (lines[k] as Line).kind;
        if (kind === "ENVIRONMENT_OPEN") level++;
        else if (kind === "ENVIRONMENT_CLOSE" && --level === 0) break;
        k++;
    }
    const closed = k < lines.length ? (lines[k] as Line) : undefined;
    if (!closed) {
        report(context, "PARSE_UNTERMINATED_ENVIRONMENT", trimmed(open), "The environment has no closing :::");
    }
    const match = /^:::\s+([a-z][a-z0-9-]*)(?:\s+"([^"]*)")?$/.exec(open.text.trim()) as RegExpExecArray;
    const quote = open.text.indexOf('"');
    const title =
        match[2] !== undefined && match[2] !== ""
            ? inline(context, [{ start: open.start + quote + 1, end: open.start + quote + 1 + match[2].length }])
            : undefined;
    const body = lines.slice(i + 1, k);
    const lastBody = body.filter((line) => !isBlank(line)).pop();
    const range = { start: trimmed(open).start, end: trimmed(closed ?? lastBody ?? open).end };
    const node = make<BlockNode>(
        context,
        "environment",
        { kind: match[1], title, children: parseBlocks(context, body, false, depth + 1) },
        attributes,
        range,
    );
    return { node, next: closed ? k + 1 : k };
}

function fenceNode(
    context: Context,
    lines: Line[],
    i: number,
    block: AttributeBlock | undefined,
): { node: BlockNode; next: number } {
    const attributes = block?.attributes;
    const open = lines[i] as Line;
    let k = i + 1;
    const body: Line[] = [];
    let closed: Line | undefined;
    while (k < lines.length) {
        const line = lines[k] as Line;
        k++;
        if (line.kind === "FENCE_CLOSE") {
            closed = line;
            break;
        }
        body.push(line);
    }
    const text = body.map((line, index) => line.text + (index < body.length - 1 ? line.eol : "")).join("");
    const info = open.text.trim().replace(/^`+/, "").trim();
    const last = closed ?? body[body.length - 1] ?? open;
    const range = { start: trimmed(open).start, end: trimmed(last).end };
    const title = info === "mermaid" ? takeNamed(attributes, "title") : undefined;
    const titleRange = block?.values.title;
    const node =
        info === "math"
            ? make<BlockNode>(context, "equation", { tex: text }, attributes, range)
            : info === "mermaid"
              ? make<BlockNode>(
                    context,
                    "figure",
                    {
                        mermaid: text,
                        caption: title && titleRange ? inline(context, [titleRange]) : undefined,
                    },
                    attributes,
                    range,
                )
              : make<BlockNode>(
                    context,
                    "programListing",
                    { language: info === "" ? undefined : info, text },
                    attributes,
                    range,
                );
    return { node, next: k };
}

function parseBlocks(context: Context, lines: Line[], headings: boolean, depth: number): Item[] {
    const out: Item[] = [];
    if (depth > MAX_DEPTH) {
        const content = lines.filter((line) => !isBlank(line));
        if (content.length > 0) {
            report(context, "PARSE_UNEXPECTED_TOKEN", trimmed(content[0] as Line), "Containers are nested too deeply");
            out.push(paragraphNode(context, content, undefined));
        }
        return out;
    }
    let pending: Pending | undefined;
    const orphan = () => {
        if (pending) {
            report(context, "ATTRIBUTE_ORPHANED", pending, "The attribute block is not followed directly by a block");
            pending = undefined;
        }
    };
    const take = (): AttributeBlock | undefined => {
        const block = pending?.block;
        pending = undefined;
        return block;
    };

    let i = 0;
    while (i < lines.length) {
        const line = lines[i] as Line;
        if (isBlank(line)) {
            orphan();
            i++;
            continue;
        }
        switch (line.kind) {
            case "ATTRIBUTES": {
                const range = trimmed(line);
                if (pending) {
                    report(context, "ATTRIBUTE_MULTIPLE_BLOCKS", range, "A block has more than one attribute block");
                } else {
                    pending = { ...range, block: parseAttributes(line) };
                }
                i++;
                continue;
            }
            case "HEADING": {
                if (!headings || indentOf(line.text) >= 4) break;
                const match = /^[ \t]*(#{1,6})[ \t]+(.*?)[ \t]*$/d.exec(line.text) as RegExpExecArray & {
                    indices: [number, number][];
                };
                const titleRange = match.indices[2] as [number, number];
                const hidden = /(?:^|[ \t]+)\{\.hidden\}$/.exec(match[2] as string);
                const range = trimmed(line);
                const attributeRange = pending ? { start: pending.start, end: pending.end } : undefined;
                const block = take();
                const attributes = block?.attributes;
                const headingAttributes = hidden
                    ? { ...attributes, classes: [...(attributes?.classes ?? []), "hidden"] }
                    : attributes;
                out.push({
                    type: "heading",
                    level: (match[1] as string).length,
                    title: inline(context, [
                        {
                            start: line.start + titleRange[0],
                            end: line.start + titleRange[0] + (hidden?.index ?? titleRange[1] - titleRange[0]),
                        },
                    ]),
                    attributes: headingAttributes,
                    attributeRange,
                    start: range.start,
                    end: range.end,
                });
                i++;
                continue;
            }
            case "FENCE_OPEN": {
                const result = fenceNode(context, lines, i, take());
                out.push(result.node);
                i = result.next;
                continue;
            }
            case "ENVIRONMENT_OPEN": {
                const result = environmentNode(context, lines, i, depth, take()?.attributes);
                out.push(result.node);
                i = result.next;
                continue;
            }
            case "ENVIRONMENT_CLOSE": {
                orphan();
                report(context, "PARSE_UNEXPECTED_TOKEN", trimmed(line), "A closing ::: has no matching opening line");
                i++;
                continue;
            }
            case "ADMONITION":
            case "FOOTNOTE_DEF": {
                const range = trimmed(line);
                const text = line.text.trim();
                const { body, next } = collectBody(context, lines, i);
                const attributes = take()?.attributes;
                let node: BlockNode | undefined;
                if (line.kind === "ADMONITION") {
                    const match = /^!!!\s+([a-z][a-z0-9-]*)(?:\s+"([^"]*)")?$/.exec(text);
                    if (match) {
                        const quote = line.text.indexOf('"');
                        const title =
                            match[2] !== undefined && match[2] !== ""
                                ? inline(context, [
                                      { start: line.start + quote + 1, end: line.start + quote + 1 + match[2].length },
                                  ])
                                : undefined;
                        node = make(
                            context,
                            "admonition",
                            { kind: match[1], title, children: blocksOf(context, body, depth) },
                            attributes,
                            range,
                        );
                    }
                } else {
                    const match = /^\[\^([^\]\s]+)\]:$/.exec(text);
                    if (match) {
                        node = make(
                            context,
                            "footnoteDefinition",
                            { label: match[1], children: blocksOf(context, body, depth) },
                            attributes,
                            range,
                        );
                    }
                }
                if (node) {
                    const lastBody =
                        body.length > 0
                            ? (body.filter((raw) => raw.text.trim() !== "").pop() as RawLine | undefined)
                            : undefined;
                    if (lastBody) {
                        (node as { location: SourceLocation }).location = location(
                            context,
                            range.start,
                            trimmed(lastBody).end,
                        );
                    }
                    out.push(node);
                    i = next;
                    continue;
                }
                break;
            }
            case "HTML": {
                if (pending) {
                    report(context, "ATTRIBUTE_ON_RAW_HTML", pending, "Attribute blocks cannot precede raw HTML");
                    pending = undefined;
                }
                let k = i;
                while (k < lines.length && !isBlank(lines[k] as Line)) k++;
                const html = lines
                    .slice(i, k)
                    .map((entry, index, all) => entry.text + (index < all.length - 1 ? entry.eol : ""))
                    .join("");
                out.push(
                    make(context, "rawHtml", { html }, undefined, {
                        start: line.start,
                        end: endOf(lines[k - 1] as Line),
                    }),
                );
                i = k;
                continue;
            }
            case "QUOTE": {
                let k = i;
                const inner: RawLine[] = [];
                while (k < lines.length && (lines[k] as Line).kind === "QUOTE") {
                    const entry = lines[k] as Line;
                    const marker = /^[ \t]*>[ \t]?/.exec(entry.text) as RegExpExecArray;
                    inner.push(slice(entry, marker[0].length));
                    k++;
                }
                const block = take();
                const attributes = block?.attributes;
                const attribution = takeNamed(attributes, "attribution");
                const valueRange = block?.values.attribution;
                const node = make<BlockNode>(
                    context,
                    "blockquote",
                    {
                        children: blocksOf(context, inner, depth),
                        attribution:
                            attribution !== undefined && valueRange ? inline(context, [valueRange]) : undefined,
                    },
                    attributes,
                    { start: trimmed(line).start, end: trimmed(lines[k - 1] as Line).end },
                );
                out.push(node);
                i = k;
                continue;
            }
            case "LIST_ITEM": {
                const result = listNode(context, lines, i, depth, take()?.attributes);
                out.push(result.node);
                i = result.next;
                continue;
            }
        }

        if (tableStarts(lines, i)) {
            const result = parseTable(context, lines, i, take());
            out.push(result.node);
            i = result.next;
            continue;
        }
        const end = paragraphEnd(lines, i, headings);
        const run = lines.slice(i, end);
        if (lines[end]?.kind === "DEFINITION" && run.every((entry) => entry.kind === "TEXT")) {
            const result = definitionList(context, lines, i, end, take()?.attributes);
            out.push(result.node);
            i = result.next;
            continue;
        }
        out.push(paragraphNode(context, run, take()));
        i = end;
    }
    orphan();
    return out;
}

interface Open {
    node: SectionNode | NestedSectionNode;
    level: number;
    start: number;
    end: number;
}

interface SourceResult {
    section: SectionNode;
    part: string | undefined;
}

function openTopSection(context: Context, first: HeadingItem): { open: Open; part: string | undefined } {
    const attributes: Attributes = { ...first.attributes };
    if (attributes.named) attributes.named = { ...attributes.named };
    const range = first.attributeRange ?? { start: first.start, end: first.end };
    const rawType = takeNamed(attributes, "data-type");
    const sectionType = rawType ?? "chapter";
    if (!TOP_LEVEL_SECTION_TYPES.has(sectionType)) {
        report(context, "SECTION_INVALID_TYPE", range, `Unknown section type "${sectionType}"`);
    }
    const toc = attributes.named?.["toc-level"];
    let tocLevel: number | undefined;
    if (toc !== undefined && /^\d+$/.test(toc)) {
        tocLevel = Number.parseInt(toc, 10);
        takeNamed(attributes, "toc-level");
    }
    const part = takeNamed(attributes, "part");
    const node = make<SectionNode>(
        context,
        "section",
        { sectionType, title: first.title, tocLevel, children: [] },
        attributes,
        undefined,
    );
    return { open: { node, level: 0, start: first.attributeRange?.start ?? first.start, end: first.end }, part };
}

function parseSource(source: Source, parseInline: InlineParser, diagnostics: Diagnostic[]): SourceResult {
    const lexed = tokenize(source);
    const context: Context = { source, diagnostics: [], parseInline };
    const items = parseBlocks(context, sourceLines(source), true, 0);

    const finish = (open: Open) => {
        (open.node as { location?: SourceLocation }).location = location(context, open.start, open.end);
    };
    const touch = (stack: Open[], end: number) => {
        for (const open of stack) open.end = Math.max(open.end, end);
    };

    let part: string | undefined;
    const first = items[0];
    let top: Open;
    let index = 0;
    if (first && first.type === "heading" && first.level === 1) {
        const opened = openTopSection(context, first);
        top = opened.open;
        part = opened.part;
        index = 1;
    } else {
        const range = first ? { start: locationStart(first), end: locationEnd(first) } : { start: 0, end: 0 };
        report(context, "SECTION_MISSING_H1", range, "The source does not start with a level-1 heading");
        const node = make<SectionNode>(
            context,
            "section",
            { sectionType: "chapter", title: [], children: [] },
            undefined,
            undefined,
        );
        top = { node, level: 0, start: 0, end: 0 };
    }

    const stack: Open[] = [top];
    for (; index < items.length; index++) {
        const item = items[index] as Item;
        if (item.type !== "heading") {
            const parent = stack[stack.length - 1] as Open;
            parent.node.children.push(item as SectionChild);
            touch(stack, locationEnd(item));
            continue;
        }
        let level = item.level;
        if (level === 1) {
            report(
                context,
                "SECTION_MULTIPLE_H1",
                { start: item.start, end: item.end },
                "A source has exactly one level-1 heading",
            );
            level = 2;
        }
        const nested = level - 1;
        const current = (stack[stack.length - 1] as Open).level;
        if (nested > current + 1) {
            report(context, "SECTION_LEVEL_SKIP", { start: item.start, end: item.end }, "A heading level is skipped");
        }
        while (stack.length > 1 && (stack[stack.length - 1] as Open).level >= nested) {
            finish(stack.pop() as Open);
        }
        const parent = stack[stack.length - 1] as Open;
        reportOutsideSubsection(context, parent, item);
        const node = make<NestedSectionNode>(
            context,
            "nestedSection",
            { level: nested, sectionType: nestedSectionType(context, item), title: item.title, children: [] },
            item.attributes,
            undefined,
        );
        parent.node.children.push(node);
        const start = item.attributeRange?.start ?? item.start;
        stack.push({ node, level: nested, start, end: item.end });
        touch(stack, item.end);
    }
    while (stack.length > 0) finish(stack.pop() as Open);

    diagnostics.push(...[...lexed.diagnostics, ...context.diagnostics].sort(byOffset));
    return { section: top.node as SectionNode, part };
}

/** A fragment has no document structure: level-1 headings open top-level sections, other content sits in a "fragment" wrapper. */
function parseFragment(source: Source, parseInline: InlineParser, diagnostics: Diagnostic[]): SectionNode[] {
    const lexed = tokenize(source);
    const context: Context = { source, diagnostics: [], parseInline };
    const items = parseBlocks(context, sourceLines(source), true, 0);
    const sections: SectionNode[] = [];
    let stack: Open[] = [];
    let seenHeading = false;

    const finish = (open: Open) => {
        (open.node as { location?: SourceLocation }).location = location(context, open.start, open.end);
    };
    const touch = (end: number) => {
        for (const open of stack) open.end = Math.max(open.end, end);
    };
    const close = () => {
        while (stack.length > 0) finish(stack.pop() as Open);
    };
    const wrapper = (): Open => {
        const node = make<SectionNode>(
            context,
            "section",
            { sectionType: "fragment", title: [], children: [] },
            undefined,
            undefined,
        );
        return { node, level: 0, start: 0, end: 0 };
    };

    for (const item of items) {
        if (item.type !== "heading") {
            if (stack.length === 0) {
                stack = [wrapper()];
                sections.push(stack[0]?.node as SectionNode);
            }
            (stack[stack.length - 1] as Open).node.children.push(item as SectionChild);
            touch(locationEnd(item));
            continue;
        }
        if (item.level === 1) {
            close();
            const { open } = openTopSection(context, item);
            stack = [open];
            sections.push(open.node as SectionNode);
            seenHeading = true;
            continue;
        }
        if (stack.length === 0) {
            stack = [wrapper()];
            sections.push(stack[0]?.node as SectionNode);
        }
        const nested = item.level - 1;
        const current = (stack[stack.length - 1] as Open).level;
        if (seenHeading && nested > current + 1) {
            report(context, "SECTION_LEVEL_SKIP", { start: item.start, end: item.end }, "A heading level is skipped");
        }
        seenHeading = true;
        while (stack.length > 1 && (stack[stack.length - 1] as Open).level >= nested) {
            finish(stack.pop() as Open);
        }
        const parent = stack[stack.length - 1] as Open;
        reportOutsideSubsection(context, parent, item);
        const node = make<NestedSectionNode>(
            context,
            "nestedSection",
            { level: nested, sectionType: nestedSectionType(context, item), title: item.title, children: [] },
            item.attributes,
            undefined,
        );
        parent.node.children.push(node);
        stack.push({ node, level: nested, start: item.attributeRange?.start ?? item.start, end: item.end });
        touch(item.end);
    }
    close();

    diagnostics.push(...[...lexed.diagnostics, ...context.diagnostics].sort(byOffset));
    return sections;
}

function byOffset(a: Diagnostic, b: Diagnostic): number {
    return (a.location?.start.offset ?? 0) - (b.location?.start.offset ?? 0);
}

function locationStart(item: Item): number {
    return item.type === "heading" ? item.start : (item.location as SourceLocation).start.offset;
}

function locationEnd(item: Item): number {
    return item.type === "heading" ? item.end : (item.location as SourceLocation).end.offset;
}

export function parseDocument(sources: Source[], options: ParserOptions = {}): ParseResult {
    const parseInline = options.parseInline ?? plainInline;
    const diagnostics: Diagnostic[] = [];
    if (options.fragment === true) {
        const only = sources[0] as Source;
        return {
            document: {
                type: "document",
                mode: "fragment",
                children: parseFragment(only, parseInline, diagnostics),
                location: locationOf(only, 0, only.content.length),
            },
            diagnostics,
        };
    }
    const children: (PartNode | SectionNode)[] = [];
    let currentPart: { title: string; node: PartNode } | undefined;

    for (const source of sources) {
        const { section, part } = parseSource(source, parseInline, diagnostics);
        if (part !== undefined && section.sectionType === "chapter") {
            if (currentPart && currentPart.title === part) {
                currentPart.node.children.push(section);
            } else {
                const node: PartNode = {
                    type: "part",
                    title: part,
                    children: [section],
                    location: structuredClone(section.location as SourceLocation),
                };
                currentPart = { title: part, node };
                children.push(node);
            }
        } else {
            currentPart = undefined;
            children.push(section);
        }
    }

    const first = sources[0] as Source;
    const document: DocumentNode = {
        type: "document",
        mode: sources.length === 1 ? "article" : "book",
        children,
        location: locationOf(first, 0, first.content.length),
    };
    return { document, diagnostics };
}
