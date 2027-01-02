# Browser Rendering and Example Output

The parser emits semantic HTMLBook only. Mathematics, pagination, page numbers, running headers and footers, page references and PDF output are produced in the browser by Temml, Paged.js and CSS. The parser never knows a page number.

## Rendering chain

```text
HTMLBook → Temml (LaTeX → MathML) → Paged.js (pagination) → paginated book / PDF
```

## Mathematics

Equation blocks and inline math are emitted as containers (see [language.md](./language.md)). Temml converts the `\[...\]` and `\(...\)` content to MathML. The Temml stylesheet is required for correct output. In the example page template, the browser script assigns `data-number` to equations with an ID before pagination; CSS displays that number as `(n)` at the right margin, vertically centered on the equation.

## Example output (stylesheet and page template)

The parser returns an HTMLBook fragment. The CSS is an **example template**, not a mandatory part of the language: users adapt it to their own books and are responsible for their fonts and licenses.

The package provides an example that produces a complete, working page:

```text
examples/
  book/          source files of a book that uses every language construct
  images/        images used by the book
  book.html      page template (the build inserts the compiled body)
  book.css       example Paged.js stylesheet (also copied to dist/default.css)
```

The resulting `examples/book.built.html` contains everything needed to display the output without extra setup: inline example and Temml stylesheets, embedded fonts and images as data URLs, and inline Temml, Paged.js, highlight.js, Mermaid, DOMPurify and MarkBook browser code. It opens directly from disk (`file://`) in a browser, works offline and can be moved without neighboring asset files. It makes no external library requests. The editable page template still uses local asset paths; the example build embeds them in the final HTML and includes their license notices. The example asset step copies the fonts and modules from pinned npm packages and the JuliaMono release into `examples/fonts/` and `examples/vendor/`. STIX Two is pinned in `package.json` and the lockfile; JuliaMono has no dedicated npm package and is an explicit font dependency in `scripts/assets.json`, with a version, official GitHub release URL and archive SHA-256 checksum. The asset step requires its release URL to match the version and verifies the checksum before extracting the font and license. The MarkBook library itself never fetches or bundles fonts; users of their own books supply fonts and are responsible for their licenses.

### Listings and syntax highlighting

For print preview, PDF and printable HTML, compile with `print: true` so `.hidden` sections are omitted before
pagination and document synthesis. The example build does this. Screen compilation keeps them visible; the example
stylesheet also hides `section.hidden` under `@media print` as a fallback. Use print compilation rather than CSS alone
when references may target hidden content.

The language only emits escaped text inside `<pre data-type="program-listing" data-code-language="...">`. The generated HTMLBook carries no styling, only semantic markup (table column alignment is the class `left`, `center` or `right`). The example highlights listings in the browser before Paged.js starts. The pinned highlight.js bundle includes JavaScript, TypeScript, JSON, Markdown, HTML/XML, CSS, shell, C, Julia, MATLAB and Python, including aliases registered by highlight.js. Unknown languages remain plain. The `.hljs-*` colours are ordinary rules in `examples/book.css`. The core library does not depend on highlight.js.

### Mermaid figures

The standalone examples render Mermaid figures before numbering and pagination using a sandboxed, network-disabled iframe. SVG output is sanitized and its internal references are confined to the diagram. Invalid or unsupported diagrams stop rendering with an error. This example-specific protection does not sanitize other MarkBook output: raw HTML remains untrusted and consumers must apply their own sanitization.

Figures use the same light palette as JSCells, with JuliaMono labels at 8pt in the outer margin, 10pt in inline figures outside admonitions and footnotes, and 8.68pt in wide figures. Wide takes precedence for label size when both classes are present; inline takes precedence for placement. Before pagination, diagrams are proportionally reduced if necessary to fit the available width and page height, including captions and surrounding admonition or footnote content. They are never enlarged. A main-flow figure or its enclosing admonition that must be reduced to fit the page height starts on a new page, avoiding a Paged.js fragmentation loop. An oversized caption or surrounding content is reported as an error.

### Cross-reference text

`<a data-type="xref">` elements are empty. CSS displays their `data-title`, assigned by the shared `labelCrossReferences` browser helper. The example calls it after numbering and before pagination; JSCells also calls it on sanitized browser markup. Target IDs are compared exactly, without interpolating them into CSS selectors.

