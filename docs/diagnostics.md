# Diagnostics

Diagnostics are first-class output. Authoring errors are reported, never thrown. Codes are part of the public API: within a major version a code is never renamed, removed or given a different meaning.

Severities:

- `error`: a mandatory language rule is violated; the document is invalid.
- `warning`: the document is valid but probably wrong.
- `info`: informational; emitted only when `reportInfo` is set.

This file is the single catalog. The implementation shall define the codes in one TypeScript module and a test shall check that module against this table.

## Parsing

| Code                                 | Severity |
| ------------------------------------ | -------- |
| `PARSE_UNEXPECTED_TOKEN`             | error    |
| `PARSE_UNTERMINATED_ATTRIBUTE_BLOCK` | error    |
| `PARSE_UNTERMINATED_INLINE_CODE`     | error    |
| `PARSE_UNTERMINATED_INLINE_MATH`     | error    |
| `PARSE_UNTERMINATED_FENCE`           | error    |
| `PARSE_UNTERMINATED_ENVIRONMENT`     | error    |

## Sections

| Code                   | Severity |
| ---------------------- | -------- |
| `SECTION_MISSING_H1`   | error    |
| `SECTION_MULTIPLE_H1`  | error    |
| `SECTION_LEVEL_SKIP`   | error    |
| `SECTION_INVALID_TYPE` | error    |
| `OUTSIDE_SECTION_HAS_SUBSECTIONS` | error |

`SECTION_INVALID_TYPE` includes using `data-type="chapter"` on a nested section; `chapter` is reserved for level-1 sections.
`OUTSIDE_SECTION_HAS_SUBSECTIONS` is reported at a nested heading inside a section marked `.outside`.

## Attributes and identifiers

| Code                        | Severity |
| --------------------------- | -------- |
| `ATTRIBUTE_ORPHANED`        | error    |
| `ATTRIBUTE_ON_RAW_HTML`     | error    |
| `ATTRIBUTE_MULTIPLE_BLOCKS` | error    |
| `ID_DUPLICATE`              | error    |
| `ID_INVALID`                | error    |
| `AUTO_ID_GENERATED`         | info     |

## References

| Code                           | Severity |
| ------------------------------ | -------- |
| `XREF_NOT_FOUND`               | error    |
| `XREF_DUPLICATE_TARGET`        | error    |
| `FOOTNOTE_MISSING_DEFINITION`  | error    |
| `FOOTNOTE_DUPLICATE_DEFINITION` | error   |
| `FOOTNOTE_UNUSED`              | warning  |
| `BIBLIO_REFERENCE_NOT_FOUND`   | error    |
| `BIBLIO_INVALID_KEY`           | error    |
| `BIBLIO_DUPLICATE_KEY`         | error    |
| `BIBLIO_EMPTY`                 | warning  |
| `GLOSSARY_DUPLICATE_TERM`      | warning  |
| `INDEX_EMPTY`                  | warning  |
| `TOC_EMPTY`                    | warning  |
| `TOC_INVALID_LEVEL`            | error    |

In a fragment, `XREF_NOT_FOUND` and `BIBLIO_REFERENCE_NOT_FOUND` have severity `info`, and the codes `SECTION_MISSING_H1`, `SECTION_MULTIPLE_H1`, `INDEX_EMPTY`, `TOC_EMPTY`, `BIBLIO_EMPTY` and `GLOSSARY_DUPLICATE_TERM` are not reported (see [synthesis.md](./synthesis.md#fragments)).

## Content model

| Code                         | Severity |
| ---------------------------- | -------- |
| `LIST_MAX_DEPTH_EXCEEDED`    | error    |
| `LIST_INVALID_INDENTATION`   | error    |
| `LIST_INVALID_CHILD`         | error    |
| `DEFINITION_INVALID_CHILD`   | error    |
| `ADMONITION_INVALID_PARENT`  | error    |
| `ADMONITION_INVALID_CHILD`   | error    |
| `ADMONITION_RESERVED_KIND`   | error    |
| `ENVIRONMENT_INVALID_PARENT` | error    |
| `ENVIRONMENT_INVALID_CHILD`  | error    |
| `ENVIRONMENT_RESERVED_KIND`  | error    |
| `BLOCKQUOTE_INVALID_CHILD`   | error    |
| `FOOTNOTE_INVALID_CHILD`     | error    |
| `TABLE_STRUCTURE_INVALID`    | error    |
| `TABLE_INVALID_CELL_CONTENT` | error    |
| `INLINE_IMAGE_NOT_ALLOWED`   | error    |
| `IMAGE_TITLE_NOT_ALLOWED`    | error    |

## Reserved

`API_DEPRECATED`, `FEATURE_DEPRECATED`, `FEATURE_REMOVED`, `SYNTAX_DEPRECATED` and `BEHAVIOR_CHANGED` are reserved for the deprecation policy after 1.0 and are not emitted before then.

## Recovery

The parser continues whenever recovery is possible and reports every recoverable problem.

```markdown
# Introduction

#### Invalid

## Installation
```

Result: `SECTION_LEVEL_SKIP`; the rest of the document is still parsed, validated and rendered.

## Message and ordering rules

- `message` is English, human-readable and not part of the stable API. Only `code`, `severity` and `location` are stable.
- Diagnostics are ordered as described in [api.md](./api.md#behavior).
- Messages shall not contain file-system paths other than the supplied source name.
