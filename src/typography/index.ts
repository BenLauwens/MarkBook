import type { DocumentNode } from "../ast/index.js";

/** Typography of docs/language.md "Typography". */

const ESCAPABLE = new Set([".", "-", '"', "'"]);
const OPENING = /[\s([{\u201C\u2018\u2013\u2014]/u;

function isOpening(previous: string): boolean {
    return previous === "" || OPENING.test(previous);
}

/** Converts one text; `previous` is the character before it ("" at the start of an inline sequence). */
export function typographize(text: string, previous: string): string {
    let out = "";
    let prev = previous;
    const emit = (value: string) => {
        out += value;
        prev = value.at(-1) ?? prev;
    };
    let i = 0;
    while (i < text.length) {
        const char = text[i] as string;
        if (char === "\\" && ESCAPABLE.has(text[i + 1] ?? "")) {
            const escaped = text[i + 1] as string;
            let end = i + 1;
            while (text[end] === escaped) end++;
            emit(text.slice(i + 1, end));
            i = end;
        } else if (text.startsWith("---", i)) {
            emit("\u2014");
            i += 3;
        } else if (text.startsWith("--", i)) {
            emit("\u2013");
            i += 2;
        } else if (text.startsWith("...", i)) {
            emit("\u2026");
            i += 3;
        } else if (char === '"') {
            emit(isOpening(prev) ? "\u201C" : "\u201D");
            i++;
        } else if (char === "'") {
            const digitNext = /\d/u.test(text[i + 1] ?? "");
            emit(isOpening(prev) && !digitNext ? "\u2018" : "\u2019");
            i++;
        } else {
            emit(char);
            i++;
        }
    }
    return out;
}

type Node = { type?: unknown; [key: string]: unknown };

const INLINE_TYPES = new Set([
    "text",
    "emphasis",
    "strong",
    "inlineCode",
    "inlineMath",
    "link",
    "image",
    "crossReference",
    "citation",
    "footnoteReference",
    "indexTerm",
    "inlineHtml",
]);
const WORD_LIKE = new Set(["inlineCode", "inlineMath", "image", "crossReference", "citation", "footnoteReference"]);

/** Converts the text nodes of the tree in place; literal content has no text nodes and is never touched. */
export function applyTypography(ast: DocumentNode): void {
    const done = new WeakSet<object>();

    const flow = (inline: Node[], state: { prev: string }): void => {
        for (const node of inline) {
            if (node.type === "text") {
                if (!done.has(node)) {
                    done.add(node);
                    node.value = typographize(node.value as string, state.prev);
                }
                state.prev = (node.value as string).at(-1) ?? state.prev;
            } else if (Array.isArray(node.children)) {
                flow(node.children as Node[], state);
            } else if (typeof node.type === "string" && WORD_LIKE.has(node.type)) {
                state.prev = "a";
            }
        }
    };

    const visit = (value: unknown): void => {
        if (Array.isArray(value)) {
            const head = value[0] as Node | undefined;
            if (typeof head === "object" && head !== null && INLINE_TYPES.has(head.type as string)) {
                flow(value as Node[], { prev: "" });
            } else {
                for (const item of value) visit(item);
            }
        } else if (typeof value === "object" && value !== null) {
            const node = value as Node;
            if (node.type === "part" && typeof node.title === "string") {
                node.title = typographize(node.title, "");
            }
            if (node.type === "index" && Array.isArray(node.entries)) {
                for (const entry of node.entries as { term: string }[]) {
                    if (!done.has(entry)) {
                        done.add(entry);
                        entry.term = typographize(entry.term, "");
                    }
                }
            }
            for (const [key, child] of Object.entries(node)) {
                if (key !== "location" && key !== "attributes") visit(child);
            }
        }
    };
    visit(ast);
}
