# MarkBook

MarkBook turns a Markdown-inspired publishing language into semantic [HTMLBook](https://oreillymedia.github.io/HTMLBook/). It is aimed at technical books, standards, academic texts and software documentation that end up as printed or PDF publications.

Unlike CommonMark or GitHub Flavored Markdown, MarkBook models publishing structures (parts, chapters, glossaries, bibliographies, indexes, footnotes, cross references) rather than web-page formatting.

> **Status:** pre-implementation. This README and the [specification](./docs) describe the intended behavior; the package is not published yet. Decisions and deferred work are tracked in [docs/open-questions.md](./docs/open-questions.md).

## How it works

```text
Markdown sources → parse → AST → validate → synthesize → HTMLBook
                                                           ↓
                                      Temml (math) → Paged.js (pagination) → book / PDF
```

- MarkBook (TypeScript, Chevrotain) parses, validates, resolves references, generates glossary, bibliography, index, footnotes and table of contents, and renders semantic HTML.
- The browser renders math (Temml.js) and paginates (Paged.js). The package includes an example page template and stylesheet; the built example embeds its libraries, styles, fonts and images in one HTML file that opens directly in a browser, offline; for your own books you supply the fonts. Page numbers, running headers and page references are never computed by MarkBook.
- Output is deterministic: the same input always produces the same AST, diagnostics and HTML.
- Authoring mistakes are reported as diagnostics, not exceptions.

## Quick look

````markdown
{data-type="chapter"}
# Introduction

## Installation

Use ``E = mc^2`` for math and [#eq-emc2] to refer to an equation.[^history]

```math
E = mc^2
```

[^history]:

    Historical remark.
````

Each source file is one top-level section. One source gives an article (`<body data-type="article">`), several give a book (`<body data-type="book">`).
Use `instructions` and `meta-data` on a level-one heading for supporting material that should not appear in the generated table of contents.
Use `{data-type="slides"}` before a level-one heading to identify presentation material; for now it prints with the ordinary article layout, without slide boundaries.
Level-two and level-three headings may use `{data-type="slide"}` without changing their current appearance or numbering.
Use `{.hidden}` immediately before a heading, or `## Heading {.hidden}`, to omit that section from printable output while retaining it on screen. Compile with `print: true` for print previews and PDFs.
The example print template supports an optional academy-style title page; see [browser rendering](./docs/rendering.md#page-layout).

Highlights (full reference in [docs/language.md](./docs/language.md)):

| Feature          | Syntax                                                  |
| ---------------- | ------------------------------------------------------- |
| Sections         | `#` top-level section, `##` to `######` nested `sect1`–`sect5` |
| Section types    | `{data-type="appendix"}` before a top-level heading; top-level types also work on level-2 headings |
| Parts            | `{part="Part I"}` before a chapter                      |
| Attributes       | `{#id .class name="value"}` on the line before a block  |
| Admonitions      | `!!! kind "Title"` (any kind; `<aside>`; `{.inline}` or `{.wide}` controls print placement) |
| Environments     | `::: kind "Title"` … `:::` (unindented; always a `<div>`) |
| Definition lists | `Term` / `:   Definition` (also used for glossary and bibliography) |
| Math             | `` ``E = mc^2`` `` inline, ` ```math ` blocks           |
| Tables           | Julia Markdown pipe tables                              |
| Figures          | standard image link alone in a paragraph, or a `mermaid` fenced block (rendered by the consumer) |
| References       | `[#id]` cross reference, `[@key]` citation, `[^label]` footnote |
| Index            | inline `{term}`, generated into `{data-type="index"}`   |
| TOC              | `{data-type="toc" toc-level="3"}`                       |
| Raw HTML         | block and inline, passed through unchanged              |

## Programmatic use

```ts
import { compile } from "markbook";

const { html, diagnostics } = compile({
    sources: [
        { name: "chapter-01.md", content: "# Introduction\n\nHello." },
    ],
});
```

`parse`, `validate`, `render` and `compile` are described in [docs/api.md](./docs/api.md). Diagnostic codes are listed in [docs/diagnostics.md](./docs/diagnostics.md).

In the browser, start from `examples/book.html`: it wires the generated HTML, an example stylesheet, your fonts, Temml and Paged.js together. The optional `markbook/browser` helpers (`renderMath`, `paginate`, `renderBook`, `fillTemplate`) wrap Temml and Paged.js without ever corrupting the generated HTML. Run `npm run example` (it prepares missing assets automatically), then open `examples/book.built.html` or `examples/article.built.html` directly in a browser. Both built files are self-contained: no server, neighboring asset files or external library requests are needed. [examples/article.md](./examples/article.md) demonstrates unnumbered level-2 bibliography, glossary and index sections; the book demonstrates `.outside` sections moved into their matching level-1 sections. The example page also highlights code listings in the browser with highlight.js before pagination (a dev dependency of the example only; the generated HTML stays free of styling). See [docs/rendering.md](./docs/rendering.md).

## Requirements

- Node.js `>=22.12.0` (ES modules), or a modern browser for the ESM build.
- Runtime dependency: `chevrotain`. Optional peer dependencies: `temml`, `pagedjs`.
- Example font dependencies: STIX Two (pinned npm packages) and JuliaMono (official release pinned with a checksum in `scripts/assets.json`). See [rendering](./docs/rendering.md).

## Fragments

`compile({ sources: [cell], fragment: true, idPrefix: "c1-" })` renders one self-contained source as plain blocks, without `<body>` or generated TOC, index, glossary and bibliography. The optional `idPrefix` keeps IDs and internal links unique when several fragments share a page. Assembling sources into an article or a book stays the caller's job. See [docs/api.md](./docs/api.md#fragments).

For captions and other inline-only strings, use `compileInline({ sources: [{ name: "caption", content }] })`. It returns inline HTML and diagnostics without block wrappers, using MarkBook's inline parser and typography. Consumers must sanitize the HTML before inserting it into a page.

## Security

MarkBook passes raw HTML through unchanged and does not sanitize it; there is no secure mode. Link URLs and attribute values are passed through too. Sanitize the generated HTML before showing content from untrusted sources.

## Documentation

| Document                                 | Content                                |
| ---------------------------------------- | -------------------------------------- |
| [docs/language.md](./docs/language.md)   | syntax and HTML output                 |
| [docs/synthesis.md](./docs/synthesis.md) | processing order and generated content |
| [docs/rendering.md](./docs/rendering.md) | browser rendering and default CSS      |
| [docs/api.md](./docs/api.md)             | public TypeScript API                  |
| [docs/ast.md](./docs/ast.md)             | AST node kinds                         |
| [docs/diagnostics.md](./docs/diagnostics.md) | diagnostic catalog                 |
| [docs/conformance.md](./docs/conformance.md) | tests and fixtures                 |
| [AGENTS.md](./AGENTS.md)                 | contributor and agent guide            |

## License

See [LICENSE](./LICENSE).
