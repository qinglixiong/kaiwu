export interface SourceFile { relPath: string; content: string; }
export interface CompiledFile { relPath: string; code: string; }
export interface CompileOptions { stripOptions?: { mode?: 'strip' | 'transform'; sourceUrl?: string }; }
export declare function rewriteSpecifiers(code: string, baseDir?: string): string;
export declare function compileSources(sources: readonly SourceFile[], options?: CompileOptions): CompiledFile[];
