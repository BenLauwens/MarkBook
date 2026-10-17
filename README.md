# HTMLBook Extended Markdown Parser

## Project Overview

HTMLBook Extended Markdown Parser is a TypeScript publishing system that converts a Markdown-inspired language into semantic HTMLBook. The language is designed for technical books, standards documents, academic texts, and long-form documentation.

Pipeline:

Markdown Sources -> Chevrotain Lexer -> Chevrotain Parser -> Custom AST -> Validation -> Synthesis (TOC, Glossary, Index, Footnotes, Bibliography) -> HTMLBook -> Temml.js -> Paged.js

## Core Features

- Book and article generation
- HTMLBook-oriented semantics
- Chapters, appendices, prefaces, forewords, introductions
- Parts
- Sections (sect1–sect5)
- Figures, tables, equations, listings
- Admonitions and sidebars
- Footnotes
- Cross references
- Bibliography and citations
- Glossary generation
- Index generation
- TOC generation
- Typography processing

## Dependencies

- TypeScript
- Chevrotain
- Temml.js
- Paged.js

## Top Level Sections

Frontmatter:
- halftitlepage
- titlepage
- copyright-page
- dedication

Mainmatter:
- chapter
- appendix
- bibliography
- glossary
- preface
- foreword
- introduction
- index
- toc

Backmatter:
- acknowledgments
- afterword
- conclusion
- colophon

Single source => article.
Multiple sources => book.

## Major Syntax

- Attributes: {#id .class key="value"}
- Sections: # .. ######
- Paragraphs
- Pipe tables
- Fenced code blocks
- ```math equations
- Footnotes: [^id]
- Citations: [@key]
- Cross refs: [#target]()
- Index terms: {Index Term}
- Pandoc definition lists
- Block quotes using >
- Admonitions using !!!

## Browser Rendering

Temml renders LaTeX to MathML.
Paged.js generates pagination, page references, running headers and footers.

## Default CSS

- A4
- STIX Two Text 11pt
- STIX Two Math
- JuliaMono 0.88em
- Recto/verso layout
- Roman frontmatter numbering
- Arabic mainmatter numbering

## Public API

parse()
validate()
render()
compile()

The AST is the primary public artifact.
