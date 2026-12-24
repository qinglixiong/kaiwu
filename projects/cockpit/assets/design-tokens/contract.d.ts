export interface DTCGToken { $value?: string; $type?: string; $description?: string; [key: string]: unknown; }
export type DTCGNode = DTCGToken | { [key: string]: DTCGNode };
export type TokenMap = Record<string, string>;
export declare function flattenDTCG(node: DTCGNode, prefix?: string): TokenMap;
export declare function resolveReferences(flat: TokenMap): { resolved: TokenMap; unresolved: string[] };
export declare function toCssVariables(tokens: TokenMap, prefix?: string): string;
