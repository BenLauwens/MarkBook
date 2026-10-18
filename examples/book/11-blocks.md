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

HTMLBook
:   A vocabulary for publishing.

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

MarkBook declares no admonition types; the kind is any lowercase word.

!!! note "Important"

    A note with a title and a list:

    * one
    * two

!!! warning

    A warning without a title.

!!! sidebar "Aside"

    A sidebar becomes an `aside` element.

{#figures}
## Figures

A figure is an image alone in its paragraph. The link text is the alt text and the title is the caption.

{#fig-pipeline title="From sources to HTMLBook"}
![Processing pipeline](images/architecture.svg)

An image without a title has no caption:

![Another pipeline](images/architecture.svg)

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
