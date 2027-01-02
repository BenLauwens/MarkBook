function replaceOnce(source, original, replacement, label) {
    if (source.split(original).length !== 2) {
        throw new Error(`Paged.js ${label} changed; review the compatibility patch.`);
    }
    return source.replace(original, replacement);
}

export function jscellsRemeasureListingOverflow(layout, rendered, bounds) {
    // Paged.js has already tagged the old ranges, which makes a fresh overflow search skip them.
    const tags = ["overflowTagged", "overflowPartial", "rangeStartOverflow", "rangeEndOverflow"];
    const selector =
        "[data-overflow-tagged], [data-overflow-partial], [data-range-start-overflow], [data-range-end-overflow]";
    const saved = [rendered, ...rendered.querySelectorAll(selector)].map((element) => {
        const values = tags.map((tag) => element.dataset[tag]);
        tags.forEach((tag) => delete element.dataset[tag]);
        return [element, values];
    });
    try {
        return layout.findOverflow(rendered, bounds) ?? null;
    } finally {
        for (const [element, values] of saved)
            tags.forEach((tag, index) => {
                if (values[index] !== undefined) element.dataset[tag] = values[index];
            });
    }
}

export function jscellsTextNodePosition(node, parent, hyphen, nodeOffset = 0, priorOverflow = []) {
    let prefix = "";
    let previous = node.previousSibling;
    while (previous && (previous.nodeType === 3 || previous.nodeType === 8)) {
        if (previous.nodeType === 3) prefix = previous.textContent + prefix;
        previous = previous.previousSibling;
    }
    let renderedText = prefix + node.textContent;
    let next = node.nextSibling;
    for (; next && (next.nodeType === 3 || next.nodeType === 8); next = next.nextSibling) {
        if (next.nodeType === 3) renderedText += next.textContent;
    }
    if (hyphen && renderedText.endsWith(hyphen)) renderedText = renderedText.slice(0, -hyphen.length);
    if (!renderedText || prefix.length > renderedText.length) throw new Error("Cannot map split text to its source.");

    const children = Array.from(parent.childNodes);
    let start = 0;
    if (previous) {
        const ref = previous.getAttribute("data-ref");
        const anchor =
            ref && children.findIndex((child) => child.nodeType === 1 && child.getAttribute("data-ref") === ref);
        if (!ref || anchor === -1) throw new Error("Cannot find the source anchor for split text.");
        start = anchor + 1;
    }
    const extractedRefs = new Set();
    for (const overflow of priorOverflow ?? []) {
        const content = overflow?.content;
        const ref = content?.nodeType === 1 ? content.getAttribute("data-ref") : null;
        if (ref) extractedRefs.add(ref);
        for (const element of content?.querySelectorAll?.("[data-ref]") ?? []) {
            const elementRef = element.getAttribute("data-ref");
            if (elementRef) extractedRefs.add(elementRef);
        }
    }
    const nextRef = next?.nodeType === 1 ? next.getAttribute("data-ref") : null;
    const runs = [];
    let run = [];
    for (let i = start; i < children.length; i++) {
        const child = children[i];
        if (child.nodeType === 3) run.push({ index: i, text: child.textContent });
        else if (
            child.nodeType === 1 &&
            (!extractedRefs.has(child.getAttribute("data-ref")) || child.getAttribute("data-ref") === nextRef)
        ) {
            if (run.length) runs.push(run);
            run = [];
            if (previous || (nextRef && child.getAttribute("data-ref") === nextRef)) break;
        }
    }
    if (run.length) runs.push(run);

    let position;
    for (const textRun of runs) {
        const text = textRun.map((part) => part.text).join("");
        const match = text.indexOf(renderedText);
        if (match === -1) continue;
        if (position || text.indexOf(renderedText, match + 1) !== -1)
            throw new Error("Cannot uniquely map split text to its source.");
        let offset = match + Math.min(prefix.length + nodeOffset, renderedText.length);
        for (let i = 0; i < textRun.length; i++) {
            const part = textRun[i];
            if (offset < part.text.length || (offset === part.text.length && i === textRun.length - 1)) {
                position = { index: part.index, offset };
                break;
            }
            offset -= part.text.length;
        }
    }
    if (!position) throw new Error("Cannot map split text to its source.");
    return position;
}

export function jscellsPaginationError(error, node, includePaginationText = true) {
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    const notebook = element?.closest?.("section[data-jscells-notebook]")?.getAttribute("data-jscells-notebook");
    const text = includePaginationText ? element?.textContent?.trim().replace(/\s+/g, " ").slice(0, 100) : "";
    const location =
        (element?.localName || "content") + (element?.id ? "#" + element.id : "") + (text ? ` ("${text}")` : "");
    const message = error instanceof Error ? error.message : String(error);
    return new Error((notebook ? `Notebook ${notebook}: ` : "") + `Pagination failed near ${location}: ${message}`, {
        cause: error,
    });
}

