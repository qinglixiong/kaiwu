/**
 * 变更影响映射：把显式变更文件清单映射到真正受影响的能力包、工具与测试。
 *
 * 依据来自仓库事实，而不是目录前缀猜测：
 * - 能力包的 manifest.json `dependencies`；
 * - 平台与 tooling 源码/测试之间的相对导入（静态扫描）；
 * - 关键的非 import 依赖（模板、profile 由工具读取）。
 * 无法归类的路径回退为完整 L1；未知变更不得被静默当作无影响。
 */
import fs from 'node:fs';
import path from 'node:path';

export interface ImpactResult {
  /** 全部变更都是文档/治理文本，只需要 L0。 */
  docsOnly: boolean;
  /** 出现无法归类的路径，调用方必须回退完整 L1。 */
  fallbackFull: boolean;
  /** 需要运行类型检查。 */
  typecheck: boolean;
  /** 需要运行契约类型与 Schema 相关检查。 */
  contracts: boolean;
  /** 受影响能力包的测试文件（仓库相对路径）。 */
  capabilityTests: string[];
  /** 需要运行平台工具自测（platform/tools/tests/**）。 */
  platformToolTests: boolean;
  /** 受影响 tooling 分组的测试文件（仓库相对路径）。 */
  toolingTests: string[];
  /** 受影响的根（能力包目录、platform/tools、tooling/<group>、templates 等）。 */
  affectedRoots: string[];
}

interface RootInfo {
  rel: string;
  kind: 'capability' | 'tools' | 'tooling' | 'app' | 'templates' | 'profiles';
  tests: string[];
}

const DOC_PREFIXES = ['docs/', '.claude/rules/'];
const CODE_EXT = /\.(ts|tsx|mts|cts)$/;
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'coverage', 'archive', 'generated']);

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function walk(dir: string, filter: (rel: string) => boolean, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (SKIP_DIRS.has(entry.name)) continue;
      walk(path.join(dir, entry.name), filter, out);
    } else if (filter(toPosix(path.join(dir, entry.name)))) {
      out.push(toPosix(path.join(dir, entry.name)));
    }
  }
  return out;
}

function testsUnder(rootDir: string, abs: string): string[] {
  const testsDir = path.join(abs, 'tests');
  if (!fs.existsSync(testsDir)) return [];
  return walk(testsDir, (f) => f.endsWith('.test.ts')).map((f) => toPosix(path.relative(rootDir, f))).sort();
}

function discoverRoots(repoRoot: string): Map<string, RootInfo> {
  const roots = new Map<string, RootInfo>();
  const add = (rel: string, kind: RootInfo['kind']): void => {
    const abs = path.join(repoRoot, rel);
    if (!fs.existsSync(abs)) return;
    roots.set(rel, { rel, kind, tests: testsUnder(repoRoot, abs) });
  };

  for (const bucket of ['frontend', 'backend', 'public']) {
    const bucketDir = path.join(repoRoot, 'platform', bucket);
    if (!fs.existsSync(bucketDir)) continue;
    for (const kind of fs.readdirSync(bucketDir, { withFileTypes: true })) {
      if (!kind.isDirectory()) continue;
      const kindDir = path.join(bucketDir, kind.name);
      for (const pkg of fs.readdirSync(kindDir, { withFileTypes: true })) {
        if (!pkg.isDirectory()) continue;
        if (fs.existsSync(path.join(kindDir, pkg.name, 'manifest.json'))) {
          add(toPosix(path.relative(repoRoot, path.join(kindDir, pkg.name))), 'capability');
        }
      }
    }
  }

  add('platform/tools', 'tools');
  add('platform/app', 'app');
  add('platform/studio', 'app');
  add('platform/modules', 'app');
  add('platform/profiles', 'profiles');
  add('templates', 'templates');

  const toolingDir = path.join(repoRoot, 'tooling');
  if (fs.existsSync(toolingDir)) {
    for (const group of fs.readdirSync(toolingDir, { withFileTypes: true })) {
      if (group.isDirectory()) add(`tooling/${group.name}`, 'tooling');
    }
  }
  return roots;
}

function rootOfFile(rel: string, roots: Map<string, RootInfo>): string | null {
  let best: string | null = null;
  for (const key of roots.keys()) {
    if (rel === key || rel.startsWith(`${key}/`)) {
      if (!best || key.length > best.length) best = key;
    }
  }
  return best;
}

function isDocPath(rel: string): boolean {
  if (rel.endsWith('.md')) return true;
  if (rel.startsWith('platform/governance/') && /\.(json|ya?ml)$/.test(rel)) return true;
  return DOC_PREFIXES.some((prefix) => rel.startsWith(prefix));
}

