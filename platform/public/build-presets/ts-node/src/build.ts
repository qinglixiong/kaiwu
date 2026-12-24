// Node 24 原生 TS 构建预设（零第三方依赖），竖切自 examples/migrated-storefront/build.mjs
import { stripTypeScriptTypes } from 'node:module';

export interface SourceFile { relPath: string; content: string; }
export interface CompiledFile { relPath: string; code: string; }
export interface CompileOptions { stripOptions?: { mode?: 'strip' | 'transform'; sourceUrl?: string }; }

const toPosix = (p: string): string => p.split(/[\\/]/).join('/');

export function rewriteSpecifiers(code: string, baseDir = ''): string {
  return code.replace(/((?:from|import)\s*['"])(\.\.?\/[^'"]+)(['"])/g, (_full, prefix: string, spec: string, quote: string) => {
    if (spec.endsWith('.ts')) return prefix + spec.slice(0, -3) + '.mjs' + quote;
    return prefix + spec + quote;
  });
}

export function compileSources(sources: readonly SourceFile[], options: CompileOptions = {}): CompiledFile[] {
  return sources.map((file) => {
    if (!file.relPath.endsWith('.ts') || file.relPath.endsWith('.d.ts')) {
      throw new RangeError('仅编译 .ts 源文件：' + file.relPath);
    }
    const stripped = stripTypeScriptTypes(file.content, {
      mode: options.stripOptions?.mode ?? 'strip',
      sourceUrl: options.stripOptions?.sourceUrl ?? toPosix(file.relPath),
    });
    return { relPath: file.relPath.replace(/\.ts$/, '.mjs'), code: rewriteSpecifiers(stripped, baseDirOf(file.relPath)) };
  });
}
function baseDirOf(relPath: string): string { return toPosix(relPath).split('/').slice(0, -1).join('/'); }