export function jscellsPageTarget(pagesArea, source, value, escapeSelector) {
    if (typeof value !== "string" || !value.startsWith("#") || value.length === 1)
        return pagesArea.querySelector(escapeSelector(value));
    const selector = `#${globalThis.CSS.escape(value.slice(1))}`;
    const existing = pagesArea.querySelector(selector);
    if (existing) return existing;
    const ref = source.querySelector(selector)?.getAttribute("data-ref");
    return ref ? pagesArea.querySelector(`[data-ref="${globalThis.CSS.escape(ref)}"]`) : null;
}

export function patchPagedJS(source, { includePaginationText = false } = {}) {
    // SVG width is a getter-only SVGAnimatedLength, unlike HTML table-cell width.
    source = replaceOnce(
        source,
        "childNode.width = style.width;",
        'childNode.setAttribute("width", style.width);',
        "overflow width assignment",
    );
    source = replaceOnce(
        source,
        "\tfunction indexOfTextNode(node, parent, hyphen) {",
        `\t${jscellsTextNodePosition.toString()}\n\t${jscellsPaginationError.toString()}\n\tfunction indexOfTextNode(node, parent, hyphen) {`,
        "split text position helpers",
    );
    source = replaceOnce(
        source,
        "createOverflow(overflow, rendered, source) {",
        "createOverflow(overflow, rendered, source, priorBreakToken) {",
        "overflow prior fragments",
    );
    source = replaceOnce(
        source,
        "index = indexOfTextNode(temp, parent, hyphen);\n\t\t\t\t\t// No seperation",
        `const textPosition = isText(temp) && temp.previousSibling &&
\t\t\t\t\t\t(temp.previousSibling.nodeType !== 1 || !temp.previousSibling.hasAttribute("data-ref"))
\t\t\t\t\t\t? jscellsTextNodePosition(temp, parent, hyphen, 0, priorBreakToken?.overflow) : null;
\t\t\t\t\tindex = textPosition ? textPosition.index : indexOfTextNode(temp, parent, hyphen);
\t\t\t\t\t// No seperation`,
        "element overflow split text mapping",
    );
    source = replaceOnce(
        source,
        "if (index === 0) {\n\t\t\t\t\t\tnode = parent;\n\t\t\t\t\t\toffset = 0;\n\t\t\t\t\t} else {\n\t\t\t\t\t\tnode = child(parent, index);\n\t\t\t\t\t\toffset = 0;",
        "if (index === 0 && (!textPosition || textPosition.offset === 0)) {\n\t\t\t\t\t\tnode = parent;\n\t\t\t\t\t\toffset = 0;\n\t\t\t\t\t} else {\n\t\t\t\t\t\tnode = child(parent, index);\n\t\t\t\t\t\toffset = textPosition ? textPosition.offset : 0;",
        "element overflow split text offset",
    );
    source = replaceOnce(
        source,
        "index = indexOfTextNode(container, parent, hyphen);",
        `const textPosition = container.previousSibling &&
\t\t\t\t\t(container.previousSibling.nodeType !== 1 || !container.previousSibling.hasAttribute("data-ref"))
\t\t\t\t\t\t? jscellsTextNodePosition(container, parent, hyphen, offset, priorBreakToken?.overflow) : null;
\t\t\t\t\tindex = textPosition ? textPosition.index : indexOfTextNode(container, parent, hyphen);`,
        "text overflow split text mapping",
    );
    source = replaceOnce(
        source,
        "offset += node.textContent.indexOf(container.textContent);",
        "offset = textPosition ? textPosition.offset : offset + node.textContent.indexOf(container.textContent);",
        "text overflow split text offset",
    );
    source = replaceOnce(
        source,
        "node.previousSibling.dataset.ref",
        'node.previousSibling.getAttribute("data-ref")',
        "previous element text anchor",
    );
    source = replaceOnce(
        source,
        "\tclass TargetCounters extends Handler {",
        `\t${jscellsPageTarget.toString()}\n\tclass TargetCounters extends Handler {`,
        "page target helper",
    );
    source = replaceOnce(
        source,
        "let element = chunker.pagesArea.querySelector(querySelectorEscape(val));",
        "let element = jscellsPageTarget(chunker.pagesArea, chunker.source, val, querySelectorEscape);",
        "split page target lookup",
    );
    // A layout hook can clear overflow after resizing content.
    source = replaceOnce(
        source,
        "let overflow = this.createOverflow(overflowRange, rendered, source);",
        `if (overflowRange === null) return;
\t\t\t\tlet overflow;
\t\t\t\ttry {
\t\t\t\t\toverflow = this.createOverflow(overflowRange, rendered, source, breakToken);
\t\t\t\t} catch (error) {
\t\t\t\t\tthrow jscellsPaginationError(error, overflowRange.startContainer, ${includePaginationText});
\t\t\t\t}`,
        "overflow hook result",
    );
    source = replaceOnce(
        source,
        "// For each overflow that is removed, see if we have an empty td that can be removed.",
        "if (!breakToken) return;\n\n\t\t\t// For each overflow that is removed, see if we have an empty td that can be removed.",
        "cleared overflow handling",
    );
    // The fragment is moved on the next page, so progress needs an immutable snapshot.
    source = replaceOnce(
        source,
        "this.topLevel = topLevel;",
        "this.topLevel = topLevel;\n\t\t\tthis.contentText = range.toString();",
        "overflow content snapshot",
    );
    source = replaceOnce(
        source,
        "\t\t\treturn true;\n\t\t}\n\t}\n\n\tconst MAX_CHARS_PER_BREAK",
        "\t\t\treturn this.contentText === otherOffset.contentText;\n\t\t}\n\t}\n\n\tconst MAX_CHARS_PER_BREAK",
        "overflow progress comparison",
    );
    source = replaceOnce(
        source,
        'parentElement.dataset.overflowTagged &&\n\t\t\t\tparentElement.textContent.trim() == ""',
        `parentElement !== rootElement &&
\t\t\t\tparentElement.dataset.overflowTagged &&
\t\t\t\tparentElement.textContent.trim() == "" &&
\t\t\t\tparentElement.namespaceURI !== "http://www.w3.org/2000/svg" &&
\t\t\t\t!parentElement.querySelector("svg")`,
        "page root and SVG cleanup",
    );
    // Traversal can return text or non-HTML elements, which do not necessarily have a dataset.
    source = replaceOnce(
        source,
        "newRangeStart.parentElement.dataset.previousBreakAfter",
        'newRangeStart.parentElement.getAttribute("data-previous-break-after")',
        "text previous break",
    );
    source = replaceOnce(
        source,
        "newRangeStart.parentElement.dataset.breakBefore",
        'newRangeStart.parentElement.getAttribute("data-break-before")',
        "text break before",
    );
    source = replaceOnce(
        source,
        "newRangeStart.dataset.previousBreakAfter",
        'newRangeStart.getAttribute("data-previous-break-after")',
        "element previous break",
    );
    source = replaceOnce(
        source,
        "newRangeStart.dataset.breakBefore",
        'newRangeStart.getAttribute("data-break-before")',
        "element break before",
    );
    source = replaceOnce(
        source,
        "if (!newPreviousElement || newPreviousElement.dataset.splitFrom) {",
        'if (!newPreviousElement || (newPreviousElement.nodeType === 1 && newPreviousElement.getAttribute("data-split-from"))) {',
        "previous node split boundary",
    );
    source = replaceOnce(
        source,
        "\t\t\tlet offset = 0;\n\t\t\tlet start = bounds.left;",
        "\t\t\ttry {\n\t\t\tlet offset = 0;\n\t\t\tlet start = bounds.left;",
        "overflow range error context start",
    );
    source = replaceOnce(
        source,
        "\t\t\treturn range;\n\t\t}\n\n\t\trowspanNeedsBreakAt(",
        `\t\t\treturn range;
\t\t\t} catch (error) {
\t\t\t\tthrow jscellsPaginationError(error, rangeStart, ${includePaginationText});
\t\t\t}
\t\t}

\t\trowspanNeedsBreakAt(`,
        "overflow range error context end",
    );
    // Wide figures and asides extend into the outer margin, which is not an extra page column.
    source = replaceOnce(
        source,
        "\t\tfirstOverflowingChild(node, bounds) {",
        `\t\tjscellsWideBounds(node, bounds) {
\t\t\tconst element = node.nodeType === 1 ? node : node.parentElement;
\t\t\tconst wide = element?.closest(":is(figure, aside).wide:not(.inline)");
\t\t\tif (!wide) return bounds;
\t\t\tconst style = window.getComputedStyle(wide);
\t\t\tconst left = parseFloat(style.marginLeft);
\t\t\tconst right = parseFloat(style.marginRight);
\t\t\tif (!Number.isFinite(left) || !Number.isFinite(right)) throw new Error("Cannot determine wide content margins.");
\t\t\treturn { left: bounds.left - Math.max(0, -left), right: bounds.right + Math.max(0, -right) };
\t\t}
\t\tjscellsIsSvgRoot(node) {
\t\t\treturn node.nodeType === 1 && node.namespaceURI === "http://www.w3.org/2000/svg" && node.localName === "svg";
\t\t}
\t\tfirstOverflowingChild(node, bounds) {`,
        "wide content bounds helper",
    );
    source = replaceOnce(
        source,
        "\t\tfirstOverflowingChild(node, bounds) {\n",
        "\t\tfirstOverflowingChild(node, bounds) {\n\t\t\tif (this.jscellsIsSvgRoot(node)) return;\n",
        "atomic SVG overflow",
    );
    source = replaceOnce(
        source,
        "if (node.childNodes.length) {\n\t\t\t\t\t\t\t\tlet lastChild = node.lastChild;",
        `if (this.jscellsIsSvgRoot(node)) {
\t\t\t\t\t\t\t\tintrinsicRight = childBounds.right;
\t\t\t\t\t\t\t\tintrinsicBottom = childBounds.bottom;
\t\t\t\t\t\t\t} else if (node.childNodes.length) {
\t\t\t\t\t\t\t\tlet lastChild = node.lastChild;`,
        "SVG intrinsic overflow bounds",
    );
    source = replaceOnce(
        source,
        "\t\t\tlet bLeft = Math.ceil(bounds.left);\n\t\t\tlet bRight = Math.floor(bounds.right);\n",
        "",
        "wide content original child bounds",
    );
    source = replaceOnce(
        source,
        "let pos = getBoundingClientRect(child);\n\t\t\t\tlet bottomMargin = 0;",
        `let pos = getBoundingClientRect(child);
\t\t\t\tif (!isElement(child) && !pos.width && !pos.height) continue;
\t\t\t\tlet bottomMargin = 0;`,
        "zero-size text overflow",
    );
    source = replaceOnce(
        source,
        "if (left < bLeft || right > bRight || top < bTop || bottom > bBottom) {",
        `const wideBounds = this.jscellsWideBounds(child, bounds);
\t\t\t\tif (left < Math.ceil(wideBounds.left) || right > Math.floor(wideBounds.right) || top < bTop || bottom > bBottom) {`,
        "wide content child bounds",
    );
    source = replaceOnce(
        source,
        "intrinsicRight <= bounds.right",
        "intrinsicRight <= this.jscellsWideBounds(node, bounds).right",
        "wide content intrinsic bounds",
    );
    source = replaceOnce(
        source,
        "let start = bounds.left;\n\t\t\tlet end = bounds.right;\n\t\t\tlet vStart = bounds.top;",
        "let start = this.jscellsWideBounds(rangeStart, bounds).left;\n\t\t\tlet end = this.jscellsWideBounds(rangeStart, bounds).right;\n\t\t\tlet vStart = bounds.top;",
        "wide content text break",
    );
    source = replaceOnce(
        source,
        "let hasOverflow = checkBounds.bottom > vEnd || checkBounds.right > end;",
        "let hasOverflow = checkBounds.bottom > vEnd || checkBounds.right > this.jscellsWideBounds(check, bounds).right;",
        "wide content overflow bounds",
    );
    source = replaceOnce(
        source,
        "\t\t\tlet end = bounds.right;\n\t\t\tlet vEnd = bounds.bottom;",
        "\t\t\tlet vEnd = bounds.bottom;",
        "wide content original overflow bound",
    );
    source = replaceOnce(
        source,
        "siblingBounds.left > end || siblingBounds.top > vEnd",
        "siblingBounds.left > this.jscellsWideBounds(sibling, bounds).right || siblingBounds.top > vEnd",
        "wide content sibling bounds",
    );
    return replaceOnce(
        source,
        "// Stop removal if we are in a loop\n\t\t\t\tif (breakToken.equals(prevBreakToken)) {\n\t\t\t\t\treturn;\n\t\t\t\t}",
        `// Do not return a token whose overflow fragment was never extracted.
\t\t\t\tif (breakToken.equals(prevBreakToken)) {
\t\t\t\t\tconst element = overflow?.node?.nodeType === 1 ? overflow.node : overflow?.node?.parentElement;
\t\t\t\t\tconst notebook = element?.closest("section[data-jscells-notebook]")?.getAttribute("data-jscells-notebook");
\t\t\t\t\tthrow new Error((notebook ? "Notebook " + notebook + ": " : "") + "Pagination made no progress at " + (element?.localName || "content") + ". An unsplittable item may exceed the available page height.");
\t\t\t\t}`,
        "non-advancing overflow handling",
    );
}