function discoverEdges(repoRoot: string, roots: Map<string, RootInfo>): Map<string, Set<string>> {
  // edge: source depends on target
  const deps = new Map<string, Set<string>>();
  const addEdge = (from: string, to: string): void => {
    if (from === to) return;
    if (!roots.has(from) || !roots.has(to)) return;
    const set = deps.get(from) ?? new Set<string>();
    set.add(to);
    deps.set(from, set);
  };

  // 1) manifest dependencies（capability 名称 -> 包根）
  const byCapability = new Map<string, string>();
  for (const info of roots.values()) {
    if (info.kind !== 'capability') continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, info.rel, 'manifest.json'), 'utf8')) as { capability?: string };
      if (typeof manifest.capability === 'string') byCapability.set(manifest.capability, info.rel);
    } catch {
      // manifest 格式问题由能力资产门禁负责；这里不重复报错
    }
  }
  for (const info of roots.values()) {
    if (info.kind !== 'capability') continue;
    try {
      const manifest = JSON.parse(fs.readFileSync(path.join(repoRoot, info.rel, 'manifest.json'), 'utf8')) as { dependencies?: unknown };
      if (Array.isArray(manifest.dependencies)) {
        for (const dep of manifest.dependencies) {
          if (typeof dep === 'string') {
            const target = byCapability.get(dep);
            if (target) addEdge(info.rel, target);
          }
        }
      }
    } catch {
      // 同上
    }
  }

  // 2) 静态相对导入扫描（源码与测试都算消费者证据）
  const scanRoots = ['platform', 'tooling'];
  const files: string[] = [];
  for (const scanRoot of scanRoots) walk(path.join(repoRoot, scanRoot), (f) => CODE_EXT.test(f), files);
  const importRe = /(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g;
  for (const fileAbs of files) {
    const rel = toPosix(path.relative(repoRoot, fileAbs));
    const from = rootOfFile(rel, roots);
    if (!from) continue;
    let text = '';
    try { text = fs.readFileSync(path.join(repoRoot, rel), 'utf8'); } catch { continue; }
    for (const match of text.matchAll(importRe)) {
      const spec = match[1];
      if (!spec) continue;
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), spec));
      const target = rootOfFile(resolved, roots);
      if (target) addEdge(from, target);
    }
  }

  // 3) 非 import 的真实读取关系：工具读取模板与 profile
  addEdge('platform/tools', 'templates');
  addEdge('platform/tools', 'platform/profiles');
  addEdge('tooling/workspace', 'templates');
  addEdge('tooling/workspace', 'platform/profiles');

  return deps;
}

/** 计算一次变更清单的影响。changed 为仓库相对路径（允许 ./ 前缀与反斜杠）。 */
export function computeImpact(repoRoot: string, changed: string[]): ImpactResult {
  const roots = discoverRoots(repoRoot);
  const norm = changed.map((f) => f.replace(/\\/g, '/').replace(/^\.\//, '')).filter(Boolean);
  const nonDoc = norm.filter((f) => !isDocPath(f));
  const base: ImpactResult = {
    docsOnly: nonDoc.length === 0,
    fallbackFull: false,
    typecheck: false,
    contracts: false,
    capabilityTests: [],
    platformToolTests: false,
    toolingTests: [],
    affectedRoots: [],
  };
  if (nonDoc.length === 0) return base;

  const changedRoots = new Set<string>();
  for (const file of nonDoc) {
    if (file.startsWith('platform/profiles/')) { changedRoots.add('platform/profiles'); continue; }
    const root = rootOfFile(file, roots);
    if (root) {
      changedRoots.add(root);
    } else if (file.startsWith('platform/') || file.startsWith('tooling/') || file.startsWith('templates/')) {
      // 位于代码树内但无法归类（例如未挂 manifest 的新目录）——回退完整 L1
      base.fallbackFull = true;
    } else {
      // 根配置、锁文件、CI 等全局输入——回退完整 L1
      base.fallbackFull = true;
    }
  }

  if (base.fallbackFull) {
    return {
      ...base,
      typecheck: nonDoc.some((f) => CODE_EXT.test(f)) || norm.length > 0,
      contracts: true,
      capabilityTests: [...roots.values()].filter((r) => r.kind === 'capability').flatMap((r) => r.tests).sort(),
      platformToolTests: roots.has('platform/tools'),
      toolingTests: [...roots.values()].filter((r) => r.kind === 'tooling').flatMap((r) => r.tests).sort(),
      affectedRoots: [...roots.keys()].sort(),
    };
  }

  const deps = discoverEdges(repoRoot, roots);
  const reverse = new Map<string, Set<string>>();
  for (const [from, targets] of deps) {
    for (const target of targets) {
      const set = reverse.get(target) ?? new Set<string>();
      set.add(from);
      reverse.set(target, set);
    }
  }
  const affected = new Set<string>(changedRoots);
  const queue = [...changedRoots];
  while (queue.length) {
    const cur = queue.shift();
    if (!cur) break;
    for (const consumer of reverse.get(cur) ?? []) {
      if (!affected.has(consumer)) {
        affected.add(consumer);
        queue.push(consumer);
      }
    }
  }

  const capTests = new Set<string>();
  const toolingTests = new Set<string>();
  for (const root of affected) {
    const info = roots.get(root);
    if (!info) continue;
    if (info.kind === 'capability') info.tests.forEach((t) => capTests.add(t));
    if (info.kind === 'tooling') info.tests.forEach((t) => toolingTests.add(t));
  }

  return {
    ...base,
    typecheck: norm.some((f) => CODE_EXT.test(f)),
    contracts: norm.some((f) => f.startsWith('platform/public/') || f.startsWith('tooling/shared/') || f === 'platform/tools/generate-contract-types.ts'),
    capabilityTests: [...capTests].sort(),
    platformToolTests: affected.has('platform/tools'),
    toolingTests: [...toolingTests].sort(),
    affectedRoots: [...affected].sort(),
  };
}