# MarkBook Language Reference

This document defines the authoring syntax and the HTMLBook output of each construct. It is the normative source for the language; [README.md](../README.md) only summarizes it.

Related documents: [synthesis.md](./synthesis.md), [rendering.md](./rendering.md), [diagnostics.md](./diagnostics.md), [ast.md](./ast.md), [open-questions.md](./open-questions.md).

Conventions:

- "Shall" marks a requirement; "may" marks an option.
- Every diagnostic code mentioned here is defined in [diagnostics.md](./diagnostics.md).

## Documents

| Sources   | Output                       | Interpretation                            |
| --------- | ---------------------------- | ----------------------------------------- |
| 1         | `<body data-type="article">` | The source is a single top-level section. |
| 2 or more | `<body data-type="book">`    | Each source becomes one top-level section. |

A single source can also be compiled as a fragment (see "Fragments" below).

Source order is preserved. A source name (for example `chapter-01.md`) is only used for diagnostics and source locations.

## Top-level sections

Every source shall start with exactly one level-1 heading, optionally preceded by an attribute block.

```markdown
{data-type="chapter"}
# Introduction
```

The `data-type` value is a lowercase identifier. Without it, the section is a `chapter`.

| Matter      | Allowed `data-type` values                                                                                 |
| ----------- | ---------------------------------------------------------------------------------------------------------- |
| Frontmatter | `halftitlepage`, `titlepage`, `copyright-page`, `dedication`                                               |
| Mainmatter  | `chapter`, `appendix`, `bibliography`, `glossary`, `preface`, `foreword`, `introduction`, `index`, `toc`   |
| Supporting  | `instructions`, `meta-data`, `slides` (rendered as authored, omitted from the generated table of contents) |
| Backmatter  | `acknowledgments`, `afterword`, `conclusion`, `colophon`                                                   |

An unknown value produces `SECTION_INVALID_TYPE`. A missing level-1 heading produces `SECTION_MISSING_H1`; a second one in the same source produces `SECTION_MULTIPLE_H1`.

The `slides` type identifies presentation material. For now a single slides source compiles as an ordinary article, preserving `data-type="slides"` on its section; it does not introduce slide boundaries or a presentation layout. Consumers such as JSCells may exclude slides sources from combined printing; MarkBook itself preserves all supplied sources.

## Fragments

