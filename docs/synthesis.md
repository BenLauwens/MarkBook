# Document Synthesis

Synthesis creates the structures that need the whole document: part and book assembly, IDs, cross references, bibliography, glossary, index, footnotes and table of contents. It runs on the AST, never reparses source text, and is deterministic.

## Processing order

The order is normative. Implementations may subdivide a step but shall keep the observable behavior.

```text
Source Collection
 → Lexical Analysis → Block Parsing → Inline Parsing → AST Construction
 → Structural Validation
 ── synthesis ──────────────────────────────
 → Book Assembly
 → ID Assignment
 → Print-only Hidden Section Omission (when requested)
 → Outside Section Placement
 → ID Assignment for Created Sections
 → Cross-Reference Resolution
 → Bibliography Resolution
 → Glossary Generation
 → Index Generation
 → Footnote Validation
 → TOC Generation
 ───────────────────────────────────────────
 → Typography
 → HTMLBook Rendering
```

Why this order:

- Book assembly comes first because parts, matter assignment and source order decide where IDs live.
- IDs are assigned before outside placement so moved block content keeps its IDs. The moved `.outside` heading and all
    its attributes, including its ID, are discarded. A new level-1 destination receives its ID before references are
    resolved.
- Print-only omission runs after initial ID assignment and before relocation and generated contents. Hidden sections,
    including all descendants, do not contribute glossary entries, index locators or TOC entries. References from visible
    content to targets found only in omitted sections are rendered as text identifying the omitted target, not as links.
- In ordinary output, hidden sections remain visible, but generated TOCs, glossaries and indexes still ignore them;
    their definition lists stay in place. Hidden `.outside` sections are not relocated.
- IDs come before cross references so that every target exists when it is looked up.
- Bibliography, glossary and index generation create generated nodes using IDs assigned earlier or derived from
    authored content. Footnote validation only reports diagnostics and does not create nodes.
- The TOC comes last among synthesis steps because it lists final sections and parts.
- Typography runs after structure is final so that it only touches text nodes.

Structural validation (section hierarchy, attribute placement, content model, duplicate explicit IDs, malformed tables and lists) never modifies the AST. Reference validation (unresolved cross references, citations and footnotes) is a by-product of the matching synthesis step and is reported through the same diagnostics list. See [api.md](./api.md) for how phases map to the public API.

## Fragments

