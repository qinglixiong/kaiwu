/**
 * 共享 import 说明符提取与解析（test-scope 与 arch-lint 唯一实现，不各写一份）。
 *
 * 直接词法扫描 token（跳过注释与反引号模板字符串，字符串字面量只在 import/from/require
 * 语法位置被采纳为说明符），防止把字符串或模板里的 `export * from '../${v}'` 误报为依赖
 * （历史教训见 ea60e57b 第 3 条）。TypeScript 7 native 无 JS AST API，这里零依赖、冷启动毫秒级。
 */
import fs from 'node:fs';
import path from 'node:path';

export interface ImportRef {
  readonly specifier: string;
  readonly line: number;
  readonly kind: 'static' | 'dynamic' | 'require';
}

type Token =
  | { readonly type: 'str'; readonly value: string; readonly line: number }
  | { readonly type: 'word'; readonly value: string }
  | { readonly type: 'punct'; readonly value: string };

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  const n = source.length;
  let i = 0;
  let line = 1;
  const isIdChar = (c: string): boolean => /[A-Za-z0-9_$]/.test(c);
  const readString = (quote: string): string => {
    i += 1;
    let value = '';
    while (i < n && source[i] !== quote) {
      const ch = source[i] as string;
      if (ch === '\\') {
        const esc = source[i + 1];
        if (esc !== undefined) value += esc;
        i += 2;
        continue;
      }
      if (ch === '\n') break;
      value += ch;
      i += 1;
    }
    if (source[i] === quote) i += 1;
    return value;
  };
  while (i < n) {
    const ch = source[i] as string;
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        if (source[i] === '\n') line += 1;
        i += 1;
      }
      i = Math.min(n, i + 2);
      continue;
    }
    if (ch === "'" || ch === '"') {
      const startLine = line;
      const value = readString(ch);
      tokens.push({ type: 'str', value, line: startLine });
      continue;
    }
    if (ch === '`') {
      i += 1;
      while (i < n && source[i] !== '`') {
        if (source[i] === '\\') i += 2;
        else {
          if (source[i] === '\n') line += 1;
          i += 1;
        }
      }
      i = Math.min(n, i + 1);
      continue;
    }
    if (isIdChar(ch)) {
      let value = '';
      while (i < n && isIdChar(source[i] as string)) value += source[i++];
      tokens.push({ type: 'word', value });
      continue;
    }
    tokens.push({ type: 'punct', value: ch });
    i += 1;
  }
  return tokens;
}

/** 提取源码中真实 import/export/require 说明符（1-based 行号）。 */
export function listImportRefs(source: string): ImportRef[] {
  const tokens = tokenize(source);
  const refs: ImportRef[] = [];
  const at = (idx: number): Token | undefined => tokens[idx];
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i] as Token;
    if (t.type !== 'word') continue;
    if (t.value === 'import') {
      const n1 = at(i + 1);
      if (n1?.type === 'punct' && n1.value === '(') {
        const arg = at(i + 2);
        if (arg?.type === 'str') refs.push({ specifier: arg.value, line: arg.line, kind: 'dynamic' });
        continue;
      }
      if (n1?.type === 'str') {
        refs.push({ specifier: n1.value, line: n1.line, kind: 'static' });
        continue;
      }
      // import ... from '...'（含多行花括号与 type 导入）
      for (let j = i + 1; j < Math.min(tokens.length, i + 60); j += 1) {
        const tj = at(j) as Token;
        if (tj.type === 'punct' && (tj.value === ';' || tj.value === '=' || tj.value === '(')) break;
        if (tj.type === 'word' && tj.value === 'from') {
          const spec = at(j + 1);
          if (spec?.type === 'str') refs.push({ specifier: spec.value, line: spec.line, kind: 'static' });
          break;
        }
      }
      continue;
    }
    if (t.value === 'export') {
      for (let j = i + 1; j < Math.min(tokens.length, i + 80); j += 1) {
        const tj = at(j) as Token;
        if (tj.type === 'punct' && (tj.value === ';' || tj.value === '=' || tj.value === '(')) break;
        if (tj.type === 'str') break;
        if (tj.type === 'word' && tj.value === 'from') {
          const spec = at(j + 1);
          if (spec?.type === 'str') refs.push({ specifier: spec.value, line: spec.line, kind: 'static' });
          break;
        }
      }
      continue;
    }
    if (t.value === 'require') {
      let parenIdx = i + 1;
      const p1 = at(parenIdx);
      const p2 = at(parenIdx + 1);
      if (p1?.type === 'punct' && p1.value === '.' && p2?.type === 'word' && p2.value === 'resolve') {
        parenIdx += 2;
      }
      const open = at(parenIdx);
      const arg = at(parenIdx + 1);
      if (open?.type === 'punct' && open.value === '(' && arg?.type === 'str') {
        refs.push({ specifier: arg.value, line: arg.line, kind: 'require' });
      }
    }
  }
  return refs.sort((a, b) => a.line - b.line || a.specifier.localeCompare(b.specifier));
}

