# AST

The AST is the only internal representation. Parsing builds it, validation reads it, synthesis completes it and the renderer turns it into HTML. It is JSON-serializable, immutable after construction and never contains HTML strings except for raw HTML nodes.

The TypeScript definitions live in `src/ast/` and shall match this file; the fixtures' `expected.ast.json` files are the executable reference.

## Common properties

```ts
interface Node {
    type: string;
    attributes?: { id?: string; classes?: string[]; named?: Record<string, string> };
    location?: SourceLocation; // absent on generated nodes
    generated?: true; // set by synthesis
}
```

- `attributes` holds the attribute block that precedes the node. Consumed attributes (`part`, `attribution`, `data-type` on top-level sections, `toc-level`) are stored in the dedicated fields below and not in `attributes`.
- `Inline` below means `InlineNode[]`.
- Serialization is canonical: keys appear in the order `type`, the node's own fields as listed here, `attributes`, `location`, `generated`. Optional fields that are absent are omitted, never `null` or `undefined`.

## Block nodes

{.inline}
| `type`            | Own fields                                                                       |
| ----------------- | -------------------------------------------------------------------------------- |
| `document`        | `mode: "article" \| "book" \| "fragment"`, `children` (parts and sections)                      |
| `part`            | `title: string`, `children` (top-level sections)                                 |
| `section`         | `sectionType: string`, `title: Inline`, `tocLevel?: number`, `children`           |
| `nestedSection`   | `level: 1..5` (sect1 to sect5), `sectionType?: string`, `title: Inline`, `children` |
| `paragraph`       | `children: Inline`                                                               |
| `figure`          | `src`, `alt`, `caption?: Inline` for images; `mermaid` (exact), `caption?: Inline` for Mermaid |
| `table`           | `align: ("left" \| "center" \| "right" \| null)[]`, `header: Inline[]`, `rows: Inline[][]`, `caption?: Inline` |
| `programListing`  | `language?`, `text` (exact)                                                      |
| `equation`        | `tex` (exact)                                                                    |
| `environment`     | `kind`, `title?: Inline`, `children` (blocks)                                    |
| `admonition`      | `kind`, `title?: Inline`, `children` (blocks)                                    |
| `blockquote`      | `children` (paragraphs), `attribution?: Inline` (makes it an epigraph)            |
| `list`            | `ordered: boolean`, `start?: number`, `tight: boolean`, `children` (`listItem`)   |
| `listItem`        | `children` (blocks)                                                              |
| `definitionList`  | `entries: { terms: Inline[]; definition: Inline }[]`                              |
| `footnoteDefinition` | `label`, `children` (blocks)                                                  |
| `rawHtml`         | `html` (exact)                                                                   |

Notes:

- `start` of a `list` is present for every ordered list (the number of the first marker, so possibly 1) and absent for unordered lists; the renderer writes `start` only when it is not 1.
- A `list` is `tight` when no item holds more than one block other than nested lists and no blank line separates the items; the renderer then emits `<li>text</li>` without `<p>`.
- `definitionList` entries with several terms share one definition.
- Synthesis replaces the `definitionList` of each `bibliography` section by a `bibliography` node (`entries: { key: string; description: Inline }[]`, sorted by the first author's family name). When a `glossary` section exists, all other definition lists of the document become one `glossary` node in the first level-2 glossary section, or the first level-1 glossary section when no level-2 target exists (`entries: { term: Inline; definition: Inline }[]`, sorted). The complete sorted index is appended to the first level-2 index section, or the first level-1 index section when no level-2 target exists (`entries: { term: string; locators: string[] }[]`; locators are index-term IDs). A `toc` node (`entries: { target: string; level: number; title: Inline }[]`) is appended to each section typed `toc` that has entries; an empty TOC receives no node. All generated nodes are marked `generated`.

## Inline nodes

| `type`              | Own fields                          |
| ------------------- | ----------------------------------- |
| `text`              | `value`                             |
| `emphasis`, `strong` | `children: Inline`                 |
| `inlineCode`        | `value` (exact, after unescaping escaped backticks) |
| `inlineMath`        | `tex` (exact)                       |
| `link`              | `href`, `children: Inline`          |
| `image`             | `src`, `alt`                        |
| `crossReference`    | `target` (an ID, without `#`)       |
| `citation`          | `key`                               |
| `footnoteReference` | `label`                             |
| `indexTerm`         | `term: string`, `id?` (set by synthesis) |
| `inlineHtml`        | `html` (exact)                      |

## Rules

- Every node produced by the parser carries a `location`.
- Literal nodes (`inlineCode`, `inlineMath`, `programListing`, `equation`, `rawHtml`, `inlineHtml`) and `figure.mermaid` store their content verbatim.
- Generated nodes (TOC, index and glossary entries, generated IDs) have `generated: true` and no `location`.
- The mdast, hast and CommonMark ASTs are never used as the primary representation.
