{part="Part I" #blocks}
# Block Elements

{#lists}
## Lists

An unordered list with three markers and nesting up to the maximum depth:

* First item
* Second item
    + Nested item
    + Another nested item
        - Deepest item
* Third item with *inline* markup

An ordered list that starts at 3, and one that uses the `)` marker:

3. Third
4. Fourth
5. Fifth

1) One
2) Two

A loose list whose items hold several blocks:

* An item with a paragraph.

    A second paragraph in the same item.

    ```ts
    const inItem = true;
    ```

* An item with a quote.

    > Quoted inside a list item.

{#definitions}
## Definition Lists

Definitions are glossary terms. Because this book has a glossary section, the two definitions below are listed there instead of here.

Markdown
:   A lightweight markup language.

JS
JavaScript
:   A programming language.

{#quotes}
## Quotes and Epigraphs

> A plain block quote with one paragraph.
>
> And a second paragraph.

{attribution="Anonymous"}
> An epigraph carries an attribution.

{#admonitions}
## Admonitions

An admonition is side material and becomes an `aside` element. In print it is set in the outer margin; the class `inline` keeps it in the text column. MarkBook declares no admonition types; the kind is any lowercase word. This book styles the kinds `note`, `info`, `tip`, `question`, `warning`, `danger` and `example`.

!!! note "Important"

    A note with a title and a list:

    * one
    * two

!!! warning

    A warning without a title.

!!! info "Information"

    Admonitions in the margin are stacked in document order and never overlap.

{.inline}
!!! tip "Tip"

    This admonition has the class `inline` and stays in the text column in print.

{.wide}
!!! example "Wide listing"

    A wide admonition spans the text column and the outer margin, but its code
    uses the same smaller type size as code in a margin admonition.

    ```python
    print("A listing inside a wide admonition")
    ```

!!! question "Question"

    An open question.

!!! danger "Danger"

    Something that can go wrong.

!!! example "Example"

    An illustration.

{#environments}
## Environments

An environment is a named block that needs no indentation. It opens with a kind and an optional title and ends at a line of three colons.

::: abstract
An abstract is set with wide padding at both sides and no numbering.
:::

::: definition "Environment"
A named block that needs no indentation. Definitions and axioms are numbered separately.
:::

::: axiom "Parallels"
Through a point outside a line passes exactly one parallel.
:::

::: theorem "Pythagoras"
In a right triangle, the squares of the two legs sum to the square of the hypotenuse.

It becomes a `div` whose `data-type` is the environment kind, with the title as `h5`.
:::

::: proof
Theorems, lemmas, corollaries and propositions share one number sequence and one colour; a proof is not numbered.
:::

::: lemma
A lemma is numbered after the theorem above.
:::

::: corollary "Consequence"
A corollary follows from a theorem.
:::

::: proposition
A proposition completes the shared sequence.
:::

::: example
An environment without a title has no heading.
:::

::: remark "Remark"
The kind `remark` has no colours of its own, so it falls back to slate. An environment always stays in the text.
:::

{#figures}
## Figures

A figure is an image alone in its paragraph. The link text is the alt text and the title is the caption.

{#fig-pipeline .wide title="From sources to HTMLBook"}
![Processing pipeline](images/architecture.svg)

An image without a title has no caption:

![Another pipeline](images/architecture.svg)

Mermaid source becomes a captioned figure. Like an image, it can use `.inline`
or `.wide`; without either class it appears in the outer margin.

{#fig-flow .inline title="A small flowchart"}
```mermaid
flowchart LR
    A[Source] --> B[MarkBook]
    B --> C[HTMLBook]
```

{#tables}
## Tables

{#tbl-constructs title="Constructs by kind"}
| Construct | Kind    | Count |
|:----------|:-------:|------:|
| Heading   | block   |     6 |
| Emphasis  | inline  |     2 |
| A \| pipe | inline  |    10 |

{#listings}
## Program Listings

```ts
function greet(name: string): string {
    return `Hello, ${name}! <b>&amp;</b>`;
}
```

```
A listing without a language, with  *no*  markup  and "straight" quotes...
```

The example highlights JavaScript, TypeScript, JSON, Markdown, HTML, CSS, shell,
C, Julia, MATLAB and Python listings, including the aliases recognized by
highlight.js. Unknown languages remain plain text.

```c
int square(int x) { return x * x; }
```

```julia
square(x) = x^2
```

```matlab
square = @(x) x.^2;
```

```python
def square(x):
    return x * x
```

A listing that must show triple backticks is fenced with four:

````markdown
A fenced listing inside a listing:

```ts
const nested = true;
```
````

{#equations}
## Equations

{#eq-einstein}
```math
E = mc^2
```

{#eq-gauss}
```math
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
```

An equation without an explicit ID gets no ID:

```math
a^2 + b^2 = c^2
```

{#raw}
## Raw HTML

<div class="callout">
<p>This block is <em>raw HTML</em> and is never rewritten -- not even "typography".</p>
</div>

{#attributes}
## Attributes

{#featured .highlight lang="en"}
This paragraph carries an ID, a class and a custom attribute.

{.one .two}
Several classes are allowed.

{#nested}
## Nested Sections

{#nested-1}
### Level Three

{#nested-2}
#### Level Four

{#nested-3}
##### Level Five

{#nested-4}
###### Level Six

The deepest section.
