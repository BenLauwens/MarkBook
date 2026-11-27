# A Small Article About Reproducible Computation

::: abstract
This article demonstrates MarkBook's semantic blocks, references, math, tables, code listings, and an inline
bibliography.
:::

Reproducible computation depends on clear notation and stable references. This short example cites [@knuth84] and
uses inline mathematics such as ``f(x) = x^2``. MarkBook preserves {Reproducibility} and {HTMLBook} as index terms.

## A Small Model

Let the observations be ``x_1, x_2, \ldots, x_n``. Their mean is

{#eq-mean}
```math
\bar{x} = \frac{1}{n}\sum_{i=1}^{n} x_i
```

The result in [#eq-mean] is meaningful only when the observations and the method are recorded together.

::: theorem "A reproducible result"
If the input observations and the calculation are fixed, the reported mean is fixed.
:::

!!! note "Practical note"

    Record units and assumptions alongside the data.

{#tbl-observations title="Example observations"}
| Observation | Value |
|:------------|------:|
| ``x_1``     |     2 |
| ``x_2``     |     4 |
| ``x_3``     |     6 |

The simple listing below makes the calculation explicit:

```js
const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
```

The notation and conventions used here follow the wider publishing tradition.[^convention]

[^convention]:

    MarkBook keeps the source structure and emits semantic HTMLBook for later styling and pagination.

{data-type="bibliography"}
## References

@knuth84
:   Knuth, Donald E. *The TeXbook*. Addison-Wesley, 1984.

{data-type="glossary"}
## Glossary

Reproducibility
:   The ability to obtain consistent results from recorded inputs and methods.

{data-type="index"}
## Index
