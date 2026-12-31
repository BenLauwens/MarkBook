import type { DocumentNode, Inline, SectionChild, SectionNode } from "../ast/index.js";
import { TOP_LEVEL_SECTION_TYPES } from "../parser/index.js";
import { plainText } from "./shared.js";

function plainTitle(title: Inline): Inline {
    const text = plainText(title);
    return text === "" ? [] : [{ type: "text", value: text }];
}

function topLevelSections(ast: DocumentNode): SectionNode[] {
    const sections: SectionNode[] = [];
    for (const child of ast.children) {
        if (child.type === "part") sections.push(...child.children);
        else sections.push(child);
    }
    return sections;
}

/** Moves book-only level-2 `.outside` sections into their matching top-level section. */
export function placeOutsideSections(ast: DocumentNode): void {
    if (ast.mode !== "book") return;

    const sections = topLevelSections(ast);
    const created = new Map<string, SectionNode>();
    const moved = new Map<SectionNode, SectionChild[]>();
    for (const source of sections) {
        if (source.attributes?.classes?.includes("hidden")) continue;
        const kept = [];
        for (const child of source.children) {
            const classes = child.attributes?.classes ?? [];
            const sectionType = child.type === "nestedSection" ? child.sectionType : undefined;
            if (
                child.type !== "nestedSection" ||
                child.level !== 1 ||
                classes.includes("hidden") ||
                !classes.includes("outside") ||
                sectionType === undefined ||
                !TOP_LEVEL_SECTION_TYPES.has(sectionType)
            ) {
                kept.push(child);
                continue;
            }

            let destination =
                sections.find(
                    (section) =>
                        section.sectionType === sectionType && !section.attributes?.classes?.includes("hidden"),
                ) ?? created.get(sectionType);
            if (!destination) {
                destination = {
                    type: "section",
                    sectionType,
                    title: plainTitle(child.title),
                    children: [],
                    generated: true,
                };
                created.set(sectionType, destination);
            }
            const content = moved.get(destination) ?? [];
            content.push(...child.children);
            moved.set(destination, content);
        }
        source.children = kept;
    }
    for (const [destination, content] of moved) destination.children.push(...content);
    ast.children.push(...created.values());
}
