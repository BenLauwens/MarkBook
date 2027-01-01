import DOMPurify from "../node_modules/dompurify/dist/purify.es.mjs";
import { mermaidStyleProperties } from "./example-mermaid-common.mjs";

const attributes = new Set([
    "id",
    "xmlns",
    "viewBox",
    "width",
    "height",
    "x",
    "y",
    "x1",
    "x2",
    "y1",
    "y2",
    "dx",
    "dy",
    "d",
    "points",
    "r",
    "rx",
    "ry",
    "cx",
    "cy",
    "transform",
    "preserveAspectRatio",
    "marker-start",
    "marker-mid",
    "marker-end",
    "markerWidth",
    "markerHeight",
    "markerUnits",
    "refX",
    "refY",
    "orient",
    "href",
    "xlink:href",
    "text-anchor",
    "dominant-baseline",
    "role",
    "aria-label",
    "aria-labelledby",
    "aria-describedby",
    "aria-roledescription",
    "data-mermaid-index",
]);

export function safeAttribute(name, value, ids) {
    if (!attributes.has(name)) return null;
    if (name === "aria-labelledby" || name === "aria-describedby") {
        const targets = value
            .split(/\s+/)
            .map((id) => ids.get(id))
            .filter(Boolean);
        return targets.length ? targets.join(" ") : null;
    }
    if (name === "href" || name === "xlink:href") {
        const target = value.startsWith("#") ? ids.get(value.slice(1)) : undefined;
        return target ? `#${target}` : null;
    }
    if (name.startsWith("marker-")) {
        const match = /^url\(#([^)]+)\)$/.exec(value);
        const target = match ? ids.get(match[1]) : undefined;
        return target ? `url(#${target})` : null;
    }
    return /[\\]/.test(value) || /url\s*\(/i.test(value) ? null : value;
}

export function mermaidFontSize(inline, wide, small) {
    const points = wide ? 8.68 : !small && inline ? 10 : 8;
    return `${(points * 96) / 72}px`;
}

export function fitMermaidPrintSize(width, height, maxWidth, maxHeight) {
    if ([width, height, maxWidth, maxHeight].some((value) => !Number.isFinite(value) || value <= 0))
        throw new Error("Mermaid print dimensions must be finite and positive.");
    const scale = Math.min(1, maxWidth / width, maxHeight / height);
    return { width: width * scale, height: height * scale };
}

function sanitizedSvg(svg, styles, prefix) {
    if (svg.length > 2000000 || !Array.isArray(styles) || styles.length > 20000)
        throw new Error("Mermaid diagram exceeds the size limit.");
    const clean = DOMPurify.sanitize(svg, {
        ALLOWED_TAGS: [
            "svg",
            "g",
            "defs",
            "marker",
            "path",
            "rect",
            "circle",
            "ellipse",
            "line",
            "polygon",
            "polyline",
            "text",
            "tspan",
            "title",
            "desc",
            "symbol",
            "use",
        ],
        FORBID_ATTR: ["style"],
    });
    const root = new DOMParser().parseFromString(clean, "image/svg+xml").documentElement;
    if (!(root instanceof SVGElement) || root.localName !== "svg") throw new Error("Mermaid returned an invalid SVG.");
    const nodes = [root, ...root.querySelectorAll("*")];
    if (nodes.some((node) => node.namespaceURI !== "http://www.w3.org/2000/svg"))
        throw new Error("Mermaid returned an invalid SVG namespace.");
    const ids = new Map();
    for (const node of nodes) {
        const id = node.getAttribute("id");
        if (id) {
            if (ids.has(id)) throw new Error("Mermaid returned duplicate SVG identifiers.");
            const replacement = `${prefix}-${ids.size}`;
            ids.set(id, replacement);
            node.setAttribute("id", replacement);
        }
    }
    for (const node of nodes) {
        for (const attribute of [...node.attributes]) {
            const value = safeAttribute(attribute.name, attribute.value, ids);
            if (value === null) node.removeAttributeNode(attribute);
            else if (value !== attribute.value) node.setAttribute(attribute.name, value);
        }
        const index = node.getAttribute("data-mermaid-index");
        node.removeAttribute("data-mermaid-index");
        const values = index === null ? undefined : styles[Number(index)];
        if (!Array.isArray(values)) continue;
        mermaidStyleProperties.forEach((property, i) => {
            const value = values[i];
            if (
                typeof value === "string" &&
                value.length <= 120 &&
                /^[\w\s.,%#()-]+$/.test(value) &&
                !/url/i.test(value)
            )
                node.style.setProperty(property, value);
        });
    }
    root.style.fontFamily = "JuliaMono, monospace";
    root.setAttribute("data-example-mermaid", "");
    if (!root.hasAttribute("aria-label") && !root.hasAttribute("aria-labelledby"))
        root.setAttribute("aria-label", "Mermaid diagram");
    return root;
}

async function renderDiagram(source, fontSize, id) {
    if (source.length > 100000) throw new Error("Mermaid source exceeds 100,000 characters.");
    const runtime = document.getElementById("markbook-mermaid-runtime")?.textContent?.trim();
    const font = document.getElementById("markbook-mermaid-font")?.textContent?.trim();
    if (!runtime || !font) throw new Error("Mermaid assets are unavailable; build the standalone example.");
    const code = new TextDecoder().decode(Uint8Array.from(atob(runtime), (character) => character.charCodeAt(0)));
    const iframe = document.createElement("iframe");
    iframe.sandbox.add("allow-scripts");
    iframe.style.cssText = "position:fixed;left:0;top:0;width:1200px;height:800px;opacity:0;pointer-events:none";
    iframe.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src 'none'; connect-src 'none'; form-action 'none'"><style>@font-face { font-family: JuliaMono; src: url(data:font/woff2;base64,${font}) }</style><script>${code.replace(/<\/script/gi, "<\\/script")}</script>`;
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => finish(new Error("Mermaid rendering timed out.")), 30000);
        const finish = (error, value) => {
            clearTimeout(timer);
            window.removeEventListener("message", receive);
            iframe.remove();
            if (error) reject(error);
            else resolve(value);
        };
        const receive = (event) => {
            if (event.source !== iframe.contentWindow || !event.data || event.data.id !== id) return;
            if (typeof event.data.error === "string") finish(new Error(event.data.error.slice(0, 500)));
            else if (typeof event.data.svg === "string") {
                try {
                    finish(null, sanitizedSvg(event.data.svg, event.data.styles, id));
                } catch (error) {
                    finish(error);
                }
            } else finish(new Error("Invalid Mermaid renderer response."));
        };
        window.addEventListener("message", receive);
        iframe.addEventListener("load", () => iframe.contentWindow.postMessage({ id, source, fontSize }, "*"), {
            once: true,
        });
        document.body.append(iframe);
    });
}

