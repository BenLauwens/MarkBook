import type { DocumentNode, NestedSectionNode, SectionNode } from "../ast/index.js";
import { bibliographyKeys, idOf, walk } from "./shared.js";

type Section = SectionNode | NestedSectionNode;

/** Removes print-hidden sections after IDs have been assigned, preserving explicit references as text. */
export function omitHiddenSections(root: DocumentNode): void {
    const hiddenIds = new Set<string>();
    const hiddenFootnotes = new Set<string>();
    const hiddenCitations = new Set<string>();
    const collect = (section: Section) => {
        walk(section, (node) => {
            const id = node.type === "indexTerm" ? (node.id as string | undefined) : idOf(node);
            if (id !== undefined) hiddenIds.add(id);
            if (node.type === "footnoteDefinition") hiddenFootnotes.add(node.label as string);
        });
        for (const { key } of bibliographyKeys(section)) {
            hiddenIds.add(key);
            hiddenCitations.add(key);
        }
    };
    const hidden = (section: Section) => section.attributes?.classes?.includes("hidden") === true;
    const prune = (section: Section) => {
        section.children = section.children.filter((child) => {
            if (child.type !== "nestedSection") return true;
            if (hidden(child)) {
                collect(child);
                return false;
            }
            prune(child);
            return true;
        });
    };
    root.children = root.children.filter((child) => {
        if (child.type === "part") {
            child.children = child.children.filter((section) => {
                if (hidden(section)) {
                    collect(section);
                    return false;
                }
                prune(section);
                return true;
            });
            return child.children.length > 0;
        }
        if (hidden(child)) {
            collect(child);
            return false;
        }
        prune(child);
        return true;
    });

    const visibleIds = new Set<string>();
    const visibleFootnotes = new Set<string>();
    walk(root, (node) => {
        const id = node.type === "indexTerm" ? (node.id as string | undefined) : idOf(node);
        if (id !== undefined) visibleIds.add(id);
        if (node.type === "footnoteDefinition") visibleFootnotes.add(node.label as string);
    });
    const visibleCitations = new Set(bibliographyKeys(root).map(({ key }) => key));
    for (const key of visibleCitations) visibleIds.add(key);
    walk(root, (node) => {
        let label: string | undefined;
        if (
            node.type === "crossReference" &&
            hiddenIds.has(node.target as string) &&
            !visibleIds.has(node.target as string)
        ) {
            label = `[#${node.target as string}]`;
            delete node.target;
        } else if (
            node.type === "citation" &&
            hiddenCitations.has(node.key as string) &&
            !visibleCitations.has(node.key as string)
        ) {
            label = `[@${node.key as string}]`;
            delete node.key;
        } else if (
            node.type === "footnoteReference" &&
            hiddenFootnotes.has(node.label as string) &&
            !visibleFootnotes.has(node.label as string)
        ) {
            label = `[^${node.label as string}]`;
            delete node.label;
        }
        if (label !== undefined) {
            node.type = "text";
            node.value = `${label} (omitted from print)`;
        }
    });
}
