import type { Inline, InlineNode } from "../ast/index.js";
import { diagnosticCatalog } from "../diagnostics/index.js";
import type { InlineParser } from "../parser/index.js";
import { locationOf } from "../source/index.js";
import type { Source } from "../source/index.js";
import type { Diagnostic, SourceLocation } from "../types.js";

/** The inline parser of docs/language.md ("Inline parsing"). */

interface TextItem {
    k: "text";
    value: string;
    from: number;
    to: number;
}
interface NodeItem {
    k: "node";
    node: InlineNode;
}
interface DelimItem {
    k: "delim";
    ch: string;
    count: number;
    from: number;
    to: number;
    canOpen: boolean;
    canClose: boolean;
}
interface OpenItem {
    k: "open";
    from: number;
}
interface CloseItem {
    k: "close";
    from: number;
    to: number;
    href: string | undefined;
}
type Item = TextItem | NodeItem | DelimItem | OpenItem | CloseItem;

const ESCAPABLE = new Set(["\\", "*", "_", "[", "]", "{", "|", "`"]);
const SPECIAL = /[\\`<{![\]*_]/g;
const REFERENCE = /\[([#@^])([\p{L}\p{N}_][\p{L}\p{N}_:.-]*)\]/uy;
const LINK_TAIL = /\(([^\s)]+)\)/y;
const CLOSE = /\]\(([^\s)]+)\)/y;
const IMAGE = /!\[([^\]]*)\]\(([^\s)]+)(?: "([^"]*)")?\)/y;
const INDEX_TERM = /\{([^{}\n]*)\}/y;
const COMMENT = /<!--[\s\S]*?-->/y;
const TAG = /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*)?\/?>/y;

const isSpace = (ch: string | undefined) => ch === undefined || /\s/.test(ch);
const isWord = (ch: string | undefined) => ch !== undefined && /[\p{L}\p{N}]/u.test(ch);

function sticky(pattern: RegExp, text: string, index: number): RegExpExecArray | null {
    pattern.lastIndex = index;
    return pattern.exec(text);
}

export const parseInline: InlineParser = (span, diagnostics) => {
    const { source } = span;
    let text = "";
    const starts: number[] = [];
    const ends: number[] = [];
    span.parts.forEach((part, index) => {
        if (index > 0) {
            const previous = span.parts[index - 1];
            text += "\n";
            starts.push(previous ? previous.end : part.start);
            ends.push(part.start);
        }
        for (let offset = part.start; offset < part.end; offset++) {
            text += source.content[offset] ?? "";
            starts.push(offset);
            ends.push(offset + 1);
        }
    });

    return new InlineScanner(source, text, starts, ends, diagnostics).parse();
};

class InlineScanner {
    constructor(
        private readonly source: Source,
        private readonly text: string,
        private readonly starts: number[],
        private readonly ends: number[],
        private readonly diagnostics: Diagnostic[],
    ) {}

    parse(): Inline {
        return this.resolve(this.scan());
    }

    private loc(from: number, to: number): SourceLocation {
        return locationOf(this.source, this.starts[from] ?? 0, this.ends[to - 1] ?? 0);
    }

    private literal(
        type: "inlineCode" | "inlineMath" | "inlineHtml",
        value: string,
        from: number,
        to: number,
    ): NodeItem {
        const location = this.loc(from, to);
        const node =
            type === "inlineCode"
                ? { type, value, location }
                : type === "inlineMath"
                  ? { type, tex: value, location }
                  : { type, html: value, location };
        return { k: "node", node };
    }

    private report(code: string, from: number, to: number, message: string): void {
        this.diagnostics.push({
            severity: diagnosticCatalog[code] ?? "error",
            code,
            message,
            location: this.loc(from, to),
        });
    }

    private scan(): Item[] {
        const { text } = this;
        const items: Item[] = [];
        const push = (value: string, from: number, to: number) => items.push({ k: "text", value, from, to });
        let i = 0;
        while (i < text.length) {
            const ch = text[i] as string;
            if (!"\\`<{![]*_".includes(ch)) {
                SPECIAL.lastIndex = i;
                const found = SPECIAL.exec(text);
                const end = found ? found.index : text.length;
                push(text.slice(i, end), i, end);
                i = end;
                continue;
            }
            switch (ch) {
                case "\\": {
                    const next = text[i + 1];
                    if (
                        next !== undefined &&
                        (ESCAPABLE.has(next) || (next === "#" && (i === 0 || text[i - 1] === "\n")))
                    ) {
                        push(next, i, i + 2);
                        i += 2;
                    } else {
                        push("\\", i, i + 1);
                        i += 1;
                    }
                    break;
                }
                case "`":
                    i = this.backticks(items, i);
                    break;
                case "<": {
                    const match = sticky(COMMENT, text, i) ?? sticky(TAG, text, i);
                    if (match) {
                        items.push(this.literal("inlineHtml", match[0], i, i + match[0].length));
                        i += match[0].length;
                    } else {
                        push("<", i, i + 1);
                        i += 1;
                    }
                    break;
                }
                case "{": {
                    const match = sticky(INDEX_TERM, text, i);
                    const term = match?.[1]?.trim() ?? "";
                    if (match && term !== "" && !term.startsWith("#") && !term.startsWith(".") && !term.includes("=")) {
                        const to = i + match[0].length;
                        items.push({ k: "node", node: { type: "indexTerm", term, location: this.loc(i, to) } });
                        i = to;
                    } else {
                        push("{", i, i + 1);
                        i += 1;
                    }
                    break;
                }
                case "!": {
                    const match = sticky(IMAGE, text, i);
                    if (match) {
                        const to = i + match[0].length;
                        const location = this.loc(i, to);
                        const src = match[2] as string;
                        const alt = match[1] as string;
                        items.push({
                            k: "node",
                            node:
                                match[3] === undefined
                                    ? { type: "image", src, alt, location }
                                    : { type: "image", src, alt, title: match[3], location },
                        });
                        i = to;
                    } else {
                        push("!", i, i + 1);
                        i += 1;
                    }
                    break;
                }
                case "[": {
                    const match = sticky(REFERENCE, text, i);
                    if (match && !sticky(LINK_TAIL, text, i + match[0].length)) {
                        const to = i + match[0].length;
                        const location = this.loc(i, to);
                        const name = match[2] as string;
                        items.push({
                            k: "node",
                            node:
                                match[1] === "#"
                                    ? { type: "crossReference", target: name, location }
                                    : match[1] === "@"
                                      ? { type: "citation", key: name, location }
                                      : { type: "footnoteReference", label: name, location },
                        });
                        i = to;
                    } else {
                        items.push({ k: "open", from: i });
                        i += 1;
                    }
                    break;
                }
                case "]": {
                    const match = sticky(CLOSE, text, i);
                    const length = match ? match[0].length : 1;
                    items.push({ k: "close", from: i, to: i + length, href: match?.[1] });
                    i += length;
                    break;
                }
                default: {
                    let end = i;
                    while (text[end] === ch) end++;
                    const before = text[i - 1];
                    const after = text[end];
                    const word = ch === "_";
                    items.push({
                        k: "delim",
                        ch,
                        count: end - i,
                        from: i,
                        to: end,
                        canOpen: !isSpace(after) && !(word && isWord(before)),
                        canClose: !isSpace(before) && !(word && isWord(after)),
                    });
                    i = end;
                }
            }
        }
        return items;
    }

    /** Scans a run of backticks: a code span, inline mathematics or plain text. Returns the next index. */
    private backticks(items: Item[], i: number): number {
        const { text } = this;
        let end = i;
        while (text[end] === "`") end++;
        const run = end - i;
        const plain = () => items.push({ k: "text", value: text.slice(i, end), from: i, to: end });

        if (run >= 3) {
            plain();
            return end;
        }
        if (run === 1) {
            let j = end;
            while (j < text.length && text[j] !== "`")
                j += text[j] === "\\" && (text[j + 1] === "`" || text[j + 1] === "\\") ? 2 : 1;
            if (j >= text.length) {
                plain();
                this.report("PARSE_UNTERMINATED_INLINE_CODE", i, end, "Inline code is not closed");
                return end;
            }
            let value = "";
            for (let k = end; k < j; k++) {
                if (text[k] === "\\" && text[k + 1] === "`") {
                    value += "`";
                    k++;
                } else if (text[k] === "\\" && text[k + 1] === "\\") {
                    value += "\\\\";
                    k++;
                } else value += text[k];
            }
            items.push(this.literal("inlineCode", value, i, j + 1));
            return j + 1;
        }
        let j = end;
        for (;;) {
            const found = text.indexOf("`", j);
            if (found < 0) {
                plain();
                this.report("PARSE_UNTERMINATED_INLINE_MATH", i, end, "Inline mathematics is not closed");
                return end;
            }
            let stop = found;
            while (text[stop] === "`") stop++;
            if (stop - found === 2) {
                items.push(this.literal("inlineMath", text.slice(end, found), i, stop));
                return stop;
            }
            j = stop;
        }
    }

    private resolve(items: Item[]): Inline {
        return this.finish(this.emphasis(this.brackets(items)));
    }

    private brackets(items: Item[]): Item[] {
        const out: Item[] = [];
        const stack: number[] = [];
        for (const item of items) {
            if (item.k === "open") {
                stack.push(out.length);
                out.push(item);
            } else if (item.k === "close") {
                const index = stack.pop();
                if (item.href === undefined || index === undefined) {
                    out.push(item);
                    continue;
                }
                const inner = out.splice(index + 1);
                const open = out.pop() as OpenItem;
                stack.length = 0;
                out.push({
                    k: "node",
                    node: {
                        type: "link",
                        href: item.href,
                        children: this.resolve(inner),
                        location: this.loc(open.from, item.to),
                    },
                });
            } else out.push(item);
        }
        return out;
    }

    private emphasis(list: Item[]): Item[] {
        const stack: number[] = [];
        let i = 0;
        while (i < list.length) {
            const item = list[i] as Item;
            if (item.k !== "delim") {
                i++;
                continue;
            }
            if (item.canClose) {
                while (item.count > 0) {
                    let s = stack.length - 1;
                    while (s >= 0 && (list[stack[s] as number] as DelimItem).ch !== item.ch) s--;
                    if (s < 0) break;
                    const oi = stack[s] as number;
                    const opener = list[oi] as DelimItem;
                    const use = opener.count >= 2 && item.count >= 2 ? 2 : 1;
                    const children = this.finish(list.slice(oi + 1, i));
                    const location = this.loc(opener.to - use, item.from + use);
                    const node: InlineNode =
                        use === 2 ? { type: "strong", children, location } : { type: "emphasis", children, location };
                    list.splice(oi + 1, i - oi - 1, { k: "node", node });
                    i = oi + 2;
                    opener.count -= use;
                    opener.to -= use;
                    item.count -= use;
                    item.from += use;
                    stack.length = s;
                    if (opener.count > 0) stack.push(oi);
                }
            }
            if (item.count > 0 && item.canOpen) stack.push(i);
            i++;
        }
        return list;
    }

    /** Converts the remaining items to nodes, merging adjacent text. */
    private finish(items: Item[]): Inline {
        const out: InlineNode[] = [];
        let value = "";
        let from = -1;
        let to = -1;
        const flush = () => {
            if (value !== "") out.push({ type: "text", value, location: this.loc(from, to) });
            value = "";
            from = -1;
        };
        const add = (piece: string, start: number, end: number) => {
            if (piece === "") return;
            if (from < 0) from = start;
            to = end;
            value += piece;
        };
        for (const item of items) {
            switch (item.k) {
                case "node":
                    flush();
                    out.push(item.node);
                    break;
                case "text":
                    add(item.value, item.from, item.to);
                    break;
                case "delim":
                    add(item.ch.repeat(item.count), item.from, item.to);
                    break;
                case "open":
                    add("[", item.from, item.from + 1);
                    break;
                case "close":
                    add(this.text.slice(item.from, item.to), item.from, item.to);
                    break;
            }
        }
        flush();
        return out;
    }
}
