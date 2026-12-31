import type { DocumentNode } from "./ast/index.js";

export interface SourceDocument {
    name: string;
    content: string;
}

export interface Position {
    line: number;
    column: number;
    offset: number;
}

export interface SourceLocation {
    source: string;
    start: Position;
    end: Position;
}

export interface ParseOptions {
    sources: SourceDocument[];
    fragment?: boolean;
}

export interface RenderOptions {
    prettyPrint?: boolean;
    reportInfo?: boolean;
    idPrefix?: string;
    print?: boolean;
}

export interface CompileOptions extends ParseOptions, RenderOptions {}

export type Severity = "error" | "warning" | "info";

export interface Diagnostic {
    severity: Severity;
    code: string;
    message: string;
    location?: SourceLocation;
}

export interface ParseResult {
    ast: DocumentNode;
    diagnostics: Diagnostic[];
}

export interface RenderResult {
    html: string;
    diagnostics: Diagnostic[];
}

export interface CompileResult {
    ast: DocumentNode;
    html: string;
    diagnostics: Diagnostic[];
}
