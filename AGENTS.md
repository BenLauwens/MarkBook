# AGENTS

## Purpose

Implement the HTMLBook Extended Markdown Parser.

## Mandatory Stack

- TypeScript
- Chevrotain
- Temml.js
- Paged.js

Forbidden as primary parser:
- markdown-it
- marked
- remark
- unified
- commonmark parsers

## Architecture

Markdown Sources
  -> Chevrotain Lexer
  -> Chevrotain Parser
  -> Custom AST
  -> Validation
  -> Synthesis
  -> HTMLBook Rendering
  -> Temml.js
  -> Paged.js

## Processing Pipeline

1. Source collection
2. Lexical analysis
3. Block parsing
4. Inline parsing
5. AST construction
6. Section validation
7. ID assignment
8. Cross-reference resolution
9. Book assembly
10. Glossary generation
11. Index generation
12. Footnote collection
13. Bibliography resolution
14. TOC generation
15. Content validation
16. Typography
17. HTML rendering

## AST Requirements

Document nodes:
- Book
- Article

Structural nodes:
- Part
- Chapter
- Appendix
- Bibliography
- Glossary
- Preface
- Foreword
- Introduction
- IndexSection
- TocSection
- Sect1..Sect5

Block nodes:
- Paragraph
- Figure
- Table
- ProgramListing
- Equation
- Admonition
- BlockQuote
- DefinitionList
- FootnoteDefinition
- RawHtml
- OrderedList
- UnorderedList

Inline nodes:
- Text
- Emphasis
- Strong
- InlineCode
- InlineMath
- Link
- CrossReference
- CitationReference
- FootnoteReference
- IndexTerm
- InlineRawHtml

## Content Model Rules

Admonitions:
- paragraphs
- lists
- tables
- listings
- equations
- blockquotes

List items:
- paragraphs
- lists
- tables
- listings
- equations
- blockquotes

Blockquotes:
- paragraphs only

Tables and definition list definitions:
- inline content only

## Raw HTML

Raw HTML is preserved unchanged.
Markdown is not parsed inside raw HTML.
Attributes may not be attached to raw HTML.

## Diagnostics

Return diagnostics instead of throwing for authoring errors.
Important codes:
- SECTION_LEVEL_SKIP
- ID_DUPLICATE
- XREF_NOT_FOUND
- FOOTNOTE_MISSING_DEFINITION
- GLOSSARY_DUPLICATE_TERM
- BIBLIO_REFERENCE_NOT_FOUND
- ADMONITION_NESTED

## Conformance

Must include fixture-based tests for parsing, validation, synthesis, rendering, Temml integration, and Paged.js integration.
Minimum coverage: 90%.
