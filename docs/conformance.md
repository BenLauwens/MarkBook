# Testing and Conformance

The fixtures are the executable form of the language specification. A change to the language is only complete when the matching fixtures, [language.md](./language.md) and, if user-visible, [README.md](../README.md) are updated.

## Fixtures

```text
fixtures/<category>/<name>/
  source.md                  (or sources/<name>.md for books)
  expected.ast.json
  expected.html
  expected.diagnostics.json
```

Each fixture checks `source → AST → HTML → diagnostics`. A runner loads every fixture, runs `compile`, and compares. Updating expectations requires an explicit command (`npm run fixtures:update`) and a reviewed diff.

Source loading rules: a fixture with `source.md` is a single source named `source.md`. A fixture with `sources/` loads every `*.md` file there in code-point order of the file name; the file name is the source name. A fixture may instead contain `sources.json` with `{ "directory": "../../examples/book" }` to reuse a directory of sources. `expected.diagnostics.json` lists diagnostics in the order of [api.md](./api.md#behavior) with `severity`, `code`, `message` and `location`; tests assert codes and locations, messages are compared too so wording changes are reviewed.

Categories: `lexer`, `parser`, `validation`, `synthesis` (cross-references, footnotes, bibliography, glossary, index, TOC), `typography`, `rendering`.

The book in [examples/book/](../examples/book) uses every construct of the language and shall compile without diagnostics. It is a fixture of the `rendering` category (`fixtures/rendering/example-book/` references its sources), so a change to the language that breaks it is caught at once.

## Test layers

| Layer       | What is tested                                                                |
| ----------- | ----------------------------------------------------------------------------- |
| Unit        | lexer tokens, parser rules, ID slugs, sorting, typography, escaping            |
| Fixtures    | the pipeline end to end                                                       |
| API         | signatures, immutability, error handling, no global state                     |
| Determinism | identical results on repeated runs, independent of source object identity     |
| Browser     | optional helpers with a minimal DOM; Temml and Paged.js are not retested       |
| Diagnostics | every code in [diagnostics.md](./diagnostics.md) has at least one fixture; the code module matches the catalog |
| Regression  | every fixed bug gets a fixture                                                |

Fragment tests (`fragment: true`) cover: output without `<body>` or generated sections; content before the first heading; headings that do not start at level 1; references outside the fragment (`info`); local footnotes; `idPrefix` on IDs, footnote and cross-reference links, `#` links and index anchors; the `RangeError` for several sources, and for `idPrefix` without `fragment`; identical blocks in document and fragment mode; no prefix in the AST or in diagnostics.

Further requirements:

- The suite uses Node's built-in test runner.
- A recovery test checks that invalid input still yields an AST and HTML.
- A robustness test checks large and pathological inputs (deep nesting, very long lines) finish in bounded time without crashing.
- No test depends on network access or on the clock.

## Coverage

The target is 90% overall and 95% for lexer, parser, validation, synthesis and rendering. `npm run test:coverage` enforces 90% of lines and functions and 80% of branches over `src/` (the optional browser helpers are tested with a fake DOM and excluded); the per-component targets are reviewed, not enforced.

## Continuous integration

Run on Node.js 22.12.0 and 24.x: `npm ci`, `npm run typecheck`, `npm run test:coverage`, `npm run lint`, `npm run format:check`, `npm run build`.