An explicit nonempty `data-label` takes precedence (the print template supplies labels such as `Figure 2`, `Table 1` and `eq. 3`). Otherwise a heading supplies its title, including part headings. Environments and admonitions use a capitalized kind, the assigned number if any, and the optional title, for example `Theorem 2: Continuity` or `Template: Reusable pattern`. Any other target, including a paragraph, uses its ID. Missing or ambiguous targets also retain a visible ID fallback and produce an error message; JSCells displays it as a post-processing warning. Before labeling runs, CSS displays the link's `href` instead of leaving it invisible. Documents can customize the labels or CSS without changing semantic link targets.

Structural HTMLBook names cannot be environment or admonition kinds: validation rejects them, and recovery output omits the conflicting `data-type` while preserving content. See [language.md](./language.md#admonitions) for the reserved names. This prevents custom blocks from being hidden as footnotes or paginated as parts.

### Template environments

Admonition and environment content uses the default body text colour, in browser and print. Only type labels and titles use the kind's accent foreground; tinted backgrounds and borders remain unchanged.

Proof headers use bold `Proof.` in print and bold `PROOF.` in the JSCells browser view, followed by the optional title in normal weight. The dot belongs to the type label, not the end of the title.

All environment and admonition titles use normal weight, including theorem, proposition, lemma, corollary, definition, axiom and custom kinds. Type labels retain their existing bold styling.

In print, template environments show bold `Template.` followed by the optional normal-weight title inline, matching the proof header layout. Templates remain unnumbered.

The `template` kind uses a soft dusty-rose background (`#f8eef2`), muted berry label/title foreground (`#75445c`), pale rose border (`#dfc1ce`) and rose accent (`#ab718c`), distinct from the green `definition` palette. JSCells uses the same palette in light browser mode and print, with a dark-mode variant for browser readability. Like other environments, it stays in the main text and is not numbered.

```markdown
::: template "Reusable pattern"
Replace the placeholders with your own content.
:::
```

### Example typography

| Use            | Font family              | Size      |
| -------------- | ------------------------ | --------- |
| Body           | `"STIX Two Text", serif` | 10pt, with 13.5pt line height |
| Code, listings | `"JuliaMono", monospace` | 8.68pt in the 10pt body; scales with surrounding text |
| Mathematics    | `"STIX Two Math"`        | inherited |
| Captions in main text | body font, italic | 9pt       |
| Captions in outer margins | body font, italic | 8pt    |

The example uses font stacks with fallbacks, so output remains readable if a font file is missing.

Printed admonitions use 8pt text in the margin, inline and wide layouts. They have one full-width tinted header inside the border. The kind label and optional title flow inline: the first line starts with the kind followed by the title, and continuation lines start at the header's left text edge, underneath the kind rather than in a separate title column. Long titles and unbroken header text wrap within the box rather than widening or escaping it. The body remains below the header. Abstracts retain their plain-block layout; figures and footnotes are made visible separately without overriding admonition layout.

Code blocks inside admonitions or environments use a 1px left border, matching their right border's width. Standalone code blocks retain their 4px left accent; container borders and code-block colors are unchanged.

Type labels and titles use `--admonition-color`, not the decorative `--admonition-left` border accent. Every supplied palette has at least 4.5:1 text contrast against its tinted background, with softer colours for the outline and left accent. JSCells uses the same palette in light browser mode and print, with separately contrast-checked dark browser palettes. Browser title grids allow both tracks to shrink, and long unbroken kinds and titles wrap within their box. Print environments also wrap unbroken header text. Browser footnote paragraphs use a positive 0.2em separation, not the negative margin used to compensate for environment flex gaps.

When the inline header is present, the combined kind-and-title block is justified (the last line stays left-aligned), and the aside's standalone generated kind label is suppressed. Untitled admonitions retain their standalone, left-aligned label.

### Page layout

The example template can turn a top-level `titlepage` section into an academy-style cover. Add any of `data-university`, `data-author`, `data-rank`, `data-rank-2`, `data-year`, `data-course` or `data-badge-url` to its attribute block:

```markdown
{data-type="titlepage" data-university="Royal Military Academy" data-author="Ben Lauwens, Dr. ir" data-rank="Colonel IMM" data-rank-2="Professor" data-year="2026" data-course="ES123"}
# Computer Algorithms and Programming Project
```

The heading is the title. Fields are plain text; the optional second rank is a separate line. The university defaults to Royal Military Academy and the badge defaults to the bundled academy badge. An optional badge URL must be HTTPS or a relative path; a custom image must be available when paginating. The standalone example embeds the default badge and works offline. A titlepage without these attributes retains the existing template layout. The compiler preserves these ordinary attributes and does not itself generate a cover; the example template creates it before pagination. Extra section content remains in the document after the cover.
The author's name is larger than the rank lines, smaller than the university name and shares the title colour. The header and year decorations use matching vector hairlines, with the left header lines extending behind the badge.

A source headed `{data-type="slides"}` currently uses the ordinary article layout, including Arabic page numbers, rather than a presentation layout. Dedicated slide rendering and printing are deferred.

Level-2 and level-3 headings marked `{data-type="slide"}` retain their ordinary heading sizes and layout. The renderer preserves the marker and emits `data-level="2"` or `data-level="3"`; the template uses this level to keep level-2 section numbering, contents labels and running titles unchanged.

- Paper: `A4`.
- Mirrored margins: top 2.5 cm, bottom 2.5 cm, inside 1.5 cm, outside 7.5 cm. The main text column is 12 cm wide, and the outer margin has 6.5 cm of usable width after padding.
- Recto/verso layout.
- Section and subsection headings stay with at least two lines of following text before a page break. The page handler counts lines across blocks, including when the first paragraph is only one line long.
- A program listing that does not fit moves to the next page if fewer than eight rendered lines fit in the remaining space; otherwise it splits across pages. Wrapped and blank lines count as rendered lines. Listings inside environments and inline or wide admonitions can split too; outer-margin items retain their existing height limit.
- Standalone fenced program listings span the text column and outer margin at the main-text code size, like JSCells editor panes. Listings inside admonitions and environments keep their container's placement and typography; an explicitly `.inline` listing remains in the text column.
- The example's Paged.js compatibility fixes handle split text and intervening inline elements, remeasure listing overflow without stale markers, allow wide content in the outer margin, and report pagination that cannot make progress rather than silently losing content. SVG drawings move as a unit when they do not fit, and drawings without text are preserved when later content moves to the next page.
- Compact: little whitespace around headings, compact listings and tables, minimal chapter-opening waste.

### Numbering

Page numbering:

- Frontmatter (`halftitlepage`, `titlepage`, `copyright-page`, `dedication`) is not numbered.
- Numbering starts at the first mainmatter section. If that section is not a chapter (for example `toc`, `preface`, `foreword` or `introduction`), it and every following mainmatter section up to the first chapter or part are numbered with lowercase Roman numerals (`i`, `ii`, ...).
- The first `chapter`, or the `part` that contains it, restarts the numbering in Arabic numerals from `1`; all later mainmatter (including `appendix`, `bibliography`, `glossary` and `index`) continues in Arabic numerals.
- The example page marks these sections before pagination (`data-numbering="roman"` and `data-numbering-start`), because Paged.js cannot select by position and continuation fragments of a split section lose their siblings.
- Backmatter (`acknowledgments`, `afterword`, `conclusion`, `colophon`) is not numbered.
- Frontmatter and backmatter top-level sections start on a new page. Every top-level mainmatter section (including parts, and chapters inside parts) starts on a new recto page. Nested sections stay in the flow; article and book level-2 sections such as bibliography, glossary and index are unnumbered. An article's nested bibliography follows the preceding content without a page break.
- Blank pages that result from a recto break have no page number and no running text in any margin box.
- Index terms in the text (`span[data-type="index-term"]`) are set in italics.
- The first page of a numbered level-1 section starts on a recto page. Both Roman and Arabic page numbers are centered on the section's opening page and use the outside footer corner on subsequent pages (left on verso, right on recto). Blank pages show no number.

Heading numbering:

- Chapters and parts are not numbered.
- `sect1` receives a generated number (`1. Installation`), restarting at 1 in each chapter. A level-2 section using a top-level `data-type` instead of `sect1` is not numbered. Numbers are never stored in the MarkBook output. The example page template sets a `data-number` attribute on each `sect1` heading at render time and the CSS prints it, because Paged.js turns `counter-reset` into negative increments that break when a chapter is split across pages. The same script prefixes the numbers in the table of contents and sets a `data-running-title` attribute ("1. Installation") that feeds the running footer.
- Level-2 sections with a top-level `data-type` use the same heading style as other level-2 headings. In a book, `.outside` moves only the section's block children directly into the matching top-level section; its heading, attributes and inline title constructs are discarded. If no target exists, the heading's plain-text title names the new top-level section. `.outside` sections cannot contain subsections.

### Asides

An admonition is an `<aside>` and an environment is a `<div>`; the page script and the stylesheet decide where each goes. In print an admonition is an environment-like box with a soft border. The bold, capitalised kind followed by a dot and the title (when present) form one full-width header block, including wrapped titles, with the kind's readable text foreground and light background colour. The border accent is decorative and may be lighter than the text. The content starts below on a plain background in the body text colour. Printing always uses the browser light palette, independently of the browser's preferred colour scheme, and preserves the header background when printing. `{.inline}` keeps an admonition in the text column; `{.wide}` extends it into the outer margin like a wide figure. If both are present, `inline` takes precedence.

Each `<aside>` without `inline` or `wide` is moved to the outside margin, vertically centered on the page where it is defined, 0.5 cm from the page edge and 0.5 cm from the text. The example uses the margin boxes `@left-middle` and `@right-middle`. A running element holds only one aside and Paged.js repeats it on every later page, so the page template fills the margin box itself after each page is laid out: it stacks all asides and footnotes defined on the page (they never overlap) and empties the box on pages without an aside. Display equations in the margin are fitted to its width, because browsers do not break display math. A display equation that is too wide is split into lines with a hanging indent, only at top-level nodes, choosing the cheapest set of breaks: after wide spaces first, then before or after text (`\\text{…}`), then implications (`\\implies`, `\\to`), relations (`=`, `<`, `\\in`), after commas and semicolons, before `+` and `-`, and before products and set operators last. Automatically split equations are left-aligned in the margin, including the first line; single-line equations remain centered. Unary signs and breaks inside fractions, groups or scripts are never used, and nothing is scaled; an equation that still does not fit logs a console warning. Equations containing an `mtable` (for example `aligned`) are left alone, so authors keep control with `\\` and `aligned`, including their alignment. The stack keeps the order of the document. It is measured in the wide outer margin box and must fit in the largest free space beside wide figures and admonitions, or in the page when there are none; an item that does not fit moves to the next nonblank page together with every later item. The stack is then moved into the nearest gap where it fits. Trailing items receive continuation pages (see "Footnotes").

### Wide figures

Default-sized monospace labels in inline SVG use the inline-code print sizes: 8.68pt in main content and inline figures, and 6.92pt in the outer margin, an admonition or a wide figure. If a figure has both `wide` and `inline`, inline takes precedence and its labels use 8.68pt. Generic `monospace` and `ui-monospace` labels use the same JuliaMono font as printed code; explicitly named fonts are preserved. The page handler compensates for SVG view-box scaling and figure transforms, including in margin copies. Explicit `font-size` attributes or inline font sizes on a label or its SVG ancestors remain authoritative; proportional fonts are unchanged. This applies to SVG `text` and `tspan` nodes in the print document, not text inside external SVG images.

In print every figure and table without the classes `wide` or `inline` is moved to the outer margin like an aside, stacked with the asides and footnotes of its page. Images are scaled to the width of the margin; other content, such as a table that cannot wrap any further, is scaled down only when it overflows; a caption is never scaled. The browser rendering is unchanged.

Place `{.inline}` before an image or table to keep its figure wrapper and caption only in the main text column, with no outer-margin copy. The `inline` class takes precedence over `wide`: `{.wide .inline}` also stays within the main text column and does not extend into the margin.

A figure with the class `wide` (`{.wide}` before the image) is emitted with `class="wide"`. The example stylesheet extends it from the inner margin into the outer margin, up to 0.5 cm from the page edge, using the page-side classes Paged.js puts on each page.

Tables with `wide` or `inline` can split between rows, using the remaining space on the current page instead of moving the whole table to the next page. Their `<thead>` is repeated on each continuation page before rows are measured, so its height is included in pagination. The caption appears only at the start and stays with the header and first row. Column widths use the browser's automatic table layout and text wraps at normal word boundaries, without forced breaks inside words; `inline` still takes precedence over `wide`. Rows remain together, so an individual row must fit on one page. Images and outer-margin tables keep their existing unsplit layout.

### Running footers

- Verso: top-level section title, right footer.
- Recto: current `sect1` title, left footer.
- The first page of a chapter shows no running footer.

### TOC and index

The parser emits links; Paged.js adds the page references (`Introduction ........ 5`, `HTMLBook ........ 12, 24, 37`). When pagination removes an ID from a split element, the shared Paged.js compatibility layer finds its rendered fragment via its source reference, and the template restores missing unique anchors after pagination. This keeps both page references and links usable without creating duplicate IDs. The look is defined entirely in CSS. Paged.js does not support `leader()`, so the example draws the dotted leader with a flex layout and a bordered `::before`, and the page number with `target-counter()` in `::after`. For split TOC links the spacer appears on the final fragment, even when Paged.js suppresses generated content on continuations.

Overflow detection ignores collapsed zero-size text nodes rather than treating an ancestor's margin as their own. This allows nested TOC lists to continue on the next page without leaving entries in an off-page column.

TOC level-2 entries use the normal body size (10pt). Level-1 entries and part entries are slightly larger (11pt); levels 3, 4 and 5, when included, are slightly smaller (9pt). These sizes apply to the entry text and its page number, without compounding through nested lists. Part entries are bold.

### Bibliography

The print stylesheet keeps each bibliography key with its description and avoids breaking within the description. A bibliography can break between entries; an entry taller than a page cannot be kept together.

### Footnotes

The example renders footnotes in the outer margin, like asides, with justified text. Footnote numbers are assigned by definition identity, in first-reference order, restarting per chapter (top-level section). Repeated references reuse the same number, even across sections; the first reference determines the owning section. Definitions may be authored in a different order. IDs are matched as strings, not CSS selectors, so punctuation, Unicode and numeric-leading labels work; explicit definition IDs are respected by reference links.

The page template replaces each footnote link with a superscript call (`.footnote-call`). Only the first call moves the definition next to it, hidden in the text; later calls do not move or duplicate it. After each page is laid out, the definition is cloned into the outer margin and stacked with the page's asides. Each definition is a block with a normal-weight superscript number, without a period, in a compact fixed-width column. A 1em left inset (relative to the 8pt footnote text) includes the number and a small gap; wrapped lines and subsequent paragraphs align at the same text edge. The body is moved into a `<template>` and `template.content` is the render root; otherwise Paged.js re-parses the HTML and ejects the note from its paragraph. JSCells browser mode uses the same identity-based numbering helper without moving definitions.

When margin items remain after the last content page, the handler appends continuation pages until the queue is empty. They inherit the final page's named layout, alternate recto/verso normally, and contribute to the reported page count. Blank pages neither display nor consume pending margin content. An item that cannot fit beside a wide figure or admonition is deferred. A single item taller than a full page is not split automatically: pagination reports an error asking the author to shorten it or move its content into the main text, rather than silently clipping it. Asides, figures and tables can use `.inline` for this.

## Browser helpers

The package exports optional helpers as `markbook/browser` (`dist/browser.js`). They live under `src/browser/`, are never imported by the main entry point, and do not replace Temml or Paged.js, which the caller passes in. They use structural types, so they need no DOM library. Errors raised by Temml or Paged.js shall not corrupt the generated HTML.

- `renderMath(root, temml, { selector = ".math-tex" })` renders every not yet rendered element. It strips the `\[ \]` or `\( \)` delimiters, calls `temml.render(tex, element, { displayMode, throwOnError: true })` and sets `data-math-rendered="true"`. When Temml throws, or the delimiters are missing, the element keeps its original text and an entry `{ element, message, source }` is added to `errors`. Returns `{ rendered, errors }`.
- `paginate(paginator, { fonts })` awaits `fonts.ready` (a failure is ignored), then calls `paginator.preview()`. It never throws and returns `{ ok: true, pages? }` or `{ ok: false, error }`.
- `renderBook({ root, temml, paginator, fonts, selector })` renders the math first, then paginates, even when some math failed. Returns `{ math, pagination }`.
- `fillTemplate(template, body)` replaces the single body marker (`<!-- markbook:body -->`, exported as a constant) of a page template with a compiled body. It throws `RangeError` unless the marker occurs exactly once.
- `numberFootnotes(root)` assigns `data-number` to references and their definitions and returns `{ references, errors }`. Each entry is `{ reference, definition, number, first }`; only the first reference to a definition has `first: true`. It matches local `href` IDs without selector interpolation and reports missing or ambiguous targets as error messages. It never moves DOM nodes. Callers surface the errors; the example logs them and JSCells browser mode displays warnings.
- `labelCrossReferences(root)` assigns `data-title` to cross-reference links using the label rules above and returns `{ errors }`. Missing or ambiguous targets are reported explicitly, with visible fallback text retained. It can be called again after numbering changes.

### Asset step

`npm run assets` copies the files listed in `scripts/assets.json` into `examples/vendor/` and `examples/fonts/`: from the pinned `temml`, `pagedjs` and `@fontsource/stix-two-*` devDependencies, and from the pinned JuliaMono release archive, whose SHA-256 checksum is verified. `npm run example` runs it when any required asset is missing, compiles `examples/book/` together with the project documentation, bundles the browser module imports, embeds the libraries, stylesheets, fonts, images and license notices, and writes the self-contained `examples/book.built.html` (gitignored). Open that file directly in a browser; serving it over HTTP is not required. `npm run build` also writes `dist/browser.js` and `dist/default.css` (a copy of `examples/book.css`).