A fragment is one source compiled with `fragment: true` ([api.md](./api.md#fragments)). It is a sequence of blocks, not a document, so the document-level rules are relaxed:

- No level-1 heading is required, and content may precede the first heading. `SECTION_MISSING_H1` and `SECTION_MULTIPLE_H1` are not reported. A heading of any level starts a section as described here, and `SECTION_LEVEL_SKIP` is only checked against the previous heading of the same fragment (the first heading never skips).
- The `data-type` and `part` attributes of a heading are accepted as usual, but a fragment never creates a part wrapper or book structure.
- The output has no `<body>` and no wrapper; the blocks follow each other in source order. Everything else, including block and inline syntax, typography and escapes, is identical to a document.
- Raw HTML is passed through, exactly as in a document.

## Nested sections

Headings of level 2 to 6 create `sect1` to `sect5`. Levels shall not be skipped (`SECTION_LEVEL_SKIP`).

| Heading  | Element                       |
| -------- | ----------------------------- |
| `#`      | top-level section             |
| `##`     | `<section data-type="sect1">` |
| `###`    | `<section data-type="sect2">` |
| `####`   | `<section data-type="sect3">` |
| `#####`  | `<section data-type="sect4">` |
| `######` | `<section data-type="sect5">` |

A `data-type` attribute on a nested section overrides its default `sectN` type. A level-2 heading may use any
top-level section type in the table above except `chapter`, which is reserved for level-1 sections. This makes the
same section types available in articles and within book chapters; these level-2 sections are not numbered.
Synthesis such as bibliography, glossary and index generation works in the selected level-2 section. For example:

```markdown
{data-type="bibliography"}
## References

@knuth84
:   Knuth, Donald E. The TeXbook. Addison-Wesley, 1984.
```

In an article, the level-2 section stays in the article. In a book, it stays in its source chapter by default.

### Sections omitted from print

Give a heading the `.hidden` class to keep the section on screen but omit it from print. Use the usual attribute
block immediately before the heading, or write `{.hidden}` at the end of the heading:

```markdown
{.hidden}
## Definitions from earlier lectures

### A subsection

This entire section is omitted when printing.

## Next section
```

The class applies to that heading and everything up to the next heading at the same or a higher level, including
subsections. It works at every heading level. A `.hidden` class on a non-heading block has no special meaning.
Compile or render with `print: true` for print previews and printable HTML: hidden sections are removed before
document synthesis, so they cannot create printed contents entries, glossary definitions or index locators. A term
occurring only in hidden sections has no printed index entry. A visible cross-reference, citation or footnote
reference whose only target was hidden becomes explicit text identifying the omitted target instead of a broken link.
Ordinary screen output retains the section and its references. Generated tables of contents, indexes and glossaries
exclude hidden sections even in ordinary output; their definition lists remain visible in place on screen.

Level-2 and level-3 headings may also use `data-type="slide"`, in ordinary documents as well as `slides` documents:

```markdown
{data-type="slide"}
## Overview

{data-type="slide"}
### Detail
```

For now this is a semantic marker only: heading sizes, section numbering, contents entries and layout remain the same as for the unmarked headings. The generated section keeps `data-type="slide"` and adds `data-level="2"` or `data-level="3"` to preserve its Markdown heading level for styling. This does not create slide boundaries or exclude a notebook from Print All; only a top-level `slides` declaration does that in JSCells.

### Outside sections in books

Add `.outside` to a level-2 heading to place that section outside its source chapter in a book:

```markdown
{data-type="glossary" .outside}
## Glossary

HTMLBook
:   Semantic HTML vocabulary.
```

The level-2 section's block children are removed from the source chapter and appended directly to the first level-1
section with the same `data-type`; no heading is generated for the moved section or its source chapter. The moved
heading, all of its attributes (including its ID), and its inline title constructs are discarded. If no matching
level-1 section exists, MarkBook creates one at the end of the book, using the heading's plain-text title. An `.outside`
section shall not contain nested headings (`OUTSIDE_SECTION_HAS_SUBSECTIONS`). A nested section cannot use
`data-type="chapter"`. In an article, `.outside` does not move the section.

For glossary and index synthesis, the first level-2 target in document order receives the generated content. If no
level-2 target exists, the first matching level-1 section is used. Bibliography synthesis continues to process each
bibliography section independently.

## Parts

A part groups consecutive top-level sections. Declare it with the `part` attribute.

```markdown
{part="Part I"}
# Chapter One

{part="Part I"}
# Chapter Two
```

Both chapters become children of one part, in source order. A part ends when another part begins, when a top-level section that is not a chapter appears, or at the end of the book. Parts are not numbered automatically.

## Attribute blocks

An attribute block is a line of `{...}` that applies to the **immediately following** block.

```markdown
{#intro .featured data-type="chapter" toc-level="3"}
# Introduction
```

| Syntax         | Output                                           |
| -------------- | ------------------------------------------------ |
| `#intro`       | `id="intro"`                                     |
| `.featured`    | `class="featured"` (several classes are allowed) |
| `name="value"` | `name="value"`                                   |

Rules:

- A blank line between the attribute block and its target breaks the association and produces `ATTRIBUTE_ORPHANED`.
- More than one attribute block on the same target produces `ATTRIBUTE_MULTIPLE_BLOCKS`.
- Attribute blocks shall not precede raw HTML (`ATTRIBUTE_ON_RAW_HTML`).
- A `{...}` line is an attribute block only if its content starts with `#` or `.` or contains `=`; otherwise it is inline text with an index term (see the "Inline elements" section).
- Some attributes are consumed and not emitted, for example `attribution` on epigraphs and `part` on top-level sections.

## Identifiers

Elements that need stable IDs: parts, top-level sections, nested sections, equations, figures, tables, footnotes, bibliography entries, TOC targets and index terms.

- Explicit IDs (`{#installation}`) are preserved. An explicit ID shall be a name (the "Inline elements" section); otherwise `ID_INVALID`. An explicit ID shall be unique in the whole document (all sources of a book, case-sensitive); every later use produces `ID_DUPLICATE`.
- Missing IDs are generated from the title: Unicode-normalize to NFC, lowercase (locale-independent), keep Unicode letters, marks and digits, turn whitespace into `-` and remove other punctuation. `Installation Guide` becomes `installation-guide`, `Größe & Maß` becomes `größe-maß`. A title that yields an empty slug uses `section` as base. A generated ID never starts with a digit (it would not be a valid CSS selector): the prefix `section-` is added, so `1. Documents` becomes `section-1-documents`.
- Generated IDs that collide receive numeric suffixes in document order: `installation`, `installation-2`, `installation-3`. A generated ID never collides with an explicit one.
- Generated IDs are deterministic and stable for identical input.
- Generated IDs are assigned to parts, top-level sections, nested sections and figures with a caption (base `figure` when the caption yields no slug). Equations, tables and other blocks only have the ID the author wrote. A footnote definition takes its label as ID unless it has an explicit ID, and the label is reserved so that no generated ID takes it. Footnote references use the definition's actual ID, including an explicit ID when present.
- The slug is made from the plain text of the title: the text of emphasis, strong, links, code and images is kept; math, references, index markers and inline HTML are ignored. Runs of whitespace become a single `-`.
- A generated ID that needed a numeric suffix is reported as `AUTO_ID_GENERATED` (info).

## Container blocks

### Environments

```markdown
::: theorem "Pythagoras"
In a right triangle, the squares of the legs sum to the square of the hypotenuse.
:::
```

```html
<div data-type="theorem">
  <h5>Pythagoras</h5>
  <p>In a right triangle, …</p>
</div>
```

An environment opens with `::: kind "Title"` (the kind is a lowercase identifier, the quoted title is optional) and closes with a line of `:::`. The content is not indented. Environments behave like admonitions: they hold paragraphs, lists, program listings, equations, block quotes and raw HTML, but no environments, admonitions, figures or tables. A `:::` line inside a fenced listing is content. An environment is always a `<div>`, part of the text flow; all classes are emitted as written. An unclosed environment gives `PARSE_UNTERMINATED_ENVIRONMENT`.

### Admonitions

```markdown
!!! note "Important"

    Content.
```

```html
<aside data-type="note">
  <h5>Important</h5>
  <p>Content.</p>
</aside>
```

The kind (`note` above) is a lowercase identifier other than a reserved HTMLBook structural name (below). MarkBook declares no standard admonition types. The kind becomes the `data-type` value, and the quoted title, if present, is rendered as an `<h5>`. An admonition is side material and is always an `<aside>`; an environment is the `<div>` counterpart. A stylesheet decides the placement: the example book sets admonitions in the outer margin in print. The class `inline` (`{.inline}` before the block, emitted as written) keeps one in the text column, while `wide` extends it into the outer margin. When both are present, `inline` takes precedence. MarkBook itself never adds classes to admonitions or environments.

Both environments and admonitions reject these reserved kinds:

- Document and section structure: `article`, `book`, `fragment`, `part`, all top-level section types listed above, `slide`, and `sect1` through `sect5`.
- Blocks and inline semantics: `equation`, `footnote`, `table`, `program-listing`, `tex`, `xref`, `biblioref`, `index-term`, `index-locator`, `epigraph`, `attribution`, `biblioentry`, `bibliodescription`, `glossterm`, `glossdef`.

Validation reports `ENVIRONMENT_RESERVED_KIND` or `ADMONITION_RESERVED_KIND` at the offending block. Recovery HTML retains the block's title and content but omits its reserved `data-type`, so it cannot masquerade as a footnote, part or other structural element. A named `data-type` attribute cannot override an environment/admonition's kind or restore a rejected kind. Other kinds remain valid, including `abstract`, `theorem`, `proof`, `template` and custom names. The example stylesheet gives some of these kinds specialized presentation; `abstract` remains an intentionally supported plain-block kind.

### Lists

Unordered markers: `*`, `+`, `-`. Ordered markers: `1.` and `1)`; a list may start at any positive integer. The maximum nesting depth is 3 (`LIST_MAX_DEPTH_EXCEEDED`). Inconsistent indentation produces `LIST_INVALID_INDENTATION`.

Simple items render as `<li>Item</li>`, not `<li><p>Item</p></li>`.

### Definition lists

Pandoc-compatible.

```markdown
HTMLBook
:   Publishing vocabulary.

JS
JavaScript
:   Programming language.
```

```html
<dl>
  <dt>HTMLBook</dt>
  <dd>Publishing vocabulary.</dd>
</dl>
```

Terms contain inline content. Definitions contain inline content only (`DEFINITION_INVALID_CHILD`).

### Block quotes and epigraphs

```markdown
> Quote
```

```html
<blockquote>
  <p>Quote</p>
</blockquote>
```

An `attribution` attribute turns a quote into an epigraph. The attribute is consumed.

```markdown
{attribution="Author"}
> Quote
```

```html
<blockquote data-type="epigraph">
  <p>Quote</p>
  <p data-type="attribution">Author</p>
</blockquote>
```

### Content model

| Container   | Allowed children                                                     |
| ----------- | -------------------------------------------------------------------- |
| Admonition  | paragraphs, lists, program listings, equations, block quotes, raw HTML |
| Environment | paragraphs, lists, program listings, equations, block quotes, raw HTML |
| List item   | paragraphs, lists, program listings, equations, block quotes, raw HTML |
| Footnote    | paragraphs, lists, program listings, equations, block quotes, raw HTML |
| Definition  | inline content only                                                  |
| Block quote | paragraphs only                                                      |

Sections, figures and tables (a table is a figure) are forbidden in all of them (raw HTML is not allowed in block quotes). Admonitions are also forbidden inside admonitions, list items and footnotes, and footnotes cannot contain footnotes.

Environments are also forbidden inside environments, admonitions, list items and footnotes.

Violations produce `ENVIRONMENT_INVALID_PARENT`, `ENVIRONMENT_INVALID_CHILD`, `ADMONITION_INVALID_PARENT`, `ADMONITION_INVALID_CHILD`, `LIST_INVALID_CHILD`, `DEFINITION_INVALID_CHILD`, `BLOCKQUOTE_INVALID_CHILD` and `FOOTNOTE_INVALID_CHILD`. They are validated before synthesis.

## Other blocks

### Paragraphs

Consecutive non-blank lines form a `<p>`.

### Figures

A standard Markdown image link that is alone in its paragraph becomes a figure. The link text is the `alt` text and the optional `title` attribute (written like the title of a table, the "Tables" section) is the `<figcaption>` content, parsed as inline content. Without a title there is no `<figcaption>`. A title after the URL (`![alt](url "title")`) is not allowed and produces `IMAGE_TITLE_NOT_ALLOWED`. An image anywhere else (inside running text, a heading or a table cell, or next to other content) is not allowed and produces `INLINE_IMAGE_NOT_ALLOWED`.

```markdown
{title="Overview of the architecture"}
![Architecture diagram](architecture.svg)
```

```html
<figure>
  <img src="architecture.svg" alt="Architecture diagram" />
  <figcaption>Overview of the architecture</figcaption>
</figure>
```

### Tables

Tables follow the Julia Markdown (`Markdown` standard library) pipe-table syntax: a header row, a separator row with optional alignment colons, and body rows.

```markdown
{#tbl-values title="Some values"}
| Name | Value |
|:-----|------:|
| a    |     1 |
```

A table is always rendered inside a `<figure data-type="table">`; the attribute block (ID, classes) belongs to the figure. The optional `title` attribute is parsed as inline content and becomes the `<figcaption>`, placed before the `<table>`; without a title there is no `<figcaption>`. Tables are therefore not allowed where figures are not allowed (the "Content model" section). The table has `<thead>` and `<tbody>`; alignment is preserved as the class `left`, `center` or `right` on each `<th>` and `<td>` (the generated HTML carries no presentational attributes; the stylesheet sets the alignment). Cells contain inline content only (`TABLE_INVALID_CELL_CONTENT`). Inconsistent column counts or a missing separator row produce `TABLE_STRUCTURE_INVALID`. A literal pipe inside a cell is written `\|`.

### Program listings

A fenced block with an optional language.

````markdown
```ts
const x = 1;
```
````

```html
<pre data-type="program-listing" data-code-language="ts">
const x = 1;
</pre>
```

The content is emitted exactly (HTML-escaped, nothing else). An unterminated fence produces `PARSE_UNTERMINATED_FENCE`.

A listing that itself contains three-backtick fences, for example MarkBook source, is opened and closed with four backticks instead. Lines of three backticks inside it are content; only a line of exactly four backticks ends it. The info string, the equation form (`math`) and the output are the same.

### Mermaid figures

A fenced block with the language `mermaid` is a figure. Its source is literal text, not Markdown, and is emitted as escaped text in a `<pre data-type="mermaid">` placeholder inside the figure. MarkBook does not render or validate Mermaid syntax; consumers may render the placeholder with a Mermaid implementation.

````markdown
{#workflow .inline title="A **workflow**"}
```mermaid
flowchart LR
  A --> B
```
````

The preceding attribute block applies to the figure, as for images. Its optional `title` becomes an inline-Markdown `<figcaption>` after the placeholder; IDs, references, generated caption IDs, placement classes and content-model restrictions are the same as for image figures. An unterminated fence reports `PARSE_UNTERMINATED_FENCE` and retains its source.

### Equations

A fenced block with the language `math`.

````markdown
{#einstein}
```math
E = mc^2
```
````

```html
<div data-type="equation" id="einstein" class="math-tex">
\[
E = mc^2
\]
</div>
```

The content is LaTeX and is preserved exactly. Temml renders it in the browser. The ID is explicit, no id will be generated automatically

### Footnote definitions

```markdown
[^history]:

    Historical remark.
```

```html
<div data-type="footnote" id="history">
  <p>Historical remark.</p>
</div>
```

The definition may appear anywhere in the book; labels are unique book-wide. Resolution rules are in [synthesis.md](./synthesis.md).

### Raw HTML

Block-level HTML is a pass-through escape hatch; see the "Literal content and raw HTML" section.

## Inline elements

| Syntax                         | Output                                                       |
| ------------------------------ | ------------------------------------------------------------ |
| `*text*` or `_text_`           | `<em>text</em>`                                              |
| `**text**` or `__text__`       | `<strong>text</strong>`                                      |
| `\`code\``                     | `<code>code</code>`                                          |
| `\`\`E = mc^2\`\``               | `<span class="math-tex" data-type="tex">\(E = mc^2\)</span>` |
| `[label](https://example.org)` | `<a href="https://example.org">label</a>`                    |
| `[#eq1]`                       | `<a href="#eq1" data-type="xref"></a>` (empty; CSS generates the text) |
| `[@knuth84]`                   | `<a href="#knuth84" data-type="biblioref">knuth84</a>`       |
| `[^note1]`                     | `<a href="#note1" data-type="footnote"></a>`                 |
| `{HTMLBook}`                   | `<span data-type="index-term" id="idx-1">HTMLBook</span>`    |
| inline HTML                    | preserved exactly                                            |

- An index term `{term}` shall not start with `#` or `.` and shall not contain `=`; otherwise the braces are an attribute block, so the two never clash. A literal brace is written `\{`.
- A code span that contains a backtick escapes it with a backslash; the source of a span holding a, a backtick and b renders `<code>a\`b</code>`.
- All internal references use fragment links (`#id`).
- Plain URLs are not detected; they stay text.
- A cross reference may target any element with an ID (`XREF_NOT_FOUND`, `XREF_DUPLICATE_TARGET`).
- Citation keys shall exist in a bibliography section (`BIBLIO_REFERENCE_NOT_FOUND`).
- Unterminated code or math produces `PARSE_UNTERMINATED_INLINE_CODE` or `PARSE_UNTERMINATED_INLINE_MATH`.

### Parsing order

1. inline mathematics
2. inline code
3. strong emphasis
4. emphasis
5. links and references
6. plain text

Literal containers are therefore protected before anything else runs.

### Inline parsing

The inline parser receives the lines of one block and joins them with `\n`; a line break stays a `\n` in the text. It emits only nodes with a `location`; delimiters belong to the location of their node. It never fails: syntax that is not completed stays plain text.

- **Text:** adjacent text is merged into one `text` node and empty text nodes are not produced.
- **Code:** a run of exactly one backtick opens a code span that ends at the next backtick that is not escaped; while searching, a backslash escapes a following backtick or backslash. A backslash followed by a backtick yields a backtick; every other backslash is kept, so `` `a\\` `` is the code `a\\`. A run of exactly two backticks opens inline mathematics that ends at the next run of two. The content of both is verbatim (not trimmed). A run of three or more backticks is plain text. Without a closing delimiter the opening run stays text and `PARSE_UNTERMINATED_INLINE_CODE` or `PARSE_UNTERMINATED_INLINE_MATH` is reported at it.
- **Emphasis:** `*` and `_` open emphasis, `**` and `__` strong emphasis. A delimiter run opens only if followed by a non-whitespace character and closes only if preceded by one. `_` and `__` do not open or close inside a word (`snake_case` stays text); `*` does. Delimiters of different kinds do not close each other, and unmatched delimiters stay text. `***x***` is `emphasis` containing `strong`.
- **Links:** `[label](href)` is a `link` whose label is parsed as inline content; `href` is non-empty, contains no whitespace and ends at the first `)`. A label contains no other link: brackets inside a label stay text. `![alt](src)` is an `image`; `alt` is raw text and there is no title. `[#id]` is a `crossReference` (target without `#`), `[@key]` a `citation`, `[^label]` a `footnoteReference`. A target, key or label is a *name*: a Unicode letter, digit or `_`, followed by Unicode letters, digits, `_`, `-`, `.` or `:`. Generated IDs (the "Identifiers" section) are always names, and a name is also the syntax of an explicit ID. Other brackets stay text. A bracket pair followed by `(…)` is a link even if its label looks like a reference.
- **Index terms:** `{term}` on one line is an `indexTerm`; `term` is raw text, trimmed. A `{` that does not form an index term stays text.
- **Inline HTML:** an opening, closing or self-closing tag (`<name …>`, `</name>`, `<name/>`) and a comment (`<!-- … -->`) are `inlineHtml` nodes holding the exact source. A tag has no `<` or `>` in its attributes. Text between an opening and a closing tag is parsed normally. `<` that does not form a tag stays text.
- **Escapes:** the escapes of the "Typography" section are removed here (`\|` too, so table cells work); `\#` is removed only at the start of a line. A backslash before any other character, including the characters typography escapes (`.`, `-`, `"`, `'`), is kept in the text; the typography step consumes it.
- **Literal nodes** (`inlineCode`, `inlineMath`, `inlineHtml`) protect their content from every other rule.

## Literal content and raw HTML

Inline code, inline mathematics, program listings, equation blocks, block raw HTML and inline raw HTML preserve their content exactly. Inside them the parser applies no Markdown, typography, LaTeX validation, attribute injection or normalization.

Raw HTML is never sanitized, rewritten, normalized or validated. Consumers that render untrusted sources shall sanitize the output (see [AGENTS.md](../AGENTS.md#security)).

## Typography

Applied to normal text only, after synthesis:

| Source          | Result        |
| --------------- | ------------- |
| `...`           | `…`           |
| `--`            | `–` (en dash) |
| `---`           | `—` (em dash) |
| straight quotes | curly quotes  |

Not applied inside literal content (the "Literal content and raw HTML" section). It is applied to the `text` nodes of every inline sequence (paragraphs, titles, captions, table cells, definitions, generated entries) and to the displayed plain strings: part titles and index entry terms. Attribute values such as image alt text are not changed. Typography is a separate step after synthesis and does not modify the AST it is given by the public API (it works on the copy).

- **Dashes and ellipsis:** matched longest first, from left to right: `---`, then `--`, then `...`. `----` gives an em dash and a hyphen; `....` gives an ellipsis and a period. A single hyphen never changes.
- **Double quotes:** `"` becomes an opening quote when the previous character is the start of the inline sequence, whitespace, or one of `(` `[` `{` `“` `‘` `–` `—`; otherwise a closing quote.
- **Single quotes:** `'` becomes an opening quote in the same positions and a closing quote (apostrophe) otherwise; a `'` directly before a digit is always a closing quote (`'90s`).
- **Context:** the previous character continues across emphasis, strong and link boundaries. Inline code, inline mathematics, images, references and citations count as a word character; index terms and inline HTML are transparent.

### Escapes

A backslash before one of these characters yields the literal character and suppresses its meaning: `\\`, `\*`, `\_`, `\[`, `\]`, `\{`, `\|`, a backtick and `\#` at the start of a line. Typography is suppressed by escaping its first character: `\...` stays three dots, `\--` stays two hyphens, `\"` and `\'` stay straight quotes. The whole run of the escaped character stays literal (`\....` stays four dots). A backslash before any other character is kept as is. The inline parser has already reduced `\\` to one backslash, so `\\"` cannot be distinguished from `\"`. Escapes are not interpreted inside literal content (the "Literal content and raw HTML" section), except escaped backticks in code spans.

## Block recognition

- **Indentation:** content that belongs to a list item, an admonition or a footnote definition is indented by exactly four spaces per nesting level; a tab counts as four spaces. Other indentation inside lists produces `LIST_INVALID_INDENTATION`.
- **Lists:** a change of marker character (`*`, `+`, `-`) or of ordered style (`.`, `)`) starts a new list. A list is tight when no item holds more than one block other than nested lists and no blank line separates items.
- **Raw HTML block:** a line that starts (after at most three spaces) with `<` followed by a letter, `/` or `!`. The block ends at the next blank line. Inline raw HTML is a tag, closing tag or comment inside running text.
- **Admonition, footnote definition:** the marker line (`!!! kind "Title"`, `[^label]:`) is followed by a blank line and an indented block.
- **Environment:** `::: kind "Title"` opens and a line of `:::` closes the environment; nested opens and closes are counted so that validation can report an inner environment.
- **Figure:** a paragraph that consists of exactly one image.
- **Equation and listing fences:** three backticks, ended by the next line of three backticks; or four backticks, ended by the next line of four backticks (lines of three backticks are then content).
- **Headings:** `#` markers followed by a space. A heading line cannot be continued over several lines.

### Lexical analysis

The lexer is line oriented. Every line is an optional content token followed by an `EOL` token (`\n`, `\r\n` or `\r`); an empty line has no content token and the last line may have no `EOL`. The tokens are lossless: their images concatenate to the source. The content token is the first rule that matches the whole line, ignoring leading spaces and tabs:

{.inline}
| Token        | Line                                                                                      |
| ------------ | ----------------------------------------------------------------------------------------- |
| `ATTRIBUTES` | `{...}` alone on the line, starting with `#` or `.` or containing `=` (see the "Attribute blocks" section)     |
| `FENCE_OPEN` | three or four backticks and an info string without backticks; starts the literal fence mode |
| `HEADING`    | one to six `#` followed by whitespace                                                     |
| `ADMONITION` | `!!! kind` with an optional quoted title, kind lowercase                                  |
| `ENVIRONMENT_OPEN` | `::: kind` with an optional quoted title, kind lowercase                           |
| `ENVIRONMENT_CLOSE` | a line of `:::`                                                                    |
| `FOOTNOTE_DEF` | `[^label]:` alone on the line                                                           |
| `HTML`       | `<` followed by a letter, `/` or `!`, after at most three spaces                           |
| `QUOTE`      | `>`                                                                                       |
| `TABLE_ROW`  | `\|`                                                                                      |
| `LIST_ITEM`  | `*`, `+`, `-`, `1.` or `1)` followed by whitespace                                        |
| `DEFINITION` | `:` followed by whitespace                                                                |
| `BLANK`      | spaces and tabs only                                                                      |
| `TEXT`       | anything else                                                                             |

In the fence mode the lines are `FENCE_LINE` (kept exactly, including indentation and whitespace-only lines) until a `FENCE_CLOSE`, a line of exactly as many backticks as the opening (three or four). A fence still open at the end of the source produces `PARSE_UNTERMINATED_FENCE` at the opening line. A line that starts with `{` followed by `#`, `.` or a name and `=`, and has no `}`, is `TEXT` and produces `PARSE_UNTERMINATED_ATTRIBUTE_BLOCK`. Inline constructs are not lexed here; the inline parser handles them.

### Block parsing

- **Recovery of section errors:** without a leading level-1 heading the section is untitled (`SECTION_MISSING_H1`); a further level-1 heading is parsed as a level-2 heading (`SECTION_MULTIPLE_H1`); a skipped level is reported and the section keeps its own level as a child of the current section (`SECTION_LEVEL_SKIP`).
- **Attributes:** the first of several attribute blocks applies and the others are dropped (`ATTRIBUTE_MULTIPLE_BLOCKS`, located at the extra block); an orphaned block is dropped; a block before raw HTML is dropped.
- **Lists:** a line that follows an item paragraph without a blank line continues that paragraph. Nested lists do not count when deciding whether the enclosing list is tight; each list decides for itself.
- **Admonitions and footnote definitions:** a marker line without the following blank line is reported (`PARSE_UNEXPECTED_TOKEN`) and the indented block is still parsed. A marker without a body is an empty container.
- **Definitions:** term lines are the text lines directly above a definition line; lines indented by four spaces continue the definition.
- **Tables:** a table is a run of lines starting with `|` or, without outer pipes, a text line followed by a separator row. Cells are split at unescaped `|`; an escaped `\|` stays in the cell text for the inline parser. A table without a separator row, with a ragged row or with a different number of separator cells is reported and kept (`TABLE_STRUCTURE_INVALID`).
- **Content model:** the parser keeps nested blocks it does not allow (an admonition in an admonition, a list in a block quote); validation reports them.
- **Locations:** a section starts at its attribute block and ends with its last content; a part has the location of its first section; the document has the location of the first source. Blocks do not include their attribute block.
- **Nesting limit:** containers nest at most 64 levels deep; deeper content is kept as a paragraph and reported as `PARSE_UNEXPECTED_TOKEN`.

### Validation

`validate` walks the AST in document order (pre-order) and never modifies it. All diagnostics are located at the offending node, if it has a location. Validation does not stop at the first problem and still visits the children of an offending node.

- **Identifiers:** the explicit ID (`attributes.id`) of every section, nested section and block is checked. An ID that is not a name gives `ID_INVALID` (and is not checked for duplicates). The first node with an ID owns it; later nodes with the same ID give `ID_DUPLICATE`.
- **TOC level:** a section whose `tocLevel` is not an integer from 1 to 6, or that still carries a non-numeric `toc-level` attribute, gives `TOC_INVALID_LEVEL`.
- **Content model:** the children of admonitions, list items, footnote definitions and block quotes follow the "Content model" section. A child that is not allowed gives the code of its parent: `ADMONITION_INVALID_CHILD`, `LIST_INVALID_CHILD`, `FOOTNOTE_INVALID_CHILD` or `BLOCKQUOTE_INVALID_CHILD`. Exceptions: an admonition that is a direct child of an admonition, a list item or a footnote definition gives `ADMONITION_INVALID_PARENT`; a block quote accepts paragraphs only. Raw HTML is allowed in admonitions, list items and footnote definitions (as pass-through, it is never examined). Figures, tables, definition lists and footnote definitions are not allowed in any container.
- **List depth:** a list with three list ancestors (depth 4) gives `LIST_MAX_DEPTH_EXCEEDED`. Deeper lists are not reported again. Depth counts list ancestors however many other containers lie between.
- **Inline images:** an `image` node that is not the single content of a figure paragraph gives `INLINE_IMAGE_NOT_ALLOWED` (in running text, headings, captions, table cells and so on).
- **Inline-only content:** table cells (`TABLE_INVALID_CELL_CONTENT`) and the terms and definitions of definition lists (`DEFINITION_INVALID_CHILD`) are inline content. Inline HTML there shall not be an opening or closing tag of a block-level element: `address`, `article`, `aside`, `blockquote`, `dd`, `details`, `dialog`, `div`, `dl`, `dt`, `fieldset`, `figcaption`, `figure`, `footer`, `form`, `h1` to `h6`, `header`, `hgroup`, `hr`, `li`, `main`, `nav`, `ol`, `p`, `pre`, `section`, `table`, `tbody`, `td`, `tfoot`, `th`, `thead`, `tr`, `ul` (tag names are case-insensitive). Every such tag is reported, including those inside emphasis and links.
- **Not validated here:** references, footnote labels, bibliography keys and the content of literal nodes (see synthesis).

## HTML structure

- **Sections:** `<section data-type="chapter" id="inline"><h1>Title</h1> ...</section>`. Nested sections use the same structure with `data-type="sect1"` to `"sect5"`, unless an authored type overrides it. The heading element is always `<h1>`; the depth is normally expressed by `data-type`. Sections marked `slide` additionally carry their Markdown heading level in `data-level`.
- **Parts:** `<div data-type="part" id="part-i"><h1>Part I</h1> ...sections...</div>`. A generated part ID is the slug of its title (`part-i`).
- **Body:** `<body data-type="book">` or `<body data-type="article">`. A fragment has no body and no wrapper element.
- **Attributes:** the attributes of the element itself come first (`data-type`, `href`, `src`, ...), then `id`, `class` and the named attributes of an attribute block in source order. A class list that the element already has (`math-tex` on equations) comes first. Values are HTML-escaped (`&`, `<`, `>`, `"`).
- **Serialization:** text is escaped (`&`, `<`, `>`); inline HTML and block raw HTML are written unchanged. Each block-level element starts on its own line; with `prettyPrint` the children of container elements are indented by two spaces per level. Inline content, `<pre>` content and raw HTML are never reindented. The output ends with a newline. `<img>` is written `<img src="…" alt="…" />`.
- **Tight lists:** the first paragraph of a tight item is written without `<p>`, directly after `<li>`; `<li>a</li>` when it is the only child, otherwise the other children follow on their own lines.
- **Equations:** `<div data-type="equation" class="math-tex">` containing `\[`, the TeX and `\]`, each on its own line.
- **Epigraphs:** `data-type="epigraph"` on the blockquote and an extra `<p data-type="attribution">`.
- **Generated nodes:** bibliography `<dl data-type="bibliography">` with `<dt data-type="biblioentry" id="key">key</dt>` and `<dd data-type="bibliodescription">`; glossary `<dt data-type="glossterm">` and `<dd data-type="glossdef">`; index `<ol>` with `<li data-type="index-term">Term<a …></a><a …></a></li>` (locators follow the term without whitespace; CSS adds the separators); TOC `<nav data-type="toc">` with nested `<ol><li><a href="#id">Title</a>…</li></ol>`, a new nested list inside the last `<li>` whenever the level increases.
- **Figures and tables:** the ID is emitted on `<figure>` and `<table>`.
- **Index terms:** IDs `idx-1`, `idx-2`, ... in document order; they never collide with explicit IDs (a collision skips the number).
- **Tables:** `<figure data-type="table"><figcaption>…</figcaption><table><thead><tr><th>...</th></tr></thead><tbody><tr><td>...</td></tr></tbody></table></figure>`; a class is only written for non-default alignment.
- **Ordered lists:** `<ol start="3">` only when the start is not 1.
