import type { SourceLocation } from "../types.js";

/** The AST of docs/ast.md. Nodes are plain JSON-serializable objects. */

export interface Attributes {
    id?: string;
    classes?: string[];
    named?: Record<string, string>;
}

export interface NodeBase {
    type: string;
    attributes?: Attributes;
    location?: SourceLocation;
    generated?: true;
}

export type Inline = InlineNode[];

export interface TextNode extends NodeBase {
    type: "text";
    value: string;
}
export interface EmphasisNode extends NodeBase {
    type: "emphasis";
    children: Inline;
}
export interface StrongNode extends NodeBase {
    type: "strong";
    children: Inline;
}
export interface InlineCodeNode extends NodeBase {
    type: "inlineCode";
    value: string;
}
export interface InlineMathNode extends NodeBase {
    type: "inlineMath";
    tex: string;
}
export interface LinkNode extends NodeBase {
    type: "link";
    href: string;
    children: Inline;
}
export interface ImageNode extends NodeBase {
    type: "image";
    src: string;
    alt: string;
}
export interface CrossReferenceNode extends NodeBase {
    type: "crossReference";
    target: string;
}
export interface CitationNode extends NodeBase {
    type: "citation";
    key: string;
}
export interface FootnoteReferenceNode extends NodeBase {
    type: "footnoteReference";
    label: string;
}
export interface IndexTermNode extends NodeBase {
    type: "indexTerm";
    term: string;
    id?: string;
}
export interface InlineHtmlNode extends NodeBase {
    type: "inlineHtml";
    html: string;
}

export type InlineNode =
    | TextNode
    | EmphasisNode
    | StrongNode
    | InlineCodeNode
    | InlineMathNode
    | LinkNode
    | ImageNode
    | CrossReferenceNode
    | CitationNode
    | FootnoteReferenceNode
    | IndexTermNode
    | InlineHtmlNode;

export interface ParagraphNode extends NodeBase {
    type: "paragraph";
    children: Inline;
}
export interface ImageFigureNode extends NodeBase {
    type: "figure";
    src: string;
    alt: string;
    caption?: Inline;
}
export interface MermaidFigureNode extends NodeBase {
    type: "figure";
    mermaid: string;
    caption?: Inline;
}
export type FigureNode = ImageFigureNode | MermaidFigureNode;
export type Alignment = "left" | "center" | "right" | null;
export interface TableNode extends NodeBase {
    type: "table";
    align: Alignment[];
    header: Inline[];
    rows: Inline[][];
    caption?: Inline;
}
export interface ProgramListingNode extends NodeBase {
    type: "programListing";
    language?: string;
    text: string;
}
export interface EquationNode extends NodeBase {
    type: "equation";
    tex: string;
}
export interface AdmonitionNode extends NodeBase {
    type: "admonition";
    kind: string;
    title?: Inline;
    children: BlockNode[];
}

export interface EnvironmentNode extends NodeBase {
    type: "environment";
    kind: string;
    title?: Inline;
    children: BlockNode[];
}
export interface BlockquoteNode extends NodeBase {
    type: "blockquote";
    children: BlockNode[];
    attribution?: Inline;
}
export interface ListItemNode extends NodeBase {
    type: "listItem";
    children: BlockNode[];
}
export interface ListNode extends NodeBase {
    type: "list";
    ordered: boolean;
    start?: number;
    tight: boolean;
    children: ListItemNode[];
}
export interface DefinitionEntry {
    terms: Inline[];
    definition: Inline;
}
export interface DefinitionListNode extends NodeBase {
    type: "definitionList";
    entries: DefinitionEntry[];
}
export interface FootnoteDefinitionNode extends NodeBase {
    type: "footnoteDefinition";
    label: string;
    children: BlockNode[];
}
export interface RawHtmlNode extends NodeBase {
    type: "rawHtml";
    html: string;
}

export type BlockNode =
    | ParagraphNode
    | FigureNode
    | TableNode
    | ProgramListingNode
    | EquationNode
    | AdmonitionNode
    | EnvironmentNode
    | BlockquoteNode
    | ListNode
    | ListItemNode
    | DefinitionListNode
    | FootnoteDefinitionNode
    | RawHtmlNode;

export interface NestedSectionNode extends NodeBase {
    type: "nestedSection";
    level: 1 | 2 | 3 | 4 | 5;
    sectionType?: string;
    title: Inline;
    children: SectionChild[];
}
export type SectionChild = BlockNode | NestedSectionNode;

export interface SectionNode extends NodeBase {
    type: "section";
    sectionType: string;
    title: Inline;
    tocLevel?: number;
    children: SectionChild[];
}
export interface PartNode extends NodeBase {
    type: "part";
    title: string;
    children: SectionNode[];
}
export interface DocumentNode extends NodeBase {
    type: "document";
    mode: "article" | "book" | "fragment";
    children: (PartNode | SectionNode)[];
}
