{part="Part II" #synthesis}
# Generated Content

Everything in this chapter depends on the whole book: identifiers, references, notes and the generated sections at the end.

{#installation}
## Installation

Run `npm install markbook`. Heading identifiers are generated from the title when no explicit ID is given, so the following headings receive the IDs `size-and-weight`, `größe-maß` and `repeated`, `repeated-2`.

## Size and Weight

Slugs keep Unicode letters.

## Größe & Maß

Both headings above resolve to different IDs.

## Repeated

First occurrence.[^fn-first]

[^fn-first]:

    Footnote labels are unique across the whole book.

## Repeated

Second occurrence receives a numeric suffix.

{#footnotes}
## Footnotes in Depth

A footnote definition may hold several blocks.[^fn-rich]

[^fn-rich]:

    A paragraph.

    * a list item
    * another list item

    ```ts
    const note = "listing in a footnote";
    ```

{#generated}
## Generated Sections

The contents, the bibliography, the glossary and the index at the end of the book are produced by synthesis. The index lists {Paged.js}, {Temml} and {HTMLBook}; the glossary defines the main terms and the bibliography lists [@knuth84] and [@lamport94]. See also [#footnotes] and [#tbl-constructs]. MarkBook also moves {Outside sections} from this chapter into the corresponding book sections.

{#outside-references .outside data-type="bibliography"}
## Chapter Sources

@markbook-source
:   The MarkBook language and its semantic HTMLBook output.

{#outside-glossary .outside data-type="glossary"}
## Chapter Glossary

Outside section
:   A level-2 section moved to its matching level-1 book section.

{#outside-index .outside data-type="index"}
## Chapter Index
