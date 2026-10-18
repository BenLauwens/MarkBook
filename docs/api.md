# Public API

The package `markbook` is an ESM TypeScript library. It exposes an AST-first API, reports authoring errors as diagnostics and does not touch the DOM, the file system or the network.

```ts
import { parse, validate, render, compile } from "markbook";
```

## Functions

```ts
function parse(options: ParseOptions): ParseResult;
function validate(ast: DocumentNode): Diagnostic[];
function render(ast: DocumentNode, options?: RenderOptions): RenderResult;
function compile(options: CompileOptions): CompileResult;
```

| Function   | Phases                                                                                  |
| ---------- | --------------------------------------------------------------------------------------- |
| `parse`    | lexing, block and inline parsing, AST construction, parse diagnostics                    |
| `validate` | structural validation only; pure, never modifies the AST                                |
| `render`   | synthesis, reference diagnostics, typography and HTML rendering; does not modify its input |
| `compile`  | `parse`, `validate`, `render`; diagnostics merged                                       |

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
    sources: SourceDocument[]; // at least one
}

interface RenderOptions {
    prettyPrint?: boolean; // default false
    reportInfo?: boolean; // emit "info" diagnostics, default false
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
- `compile` with one source produces an article, with several a book.

## Environments

- Node.js `>=22.12.0`.
- Modern browsers through the ESM build. No Node-only module is imported by the parser entry point.

## Distribution

```text
dist/
  index.js
  index.d.ts
  browser.js       (optional helpers, `markbook/browser`)
  browser.d.ts
  default.css      (example stylesheet)
examples/
  book.html        (example page template, see rendering.md)
  book.css
```

`chevrotain` is a runtime dependency. `temml` and `pagedjs` are optional peer dependencies used only by the browser helpers and by the consumer's own page.

## Stability

Public API signatures, node types, diagnostic codes and HTML output follow semantic versioning once 1.0 is released. Before 1.0, breaking changes are allowed but shall be listed in the changelog.