export function readPackageImports(repoRoot: string): Record<string, string> {
  const pkgFile = path.join(repoRoot, 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8')) as { imports?: Record<string, string> };
  return pkg.imports ?? {};
}

/** 匹配 package.json `imports` 键（支持 `*` 通配），返回替换后的目标相对路径。 */
export function matchImportMap(specifier: string, imports: Record<string, string>): string | undefined {
  if (specifier in imports) return imports[specifier];
  for (const key of Object.keys(imports)) {
    const star = key.indexOf('*');
    if (star === -1) continue;
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    if (specifier.length < prefix.length + suffix.length) continue;
    if (specifier.startsWith(prefix) && specifier.endsWith(suffix)) {
      const middle = specifier.slice(prefix.length, specifier.length - suffix.length);
      const target = imports[key] as string;
      return target.replace('*', middle);
    }
  }
  return undefined;
}

function existingFile(repoRoot: string, targetRel: string): string | undefined {
  const normalized = path.posix.normalize(targetRel.replace(/\\/g, '/')).replace(/^\.\//, '');
  if (normalized === '..' || normalized.startsWith('../')) return undefined;
  const rootAbs = path.resolve(repoRoot);
  const candidates = normalized.endsWith('.ts')
    ? [normalized]
    : normalized.endsWith('.js')
      ? [normalized, normalized.replace(/\.js$/, '.ts')]
      : [normalized, `${normalized}.ts`, `${normalized}.d.ts`, `${normalized}/index.ts`];
  for (const candidate of candidates) {
    const abs = path.resolve(rootAbs, candidate);
    if (abs !== rootAbs && !abs.startsWith(rootAbs + path.sep)) continue;
    if (fs.existsSync(abs) && fs.statSync(abs).isFile()) return path.relative(rootAbs, abs).split(path.sep).join('/');
  }
  return undefined;
}

/** 把相对说明符或 `#kaiwu/*` 等 imports 说明符解析为仓库相对 POSIX 路径（解析不到返回 undefined）。 */
export function resolveImportTarget(
  fromRel: string,
  specifier: string,
  imports: Record<string, string>,
  repoRoot: string,
): string | undefined {
  if (specifier.startsWith('./') || specifier.startsWith('../')) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(fromRel), specifier));
    return existingFile(repoRoot, base);
  }
  if (specifier.startsWith('#')) {
    const mapped = matchImportMap(specifier, imports);
    if (!mapped) return undefined;
    return existingFile(repoRoot, mapped);
  }
  return undefined;
}

/** 反查：给定仓库相对目标文件，找出能精确映射回它的最短 `#kaiwu/...` 公开别名（找不到返回 undefined）。 */
export function findKaiwuAliasForTarget(targetRel: string, imports: Record<string, string>): string | undefined {
  const norm = (s: string): string => path.posix.normalize(s).replace(/\\/g, '/').replace(/^\.\//, '');
  const want = norm(targetRel);
  let best: string | undefined;
  for (const [key, value] of Object.entries(imports)) {
    if (!key.startsWith('#')) continue;
    if (key.includes('*')) {
      const starIdx = value.indexOf('*');
      if (starIdx === -1) continue;
      const prefix = norm(value.slice(0, starIdx));
      const suffix = norm(value.slice(starIdx + 1));
      if (!want.startsWith(prefix) || !want.endsWith(suffix)) continue;
      const end = suffix.length ? want.length - suffix.length : want.length;
      if (end < prefix.length) continue;
      const middle = want.slice(prefix.length, end);
      const candidate = key.replace('*', middle);
      if (norm(value.replace('*', middle)) !== want) continue;
      if (best === undefined || candidate.length < best.length) best = candidate;
    } else if (norm(value) === want) {
      if (best === undefined || key.length < best.length) best = key;
    }
  }
  return best;
}
