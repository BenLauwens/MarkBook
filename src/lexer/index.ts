import { createToken, Lexer } from "chevrotain";
import { diagnosticCatalog } from "../diagnostics/index.js";
import { locationOf, type Source } from "../source/index.js";
import type { Diagnostic } from "../types.js";

export interface LexToken {
    type: string;
    image: string;
    /** Offset of the first character. */
    start: number;
    /** Offset after the last character. */
    end: number;
}

export interface LexResult {
    tokens: LexToken[];
    diagnostics: Diagnostic[];
}

const lineEnd = "(?![^\\r\\n])";
const rest = "[^\\r\\n]*";
const attributeBody = '(?:"[^"\\r\\n]*"|[^{}"\\r\\n])*';

interface TokenOptions {
    line_breaks?: boolean;
    push_mode?: string;
    pop_mode?: boolean;
}

const token = (name: string, pattern: RegExp, extra: TokenOptions = {}) =>
    createToken({ name, pattern, line_breaks: false, ...extra });

const EOL = token("EOL", /\r\n|\n|\r/, { line_breaks: true });
const ATTRIBUTES = token(
    "ATTRIBUTES",
    new RegExp(`[ \\t]*\\{(?:[#.]|(?=${attributeBody}=))${attributeBody}\\}[ \\t]*${lineEnd}`),
);
const FENCE_OPEN = token("FENCE_OPEN", new RegExp(`[ \\t]*\`\`\`[^\`\\r\\n]*${lineEnd}`), { push_mode: "fence" });
const FENCE4_OPEN = token("FENCE_OPEN4", new RegExp(`[ \\t]*\`\`\`\`[^\`\\r\\n]*${lineEnd}`), {
    push_mode: "fence4",
});
const HEADING = token("HEADING", new RegExp(`[ \\t]*#{1,6}[ \\t]+${rest}`));
const ADMONITION = token(
    "ADMONITION",
    new RegExp(`[ \\t]*!!![ \\t]+[a-z][a-z0-9-]*(?:[ \\t]+"[^"\\r\\n]*")?[ \\t]*${lineEnd}`),
);
const ENVIRONMENT_OPEN = token(
    "ENVIRONMENT_OPEN",
    new RegExp(`[ \\t]*:::[ \\t]+[a-z][a-z0-9-]*(?:[ \\t]+"[^"\\r\\n]*")?[ \\t]*${lineEnd}`),
);
const ENVIRONMENT_CLOSE = token("ENVIRONMENT_CLOSE", new RegExp(`[ \\t]*:::[ \\t]*${lineEnd}`));
const FOOTNOTE_DEF = token("FOOTNOTE_DEF", new RegExp(`[ \\t]*\\[\\^[^\\]\\s]+\\]:[ \\t]*${lineEnd}`));
const HTML = token("HTML", new RegExp(` {0,3}<[A-Za-z/!]${rest}`));
const QUOTE = token("QUOTE", new RegExp(`[ \\t]*>${rest}`));
const TABLE_ROW = token("TABLE_ROW", new RegExp(`[ \\t]*\\|${rest}`));
const LIST_ITEM = token("LIST_ITEM", new RegExp(`[ \\t]*(?:[*+-]|\\d+[.)])[ \\t]+${rest}`));
const DEFINITION = token("DEFINITION", new RegExp(`[ \\t]*:[ \\t]+${rest}`));
const BLANK = token("BLANK", new RegExp(`[ \\t]+${lineEnd}`));
const TEXT = token("TEXT", /[^\r\n]+/);
const FENCE_CLOSE = token("FENCE_CLOSE", new RegExp(`[ \\t]*\`\`\`[ \\t]*${lineEnd}`), { pop_mode: true });
const FENCE_LINE = token("FENCE_LINE", /[^\r\n]+/);
const FENCE4_CLOSE = token("FENCE_CLOSE4", new RegExp(`[ \\t]*\`\`\`\`[ \\t]*${lineEnd}`), { pop_mode: true });
const FENCE4_LINE = token("FENCE_LINE4", /[^\r\n]+/);

const lexer = new Lexer(
    {
        modes: {
            default: [
                EOL,
                ATTRIBUTES,
                FENCE_OPEN,
                FENCE4_OPEN,
                HEADING,
                ADMONITION,
                ENVIRONMENT_OPEN,
                ENVIRONMENT_CLOSE,
                FOOTNOTE_DEF,
                HTML,
                QUOTE,
                TABLE_ROW,
                LIST_ITEM,
                DEFINITION,
                BLANK,
                TEXT,
            ],
            fence: [EOL, FENCE_CLOSE, FENCE_LINE],
            fence4: [EOL, FENCE4_CLOSE, FENCE4_LINE],
        },
        defaultMode: "default",
    },
    { positionTracking: "onlyOffset" },
);

const unterminatedAttributes = /^[ \t]*\{(?:[#.]|[A-Za-z_:][\w:.-]*=)[^}\r\n]*$/;

function diagnostic(code: string, source: Source, start: number, end: number, message: string): Diagnostic {
    return { severity: diagnosticCatalog[code] ?? "error", code, message, location: locationOf(source, start, end) };
}

export function tokenize(source: Source): LexResult {
    const output = lexer.tokenize(source.content);
    if (output.errors.length > 0) {
        throw new Error(`Lexer failure in "${source.name}": ${output.errors[0]?.message}`);
    }

    const tokens: LexToken[] = [];
    const diagnostics: Diagnostic[] = [];
    let openFence: LexToken | undefined;
    for (const raw of output.tokens) {
        const item: LexToken = {
            type: raw.tokenType.name.replace(/4$/, ""),
            image: raw.image,
            start: raw.startOffset,
            end: raw.startOffset + raw.image.length,
        };
        tokens.push(item);
        if (item.type === "FENCE_OPEN") openFence = item;
        else if (item.type === "FENCE_CLOSE") openFence = undefined;
        else if (item.type === "TEXT" && unterminatedAttributes.test(item.image)) {
            diagnostics.push(
                diagnostic(
                    "PARSE_UNTERMINATED_ATTRIBUTE_BLOCK",
                    source,
                    item.start,
                    item.end,
                    "The attribute block has no closing brace",
                ),
            );
        }
    }
    if (openFence) {
        diagnostics.push(
            diagnostic(
                "PARSE_UNTERMINATED_FENCE",
                source,
                openFence.start,
                openFence.end,
                "The fenced block has no closing fence",
            ),
        );
    }
    diagnostics.sort((a, b) => (a.location?.start.offset ?? 0) - (b.location?.start.offset ?? 0));
    return { tokens, diagnostics };
}
