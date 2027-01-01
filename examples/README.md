# Examples

`article.md` is a single-source article demonstrating common MarkBook features, including unnumbered level-2 bibliography, glossary and index sections.

`book/` is a complete book that uses every construct of the MarkBook language. The sources are ordered by file name; each one is a top-level section. It demonstrates `.outside` bibliography, glossary and index content moved directly into their matching level-1 sections, without source-chapter headings. It compiles without diagnostics and is the input of the conformance fixture that covers the whole language.

| Path             | Purpose                                                                          |
| ---------------- | -------------------------------------------------------------------------------- |
| `article.md`     | Single-source article with level-2 bibliography, glossary and index sections.   |
| `book/*.md`      | Source files: front-, main- and backmatter, two parts, a bibliography, a glossary and an index. |
| `images/`        | SVG images used by the book.                                                     |
| `book.css`       | Example Paged.js stylesheet.                                                     |
| `book.html`      | Page template. The build replaces `<!-- markbook:body -->` with the compiled `<body data-type="book">`. |

## Fonts and modules

The example is self-contained and works offline. The fonts are available locally in `examples/fonts/` (the declarations are in `book.css`):

- `STIXTwoText-Regular.woff2`, `-Italic`, `-Bold`, `-BoldItalic`
- `STIXTwoMath-Regular.woff2`
- `JuliaMono-Regular.woff2`

The template loads Temml and Paged.js from `examples/vendor/`. The example asset step copies the vendor files and the fonts from pinned npm packages and the JuliaMono release into `examples/vendor/` and `examples/fonts/`. It applies the shared Paged.js pagination compatibility fixes and builds the syntax-highlighting bundle. The standalone build also embeds Mermaid and DOMPurify for isolated Mermaid rendering. The lockfile records npm versions; `scripts/assets.json` records JuliaMono's version, official release URL and archive SHA-256 checksum. Run `npm run example` to refresh these assets and write `book.built.html` and `article.built.html`; it also copies the `markbook/browser` helpers to `vendor/markbook/browser.js`. Both built files are self-contained. The MarkBook library itself never bundles or fetches fonts; for your own books, supply fonts the same way and respect their licenses.

## Notes

- The stylesheet generates all cross-reference text. Targets whose ID starts with `eq-`, `fig-` or `tbl-` are labeled "Equation", "Figure" and "Table"; every other target shows its heading title.
- Footnote definitions sit directly after the paragraph that references them, so that Paged.js can place them at the page bottom.