export async function fitExampleMermaid(root) {
    const measurement = document.createElement("div");
    measurement.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;left:0;top:0";
    document.body.append(measurement);
    try {
        for (const svg of root.querySelectorAll("figure > svg[data-example-mermaid]")) {
            const figure = svg.parentElement;
            const container = figure.closest('aside, div[data-type="footnote"]') ?? figure;
            const inline = container.classList.contains("inline");
            const wide = !inline && container.classList.contains("wide");
            const margin = container.matches('div[data-type="footnote"]') || (!inline && !wide);
            measurement.className = margin ? "pagedjs_margin-content" : "";
            measurement.style.width = `${((margin ? 6.5 : wide ? 19 : 12) * 96) / 2.54}px`;
            measurement.style.fontSize = margin || container !== figure ? "8pt" : "10pt";
            const measured = document.importNode(container, true);
            measured.style.display = "block";
            measured.style.position = "static";
            measured.style.marginLeft = measured.style.marginRight = "0";
            measurement.replaceChildren(measured);
            const index = [...container.querySelectorAll("svg[data-example-mermaid]")].indexOf(svg);
            const measuredSvg = measured.querySelectorAll("svg[data-example-mermaid]")[index];
            const measuredFigure = measuredSvg.parentElement;
            measuredFigure.style.display = "block";
            measuredFigure.style.marginLeft = measuredFigure.style.marginRight = "0";
            const style = getComputedStyle(measuredFigure);
            const width =
                measuredFigure.getBoundingClientRect().width -
                parseFloat(style.paddingLeft) -
                parseFloat(style.paddingRight) -
                parseFloat(style.borderLeftWidth) -
                parseFloat(style.borderRightWidth);
            const box = svg.viewBox.baseVal;
            if (!(width > 0 && box.width > 0 && box.height > 0))
                throw new Error("Cannot determine Mermaid dimensions.");
            const natural = fitMermaidPrintSize(box.width, box.height, width, box.height);
            measuredSvg.style.width = `${natural.width}px`;
            measuredSvg.style.height = `${natural.height}px`;
            await document.fonts.ready;
            const itemStyle = getComputedStyle(measured);
            const spacing =
                measured.getBoundingClientRect().height -
                measuredSvg.getBoundingClientRect().height +
                parseFloat(itemStyle.marginTop) +
                parseFloat(itemStyle.marginBottom);
            const height = (24.7 * 96) / 2.54 - spacing - 1;
            if (!(height > 0)) throw new Error("Mermaid caption and surrounding content are taller than a page.");
            const fitted = fitMermaidPrintSize(box.width, box.height, width, height);
            svg.style.width = `${fitted.width}px`;
            svg.style.height = `${fitted.height}px`;
            if (!margin && fitted.height < natural.height && !container.hasAttribute("data-break-before"))
                container.setAttribute("data-break-before", "page");
        }
    } finally {
        measurement.remove();
    }
}

export async function renderExampleMermaid(root) {
    let index = 0;
    for (const placeholder of root.querySelectorAll('figure > pre[data-type="mermaid"]')) {
        const figure = placeholder.parentElement;
        const wide = figure.classList.contains("wide");
        const inline = figure.classList.contains("inline");
        const small = Boolean(figure.closest('aside, div[data-type="footnote"]'));
        const svg = await renderDiagram(
            placeholder.textContent,
            mermaidFontSize(inline, wide, small),
            `markbook-mermaid-${index++}`,
        );
        placeholder.replaceWith(svg);
    }
}
