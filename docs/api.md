# Public API

The package `markbook` is an ESM TypeScript library. It exposes an AST-first API, reports authoring errors as diagnostics and does not touch the DOM, the file system or the network.

```ts
import { parse, validate, render, compile, compileInline } from "markbook";
```

## Functions

```ts
function parse(options: ParseOptions): ParseResult;
function validate(ast: DocumentNode): Diagnostic[];
function render(ast: DocumentNode, options?: RenderOptions): RenderResult;
function compile(options: CompileOptions): CompileResult;
function compileInline(options: CompileOptions): RenderResult;
```

| Function   | Phases                                                                                  |
| ---------- | --------------------------------------------------------------------------------------- |
| `parse`    | lexing, block and inline parsing, AST construction, parse diagnostics                    |
| `validate` | structural validation only; pure, never modifies the AST                                |
| `render`   | synthesis, reference diagnostics, typography and HTML rendering; does not modify its input |
| `compile`  | `parse`, `validate`, `render`; diagnostics merged                                       |
| `compileInline` | inline parsing, validation, typography and inline HTML rendering for one source |

`render` works on a copy of the AST so that the input stays immutable. Synthesis steps are internal modules, but they are exported from `markbook/internal` for tests only (not covered by semantic versioning).

## Types

```ts
interface SourceDocument {
    name: string;
    content: string;
}

interface Position {
    line: number; // 1-based
    column: number; // 1-based, UTF-16 code units
    offset: number; // 0-based, UTF-16 code units
}

interface SourceLocation {
    source: string; // SourceDocument.name
    start: Position;
    end: Position;
}

interface ParseOptions {
    sources: SourceDocument[]; // at least one; exactly one when fragment is true
    fragment?: boolean; // default false, see "Fragments"
}

interface RenderOptions {
    prettyPrint?: boolean; // default false
    reportInfo?: boolean; // emit "info" diagnostics, default false
    idPrefix?: string; // fragments only, see "Fragments"
    print?: boolean; // omit .hidden sections before print synthesis; default false
}

interface CompileOptions extends ParseOptions, RenderOptions {}

interface ParseResult {
    ast: DocumentNode;
    diagnostics: Diagnostic[];
}

interface RenderResult {
    html: string;
    diagnostics: Diagnostic[];
}

interface CompileResult {
    ast: DocumentNode;
    html: string;
    diagnostics: Diagnostic[];
}

interface Diagnostic {
    severity: "error" | "warning" | "info";
    code: string; // see diagnostics.md
    message: string;
    location?: SourceLocation;
}
```

`DocumentNode` and all node types are defined in [ast.md](./ast.md).

## Behavior

- **Authoring errors** (anything in [diagnostics.md](./diagnostics.md)) never throw. The functions return the best possible AST and HTML and continue whenever recovery is possible.
- **Programming errors** (an empty `sources` array, a non-string `content`, an empty or duplicate source name, options that are not an object) throw a `TypeError` for a wrong type and a `RangeError` for an invalid value. `validate` and `render` throw a `TypeError` when the value is not a `document` node or the options have the wrong types.
- **Source collection:** sources are processed in the given order and copied, so the input is never modified. A leading byte order mark is removed. `\n`, `\r\n` and `\r` each end one line. Positions refer to the content after this step, and the end of the content is a valid position.
- Diagnostics are only sorted: by the position of the source in the input, then by start offset, then by phase (parse, validation, synthesis); diagnostics without a location come last. `render` and `compile` drop `info` diagnostics unless `reportInfo` is set.
- `compile` returns the parsed AST (before synthesis and typography), so `ast` and `render(ast)` agree. `render` does not validate.
- A result with at least one `error` diagnostic is invalid, but the HTML is still produced.
- Diagnostics are ordered by source order, then by location, then by phase. Identical input always gives an identical AST, diagnostics and HTML.
- All results are plain data (JSON-serializable AST) and are not shared between calls; the library keeps no global state.
- `compile` with one source produces an article, with several a book. With `fragment: true` it produces a fragment (see below).
- **The output is not sanitized.** Raw HTML, link and image URLs and the attributes of attribute blocks are passed through. MarkBook has no secure or insecure mode; consumers that render untrusted sources shall sanitize the generated HTML themselves before it is inserted into a page.
- `print: true` omits `.hidden` sections and their descendants from the rendered document and print synthesis.
    References from visible content to targets found only in omitted sections become text indicating the omission.
    Use this option for print previews and printable HTML; the default keeps hidden sections on screen.

## Fragments

A fragment is the HTML of one self-contained Markdown source, for example a single notebook cell, without the structure of a complete document. Joining several sources into an article or a book is the caller's job: it concatenates or collects the sources and calls `compile` in the normal mode.

```ts
const { html } = compile({ sources: [{ name: "cell-3", content }], fragment: true, idPrefix: "c3-" });
```

- `fragment: true` requires exactly one source (`RangeError` otherwise) and sets the `mode` of the `document` node to `"fragment"`. `render` takes the mode from the AST.
- `html` contains only the rendered blocks: no `<body>`, no wrapper element, no generated table of contents, bibliography, glossary or index. The rules are in [language.md](./language.md#fragments) and [synthesis.md](./synthesis.md#fragments).
- `idPrefix` is only allowed for fragments (`RangeError` otherwise) and shall be a valid name as defined for explicit IDs. It is prepended to every ID in the HTML and to every internal `href="#..."` produced by links and references, so that several fragments can live in one page. The AST and the diagnostics never contain the prefix. Print and book output do not use it.
- A fragment is rendered independently: no state is shared between calls, so a caller re-renders only the fragments whose source changed.

## Inline content

`compileInline({ sources: [{ name: "caption", content }] })` renders the same inline language as figure/table captions: emphasis, strong emphasis, code, double-backtick math, links and other inline constructs. It requires exactly one source and returns HTML without a paragraph, section or body wrapper, plus authoring diagnostics. Headings, lists and other block constructs are not parsed. Typography is applied and `idPrefix` is supported as for fragments. The output is not sanitized; consumers must sanitize it before DOM insertion. Document-level synthesis and reference resolution are not performed.
## Environments

- Node.js `>=22.12.0`.
- Modern browsers through the ESM build. No Node-only module is imported by the parser entry point.

## Distribution

```text
dist/
  index.js
  index.d.ts
  browser.js       (optional helpers, `markbook/browser`)
  browser/index.d.ts
  default.css      (example stylesheet)
examples/
  book.html        (example page template, see rendering.md)
  book.css
```

`chevrotain` is a runtime dependency. `temml` and `pagedjs` are optional peer dependencies used only by the browser helpers and by the consumer's own page.

## Stability

Public API signatures, node types, diagnostic codes and HTML output follow semantic versioning once 1.0 is released. Before 1.0, breaking changes are allowed but shall be listed in the changelog.