For a fragment ([api.md](./api.md#fragments)) synthesis is limited to what a single source can resolve:

- **Book assembly, TOC, bibliography, glossary and index generation are skipped.** Sections of type `toc`, `bibliography`, `glossary` or `index` are rendered as authored. Definition lists stay definition lists, and `INDEX_EMPTY`, `TOC_EMPTY`, `BIBLIO_EMPTY` and `GLOSSARY_DUPLICATE_TERM` are not reported. Index markers are still rendered as anchors with IDs.
- **IDs** are assigned and resolved inside the fragment as in a document. `idPrefix` is applied last, on the rendered output (see api.md).
- **Cross references and citations** are resolved against the fragment only. A reference to a target outside the fragment is not an error: it is rendered like a resolved one, and the diagnostic (`XREF_NOT_FOUND`, `BIBLIO_REFERENCE_NOT_FOUND`) is reported with severity `info`. A prefix is also applied to these links, so a caller that wants to link across fragments shall not use `idPrefix`.
- **Footnotes** are local to the fragment: all footnote diagnostics keep their severity. Numbering of footnotes, headings and environments is not done by MarkBook; it is the page's job (see [rendering.md](./rendering.md)).

## Book assembly

- Sources are ordered as given.
- Each source becomes a top-level section; its `data-type` assigns it to front-, main- or backmatter.
- Consecutive `part` attributes build part nodes (see [language.md](./language.md#4-parts)).

## ID assignment

See [language.md](./language.md#6-identifiers). Explicit IDs are reserved first, then generated IDs are assigned in document order.

## Outside section placement

In a book, a level-2 section with `.outside` and a top-level section type is moved into the first top-level section with
the same type. The moved heading, its attributes, and its inline title constructs are discarded; only its block
children are appended to the destination. If none exists, a top-level destination is created at the end of the book
using the heading's plain-text title. No heading is generated for the moved section or its source chapter. An
`.outside` section cannot contain nested headings (`OUTSIDE_SECTION_HAS_SUBSECTIONS`). Articles do not relocate
`.outside` sections.

## Cross-reference resolution

Every `[#target]` shall match an element ID in the final book. Valid targets: parts, sections, equations, figures, tables, footnotes, bibliography entries, glossary entries and anything else with an ID.

Missing target: `XREF_NOT_FOUND`. Ambiguous target: `XREF_DUPLICATE_TARGET`.

## Bibliography

A bibliography section is declared with `{data-type="bibliography"}` before its heading. This works for a top-level
section and for a level-2 section in an article or book. Entries reuse definition-list syntax with an `@key` term.

```markdown
{data-type="bibliography"}
# References

@knuth84
:   Knuth, Donald E. The TeXbook. Addison-Wesley, 1984.
```

```html
<dl data-type="bibliography">
  <dt data-type="biblioentry" id="knuth84">knuth84</dt>
  <dd data-type="bibliodescription">Knuth, Donald E. The TeXbook. Addison-Wesley, 1984.</dd>
</dl>
```

- Each direct definition list of each bibliography section becomes a generated `bibliography` node with one entry
    per term. Terms sharing one definition give one entry each. Entries are sorted by the first author's family name.
    MarkBook recognizes `Family, Given` and `Given Family` at the start of a plain-text description; when no author
    name can be inferred, it sorts by the full description. Sorting uses the locale-independent glossary order: NFC,
    lowercase, Unicode code points, then original text. Entries with the same family name are ordered by full
    description, then citation key.
- A term must be a single `@key` where the key matches `[\p{L}\p{N}_][\p{L}\p{N}_:.-]*`; otherwise `BIBLIO_INVALID_KEY` (error) at the term, and the entry stays in a definition list after the bibliography node.
- Keys are case-sensitive and unique across all bibliography sections. A duplicate produces `BIBLIO_DUPLICATE_KEY`
    (error) at the later term and is omitted; the first definition is kept. Citations and cross-references in any
    chapter target the retained entry.
- A key is an ID: generated IDs never take it and `[#key]` resolves to it.
- Citations `[@key]` link to the entry (`BIBLIO_REFERENCE_NOT_FOUND`).
- A bibliography with no entries and no nested bibliography target produces `BIBLIO_EMPTY` (warning).
- The parser creates no numbering or reference formatting; CSS owns presentation.

## Glossary

A glossary section is declared with `{data-type="glossary"}`. Every definition list of the document is a list of glossary terms, wherever it is written (bibliography sections excepted, see "Bibliography"). Without a glossary section the lists stay where they are and render as ordinary `<dl>` elements. With one, no definition list is rendered in place: all terms are moved into the glossary.

```html
<dl data-type="glossary">
  <dt data-type="glossterm">HTMLBook</dt>
  <dd data-type="glossdef">Semantic HTML vocabulary.</dd>
</dl>
```

- Entries are sorted in a locale-independent way: the key is the NFC-normalized term lowercased with `toLowerCase()`, compared by Unicode code point; ties are broken by the original code points.
- Terms are compared across the whole book, including all source files. For duplicates only the first definition is
    kept (`GLOSSARY_DUPLICATE_TERM`, warning); later definitions are omitted.
- Terms are compared after NFC normalization and case-sensitively; the sort key uses the plain text of the term. Terms sharing one definition give one entry each.
- All definition lists, in document order, are replaced by one generated `glossary` node placed in the first level-2
    glossary section, at the position of its first definition list (at its end when it has none). If there is no
    level-2 glossary section, the first level-1 glossary section is used. Further glossary sections receive nothing.
    Duplicates are checked over the whole document and the later one is reported at its term.
- Generation happens only when a glossary section exists.

## Index

Index terms are collected from inline `{term}` markers across the whole document. They are rendered into the first
level-2 section declared with `{data-type="index"}`, or the first level-1 index section if there is no level-2 target.

```html
<ol>
  <li data-type="index-term">
    HTMLBook specification<a href="#idx-1" data-type="index-locator"></a>
  </li>
</ol>
```

- The ID step gives every `{term}` marker an `idx-N` ID in document order (taken names are skipped, no `AUTO_ID_GENERATED`).
- One entry per distinct term (NFC-normalized, case-sensitive), with one locator per occurrence, wherever inline content occurs.
- Only the selected index section receives the complete index as its last child.
- Entries are sorted with the same locale-independent rule as the glossary.
- Generation happens only when an index section exists; an index section without terms produces `INDEX_EMPTY` (warning).
- The parser creates locator links only. Page numbers are added by Paged.js.

## Footnotes

A footnote has an inline reference `[^label]` and a definition `[^label]:`.

```html
This is a statement.<a data-type="footnote" href="#history"></a>

<div data-type="footnote" id="history">
  <p>Historical remark.</p>
</div>
```

- Every reference resolves to exactly one definition (`FOOTNOTE_MISSING_DEFINITION`, `FOOTNOTE_DUPLICATE_DEFINITION`).
- A definition without a reference produces `FOOTNOTE_UNUSED` (warning).
- Labels are unique across the whole book, because they become IDs in one HTML document.
- Definitions stay where they were authored; the step only reports and never changes the tree. `FOOTNOTE_MISSING_DEFINITION` is reported at each reference, `FOOTNOTE_DUPLICATE_DEFINITION` at the later definition and `FOOTNOTE_UNUSED` at the definition. Labels are case-sensitive.
- Print pagination dynamically moves each definition next to its first reference and clones it into the page margin; this is template behavior, not MarkBook synthesis (see [rendering.md](./rendering.md#footnotes)).
- Diagnostic order: duplicate definitions, missing definitions, unused definitions.

## Table of contents

A TOC is generated into the section declared with `{data-type="toc"}`.

```markdown
{data-type="toc" toc-level="4"}
# Contents
```

`toc-level` is an integer from 1 to 6 and defaults to 2 (`TOC_INVALID_LEVEL`). The output is a nested `<nav data-type="toc"><ol><li><a>` structure.

| Level (no parts) | Level (with parts) | Element           |
| ---------------- | ------------------ | ----------------- |
| -                | 0                  | part              |
| 1                | 1                  | top-level section |
| 2                | 2                  | sect1             |
| 3                | 3                  | sect2             |
| 4                | 4                  | sect3             |
| 5                | 5                  | sect4             |
| 6                | 6                  | sect5             |

All mainmatter sections take part (preface, foreword, introduction, chapter, appendix, bibliography, glossary, index) except the TOC section itself; frontmatter and backmatter sections are not listed. A part is listed when it contains a listed section. `toc-level` is the deepest level listed; an invalid value counts as 2 here (validation reports `TOC_INVALID_LEVEL`). Every TOC section with entries receives its own `toc` node as last child. A TOC without entries produces `TOC_EMPTY` (warning) and no node. Page references are added by Paged.js.

## Preservation rules

- Synthesis preserves authored content except that `.outside` relocation discards the moved heading, its attributes, and inline title constructs while appending its block children to the destination.
- Generated nodes are marked as generated in the AST.
- Synthesis does not reorder authored content except for `.outside` relocation and sorted glossary and index entries.
