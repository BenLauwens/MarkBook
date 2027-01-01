/* global mermaid */
import { mermaidStyleProperties } from "./example-mermaid-common.mjs";

const allowedTypes = new Set([
    "flowchart",
    "flowchart-v2",
    "sequence",
    "stateDiagram",
    "classDiagram",
    "er",
    "gantt",
    "timeline",
    "pie",
    "xychart",
    "quadrantChart",
]);

window.addEventListener("message", (event) => {
    if (event.source !== parent || !event.data || typeof event.data.source !== "string") return;
    const { source, fontSize, id } = event.data;
    void (async () => {
        try {
            mermaid.initialize({
                startOnLoad: false,
                securityLevel: "strict",
                htmlLabels: false,
                look: "classic",
                theme: "base",
                fontFamily: "JuliaMono",
                fontSize,
                themeVariables: {
                    primaryColor: "#e7eef4",
                    primaryTextColor: "#202832",
                    primaryBorderColor: "#315f86",
                    lineColor: "#202832",
                    textColor: "#202832",
                    background: "#ffffff",
                },
            });
            const type = mermaid.detectType(source);
            if (!allowedTypes.has(type)) throw new Error(`Unsupported Mermaid diagram type: ${type}.`);
            await document.fonts.load(`${fontSize} "JuliaMono"`);
            await document.fonts.ready;
            const style = document.createElement("style");
            style.textContent = `svg text, svg tspan { font-family: JuliaMono, monospace !important; font-size: ${fontSize} !important; }`;
            document.head.append(style);
            const { svg } = await mermaid.render(id, source);
            const holder = document.createElement("div");
            holder.innerHTML = svg;
            document.body.append(holder);
            const root = holder.querySelector("svg");
            if (!root || root.querySelector("foreignObject")) throw new Error("Unsupported Mermaid SVG output.");
            const styles = [...root.querySelectorAll("*")].map((node, index) => {
                node.setAttribute("data-mermaid-index", String(index));
                const computed = getComputedStyle(node);
                return mermaidStyleProperties.map((property) =>
                    property === "font-family" ? "JuliaMono" : computed.getPropertyValue(property),
                );
            });
            parent.postMessage({ id, svg: root.outerHTML, styles }, "*");
        } catch {
            parent.postMessage({ id, error: "Mermaid diagram could not be rendered; check its syntax and type." }, "*");
        }
    })();
});
