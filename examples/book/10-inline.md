{part="Part I" #inline}
# Inline Elements

{attribution="Donald E. Knuth"}
> Beware of bugs in the above code; I have only proved it correct, not tried it.

{#emphasis}
## Emphasis and Code

Text can be *emphasized*, _emphasized again_, **strong**, or __strong again__. Code is written with backticks: `npm install`. A code span may contain a backtick when it is escaped: `a\`b`. Inline HTML such as <kbd>Ctrl</kbd> is preserved exactly, and so is `<b>markup</b>` inside code.

An image inside running text, ![a dot](images/dot.svg), stays an inline image.

{#math-inline}
## Mathematics

Inline mathematics uses double backticks: the famous identity is ``E = mc^2``, and ``\sum_{i=1}^{n} i = \frac{n(n+1)}{2}`` is another one. The braces and backslashes inside are not touched. A full equation is shown in [#eq-einstein].

{#links}
## Links and References

An external link looks like [the MarkBook site](https://example.org/markbook). A plain URL such as https://example.org stays text.

Cross references use `#id` and are filled in by CSS: see [#installation], [#tbl-constructs], [#fig-pipeline] and [#eq-einstein].

Citations point to the bibliography: [@knuth84] describes TeX and [@lamport94] describes LaTeX.

Footnotes have a reference and a definition.[^fn-history] A second note follows.[^fn-typography]

[^fn-history]:

    TeX was first released in 1978.

[^fn-typography]:

    The typography rules are listed in the next section.

{#typography}
## Typography and Escapes

Typography is applied to plain text only: an ellipsis... an en dash for ranges 10--20, an em dash---like this---and "curly" quotes with it's apostrophes.

Escapes suppress it: \... stays three dots, 1\--2 stays two hyphens, and \"straight\" quotes stay straight. Other escapes: \*not emphasis\*, \_not emphasis\_, \[not a link\], \{not a term\}, a literal pipe \| and a backslash \\.

\# This line does not start a heading.

Code and math are never changed: `"a" -- b...` and ``a -- b...``.

{#terms}
## Index Terms

Index terms are marked inline: {HTMLBook} is the target vocabulary, {Paged.js} paginates the output and {Temml} renders the {mathematics}. The {HTMLBook} term occurs twice on purpose.
