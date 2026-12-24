export interface ThemeDescriptor { name: string; modes: string[]; files: { palette: string; light: string[]; dark: string[] }; }
export type TokenFile = Record<string, unknown>;
export declare function selectModeFiles(theme: ThemeDescriptor, mode: string): string[];
export declare function mergeModeTokens(theme: ThemeDescriptor, mode: string, load: (file: string) => TokenFile): TokenFile;
