# AGENTS

Guide for agents and contributors working on MarkBook. [README.md](./README.md) is the user-facing summary; the language itself is specified in [docs/](./docs). Update both when behavior changes.

## Project

MarkBook is a TypeScript library that converts a Markdown-inspired publishing language into semantic HTMLBook. It is not CommonMark or GFM compatible and does not try to be. Pagination, math layout and PDF output are done in the browser by Paged.js, Temml and CSS.

The project is **pre-implementation**. The specification in `docs/` comes first. No specification questions are open; record new ones in [docs/open-questions.md](./docs/open-questions.md) and resolve them before implementing the affected feature.

## Principles

- HTMLBook-first semantics, AST-first architecture.
- Deterministic output: identical input and options give an identical AST, diagnostics and HTML. No randomness, clocks, locale-dependent behavior or global state.
- Strict validation with recoverable diagnostics instead of exceptions.
- Multi-pass synthesis; separation of content and presentation.
- Long-term source stability: do not change established syntax or output silently.

## Specification map

| Topic                         | Document                                           |
| ----------------------------- | -------------------------------------------------- |
| Syntax and HTML output        | [docs/language.md](./docs/language.md)             |
| Processing order, synthesis   | [docs/synthesis.md](./docs/synthesis.md)           |
| Browser rendering, CSS        | [docs/rendering.md](./docs/rendering.md)           |
| Public API                    | [docs/api.md](./docs/api.md)                       |
| AST node kinds                | [docs/ast.md](./docs/ast.md)                       |
| Diagnostic catalog            | [docs/diagnostics.md](./docs/diagnostics.md)       |
| Tests and fixtures            | [docs/conformance.md](./docs/conformance.md)       |
| Decisions and deferred work   | [docs/open-questions.md](./docs/open-questions.md) |

Do not duplicate normative content in this file or in the README; link to it.

## Technology

- **Language:** TypeScript, strict mode. Plain JavaScript is allowed only for build and tooling scripts (`scripts/*.mjs`, config files).
- **Runtime:** Node.js `>=22.12.0`, native ES modules (`"type": "module"`), as in JSCells.
- **Parser:** Chevrotain for lexing, parsing, syntax diagnostics and error recovery. Do not use markdown-it, marked, remark, unified, micromark or any CommonMark parser as the document parser, and never use mdast, hast or a CommonMark AST as the internal model.
- **Dependencies:** `chevrotain` is the only runtime dependency. `temml` and `pagedjs` are optional peer dependencies used only by `src/browser/` and the consumer's page. Add no other runtime dependency without discussion.
- **Tooling:** `tsc` for type checking and declarations, esbuild for the browser bundle (falling back to esbuild-wasm when the native binary is blocked), Node's built-in test runner, ESLint 9 (flat config) with typescript-eslint, Prettier (4-space indentation, like JSCells).

## Architecture

```text
src/
  lexer/      Chevrotain tokens and lexer
  parser/     block and inline parsing, AST construction
  ast/        node types and helpers
  validate/   structural validation
  synthesis/  book assembly, IDs, xrefs, bibliography, glossary, index, footnotes, TOC
  typography/ text-node substitutions
  render/     AST to HTMLBook
  browser/    optional Temml / Paged.js helpers (never imported by the main entry; exported as `markbook/browser`)
  diagnostics/ code catalog and Diagnostic helpers
  index.ts    public API
examples/   example page template and stylesheet (fonts and modules available locally; the library never bundles fonts)
fixtures/
docs/
scripts/
```

Rules:

- The processing order is defined in [docs/synthesis.md](./docs/synthesis.md#processing-order). Each phase has a single responsibility and takes the AST from the previous phase.
- The lexer produces tokens only; the parser builds the AST; validation never mutates; synthesis never reparses source; the renderer never validates, resolves references or invents IDs.
- Phases communicate through the AST and diagnostics only.
- The core (`src/` except `browser/`) shall not import DOM, `node:fs`, `node:path` or any Node-only API, so it runs in browsers.
- Literal content (inline code and math, listings, equations, raw HTML) is stored and emitted verbatim; typography and Markdown parsing never touch it.
- The parser never computes page numbers, renders math, paginates or produces PDF.

## Diagnostics

- Report authoring errors as diagnostics; throw only for programming errors (see [docs/api.md](./docs/api.md#behavior)).
- Add a code to `src/diagnostics/`, to [docs/diagnostics.md](./docs/diagnostics.md) and at least one fixture in the same change. Codes are public API: never rename or repurpose one.
- Recover and continue whenever possible so that an AST and HTML are always produced.

## Security

- Raw HTML is a pass-through by design. The library does not sanitize it. Document this wherever HTML output is consumed and never present MarkBook output as safe for untrusted input.
- Never execute, evaluate or fetch anything from source content. No file-system or network access in the core.
- Guard against pathological input: bounded recursion (list depth 3, section depth 6), no regular expressions with catastrophic backtracking, linear-time scanning where practical.
- Escape text and attribute values when rendering; only raw HTML nodes are emitted unescaped.
- Do not log source content.
- Pin dependencies through the lockfile and commit it.

## Testing

- Every behavior change adds or updates fixtures ([docs/conformance.md](./docs/conformance.md)) and unit tests.
- Fixtures cover source, AST, HTML and diagnostics. Do not regenerate expectations blindly; review each diff.
- New syntax requires: language doc, fixtures (valid, invalid, recovery), diagnostics entry, README update if user-visible.
- Tests must not depend on network, time or locale.

## Commands

These scripts shall exist in `package.json` when the implementation starts:

```bash
npm install
npm run typecheck       # tsc --noEmit
npm test                # node --test on built tests
npm run test:coverage   # same, with coverage thresholds (used by CI)
npm run fixtures:update # explicit expectation updates only
npm run lint            # eslint .
npm run format:check    # prettier --check
npm run format          # prettier --write
npm run build           # dist/index.js, index.d.ts, default.css; examples/
```

Run typecheck, tests, lint and format check before finishing a change; run the build when the public API, CSS or packaging changes. CI runs the same on Node.js 22.12.0 and 24.x; keep `.github/workflows/ci.yml` aligned with the scripts and the `engines` range.

## Git and releases

After each successful modification, run the relevant validation, commit the changes, and push the commit to GitHub. Small modifications receive a minor release. For a larger change that warrants a major release, ask the user for confirmation before creating it. Tag and publish approved releases on GitHub; the initial release is `0.1.0`.

## Conventions

- Small, focused modules; explicit types on public functions; no `any` in the public API.
- Prefer pure functions and immutable data. The AST is JSON-serializable.
- Keep `dist/` as generated output; never edit it by hand.
- Do not widen the scope of the language (CommonMark features, new constructs) without updating the spec first. Non-goals: a Markdown/GFM processor, static-site generator, CMS, PDF generator, pagination or layout engine, math renderer, HTML sanitizer, reference manager or editor.
- Commit messages: short imperative summary.
