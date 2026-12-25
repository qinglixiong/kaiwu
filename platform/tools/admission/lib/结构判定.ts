#!/usr/bin/env node
/**
 * 结构判定（定义式，零依赖纯 ESM）：判定式全部派生自 准入定义.json 的 structure 与 project.contracts 节点。
 *
 * 职责：
 *   1) 能力包固定形状（structure.packageShape）
 *   2) 项目面目录（frontend/、backend/）命名与深度（structure.projectSurface）
 *   3) 仓库根深度封顶（structure.depth）与粒度上限（structure.limits）
 *   4) 项目固定声明集（project.contracts）
 *
 * 口径唯一源：platform/governance/standards/准入定义.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AdmissionDefinition, DerivedStructure } from './准入类型.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../../..');
const DEFAULT_DEF = path.resolve(HERE, '../../../governance/standards/准入定义.json');

const toPosix = (p: unknown): string => String(p).split(path.sep).join('/');
const existsDir = (p: string): boolean => fs.existsSync(p) && fs.statSync(p).isDirectory();
const readJson = <T = unknown>(p: string): T => JSON.parse(fs.readFileSync(p, 'utf8')) as T;
const readdirSorted = (d: string): fs.Dirent[] =>
  fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
const lineCount = (f: string): number => fs.readFileSync(f, 'utf8').split('\n').length;
const isWithin = (root: string, target: string): boolean => {
  const rel = toPosix(path.relative(root, target));
  return rel === '' || (!rel.startsWith('../') && !path.isAbsolute(rel));
};

/** 从定义派生封闭词表与正则 */
export function derivedStructure(def: AdmissionDefinition): DerivedStructure {
  const shape = def.structure.packageShape;
  const surface = def.structure.projectSurface;
  const depth = def.structure.depth;
  const limits = def.structure.limits;
  const contracts = def.project.contracts;
  const compile = (list?: string[]): RegExp[] => (list ?? []).map((p) => new RegExp(p));
  return {
    shape,
    surface,
    depth,
    limits,
    contracts,
    requiredFiles: shape.requiredFiles,
    allowedRoleDirs: shape.allowedRoleDirs,
    requiredRoleDirs: shape.requiredRoleDirs,
    shapeMaxDepth: shape.maxDirDepth,
    shapeForbidden: compile(shape.forbiddenPatterns),
    shapeIgnore: new Set(shape.ignoreDirNames ?? []),
    surfaceFaces: surface.faces,
    surfaceForbidden: compile(surface.forbiddenPatterns),
    surfaceMaxDepth: surface.maxDirDepth,
    surfaceIgnore: new Set(surface.ignoreDirNames ?? []),
    depthMaxDir: depth.maxDirDepthFromRepoRoot,
    depthMaxPathSegments: depth.maxPathSegmentsFromRepoRoot,
    depthIgnore: new Set(depth.derivation?.ignoreDirNames ?? []),
    depthRootNames: (depth.derivation?.scopeRoots ?? []).map((s) => s.split('/')[0] ?? ''),
    limitMaxFiles: limits.maxFilesPerPackage,
    limitMaxSourceFiles: limits.maxSourceFilesPerPackage,
    limitMaxSourceLines: limits.maxSourceLines,
    limitMaxContractLines: limits.maxContractLines,
    limitContractFile: limits.contractFileName,
    limitSourceDirs: limits.sourceDirs,
    limitSourceExtensions: new Set(limits.sourceExtensions),
    limitExcludeDirs: new Set(limits.countedFileExcludeDirs ?? []),
    limitExcludeHidden: limits.countedFileExcludeHidden !== false,
    contractAllowedRe: compile(contracts.allowedPatterns),
    contractForbiddenRe: compile(contracts.forbiddenContentPatterns),
  };
}

interface DirEntry {
  rel: string;
  name: string;
  depth: number;
}

/** 收集相对目录路径（相对 base），depth 为目录相对 base 的级数（base 的直接子目录=1） */
function listDirs(base: string, ignore: Set<string> = new Set()): DirEntry[] {
  const out: DirEntry[] = [];
  const walk = (current: string, rel: string, depth: number): void => {
    for (const e of readdirSorted(current)) {
      if (e.name.startsWith('.') || ignore.has(e.name)) continue;
      if (!e.isDirectory()) continue;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      out.push({ rel: childRel, name: e.name, depth: depth + 1 });
      walk(path.join(current, e.name), childRel, depth + 1);
    }
  };
  walk(base, '', 0);
  return out;
}

/** 收集相对文件路径（相对 base），includeHidden=true 时保留隐藏凭证文件 */
export function listRelFiles(base: string, ignore: Set<string> = new Set(), includeHidden = false): string[] {
  if (!existsDir(base)) return [];
  const out: string[] = [];
  const walk = (current: string, rel: string): void => {
    for (const e of readdirSorted(current)) {
      if (ignore.has(e.name) || e.name === '.git' || e.name === 'node_modules') continue;
      if (!includeHidden && e.name.startsWith('.')) continue;
      const childRel = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(current, e.name), childRel);
      else if (e.isFile()) out.push(toPosix(childRel));
    }
  };
  walk(base, '');
  return out;
}

/** 仓库根基准：真实仓内取 REPO_ROOT；临时自测目录按 scopeRoots 祖先还原等价仓库根 */
export function effectiveRepoRoot(target: string, scopeRoot: string | undefined, v: DerivedStructure): string {
  const resolved = path.resolve(scopeRoot ?? target);
  if (isWithin(REPO_ROOT, resolved)) return REPO_ROOT;
  let cur = resolved;
  for (let i = 0; i < 4 && cur !== path.dirname(cur); i++) {
    if (v.depthRootNames.includes(path.basename(cur))) return path.dirname(cur);
    cur = path.dirname(cur);
  }
  return resolved;
}

/** 仓库根深度封顶：目录级数 ≤ maxDirDepthFromRepoRoot，路径段数 ≤ maxPathSegmentsFromRepoRoot */
export function checkDepthFromRepoRoot(targetDir: string, scopeRoot: string | undefined, def: AdmissionDefinition): string[] {
  const v = derivedStructure(def);
  const errors: string[] = [];
  if (!existsDir(targetDir)) return [`深度判定目录不存在：${toPosix(targetDir)}`];
  const root = effectiveRepoRoot(targetDir, scopeRoot, v);
  const files = path.resolve(targetDir) === root
    ? [path.basename(targetDir)]
    : listRelFiles(targetDir, v.depthIgnore, true);
  for (const rel of files) {
    const abs = path.resolve(targetDir) === root ? targetDir : path.join(targetDir, rel);
    const relRoot = toPosix(path.relative(root, abs));
    if (relRoot.startsWith('../') || path.isAbsolute(relRoot)) continue;
    const segs = relRoot.split('/').filter(Boolean);
    const dirDepth = segs.length - 1;
    if (dirDepth > v.depthMaxDir || segs.length > v.depthMaxPathSegments) {
      errors.push(`超过仓库根深度封顶：${relRoot}（目录 ≤${v.depthMaxDir} 级、路径 ≤${v.depthMaxPathSegments} 段）`);
    }
  }
  return errors;
}

/** 非源码判定范围：静态资源目录与定义登记的数据/外观/生成物分区（D9/C13） */
const NON_SOURCE_DIRS = new Set(['static']);

/** 源码判定范围：排除静态资源与生成物/数据分区，只计定义登记的源码扩展名（不含 .d.ts 声明） */
function isCountedSourceFile(rel: string, v: DerivedStructure): boolean {
  if (rel.split('/').some((s) => v.limitExcludeDirs.has(s) || NON_SOURCE_DIRS.has(s))) return false;
  return [...v.limitSourceExtensions].some((ext) => rel.endsWith(ext)) && !rel.endsWith('.d.ts');
}

/** 能力包粒度上限：结构文件数、源码文件数、单源码行数、单契约行数 */
export function checkPackageLimits(pkgDir: string, def: AdmissionDefinition): string[] {
  const v = derivedStructure(def);
  const errors: string[] = [];
  if (!existsDir(pkgDir)) return [`能力包目录不存在：${toPosix(pkgDir)}`];
  const all = listRelFiles(pkgDir, new Set([...v.shapeIgnore, ...v.limitExcludeDirs]), true);
  const counted = v.limitExcludeHidden
    ? all.filter((f) => !f.split('/').some((s) => s.startsWith('.')))
    : all;
  if (counted.length > v.limitMaxFiles) {
    errors.push(`能力包结构文件超过粒度上限：${counted.length} > ${v.limitMaxFiles}（拆同级包）`);
  }
  const sourceFiles = counted.filter((f) =>
    v.limitSourceDirs.some((d) => f.startsWith(`${d}/`)) && isCountedSourceFile(f, v));
  if (sourceFiles.length > v.limitMaxSourceFiles) {
    errors.push(`能力包源码文件超过粒度上限：${sourceFiles.length} > ${v.limitMaxSourceFiles}（拆同级包）`);
  }
  for (const f of sourceFiles) {
    const lines = lineCount(path.join(pkgDir, f));
    if (lines > v.limitMaxSourceLines) {
      errors.push(`单源码文件超过行数上限：${f}（${lines} > ${v.limitMaxSourceLines} 行）`);
    }
  }
  const contractAbs = path.join(pkgDir, v.limitContractFile);
  if (fs.existsSync(contractAbs)) {
    const lines = lineCount(contractAbs);
    if (lines > v.limitMaxContractLines) {
      errors.push(`单契约文件超过行数上限：${v.limitContractFile}（${lines} > ${v.limitMaxContractLines} 行）`);
    }
  }
  return errors;
}

/** 能力包固定形状：五文件 + 封闭角色目录 + 包内深度 + 粒度上限 + 仓库根深度封顶 */
export function checkPackageShape(pkgDir: string, def: AdmissionDefinition, options: { scopeRoot?: string | undefined } = {}): string[] {
  const v = derivedStructure(def);
  const errors: string[] = [];
  if (!existsDir(pkgDir)) return [`能力包目录不存在：${toPosix(pkgDir)}`];
  for (const f of v.requiredFiles) {
    if (!fs.existsSync(path.join(pkgDir, f))) errors.push(`能力包缺固定文件：${f}`);
  }
  const dirs = listDirs(pkgDir, v.shapeIgnore);
  const top = dirs.filter((d) => d.depth === 1);
  for (const d of top) {
    if (!v.allowedRoleDirs.includes(d.name)) errors.push(`包内目录不在封闭角色词表：${d.name}/（只允许 ${v.allowedRoleDirs.join('/')}）`);
  }
  for (const req of v.requiredRoleDirs) {
    if (!top.some((d) => d.name === req)) errors.push(`能力包缺固定角色目录：${req}/`);
  }
  for (const d of dirs) {
    if (d.depth > v.shapeMaxDepth) errors.push(`包内目录超过深度封顶：${d.rel}/（≤${v.shapeMaxDepth} 级）`);
    if (v.shapeForbidden.some((re) => re.test(d.name))) errors.push(`包内禁止目录名：${d.rel}/`);
  }
  errors.push(...checkPackageLimits(pkgDir, def));
  errors.push(...checkDepthFromRepoRoot(pkgDir, options.scopeRoot ?? pkgDir, def));
  return [...new Set(errors)];
}

/** 项目面目录：frontend/ 与 backend/ 内禁技术类型名与层码名，项目内目录深度与仓库根深度封顶 */
export function checkProjectSurface(projectDir: string, def: AdmissionDefinition, options: { scopeRoot?: string | undefined } = {}): string[] {
  const v = derivedStructure(def);
  const errors: string[] = [];
  if (!existsDir(projectDir)) return [`项目目录不存在：${toPosix(projectDir)}`];
  errors.push(...checkDepthFromRepoRoot(projectDir, options.scopeRoot ?? projectDir, def));
  // 判定范围：具备新结构面（frontend/ 或 backend/）的项目；旧形态项目归迁移批次，不在本判定内
  if (!v.surfaceFaces.some((face) => existsDir(path.join(projectDir, face)))) return [...new Set(errors)];
  for (const face of v.surfaceFaces) {
    const faceDir = path.join(projectDir, face);
    if (!existsDir(faceDir)) continue;
    const dirs = listDirs(faceDir, v.surfaceIgnore);
    for (const d of dirs) {
      if (v.surfaceForbidden.some((re) => re.test(d.name))) {
        errors.push(`面内禁止目录名：${face}/${d.rel}/`);
      }
    }
    for (const rel of listRelFiles(faceDir, v.surfaceIgnore)) {
      if (isCountedSourceFile(rel, v)) {
        const lines = lineCount(path.join(faceDir, rel));
        if (lines > v.limitMaxSourceLines) {
          errors.push(`项目源码超过行数上限：${face}/${rel}（${lines} > ${v.limitMaxSourceLines} 行）`);
        }
      }
    }
  }
  const allDirs = listDirs(projectDir, v.surfaceIgnore);
  for (const d of allDirs) {
    if (d.depth > v.surfaceMaxDepth) errors.push(`项目内目录超过深度封顶：${d.rel}/（≤${v.surfaceMaxDepth} 级）`);
  }
  return [...new Set(errors)];
}

/** 项目固定声明集：contracts/ 只收固定声明文件名与 *.schema.json，且只含声明不含逻辑 */
export function checkProjectContracts(projectDir: string, def: AdmissionDefinition): string[] {
  const v = derivedStructure(def);
  const dir = path.join(projectDir, v.contracts.dir);
  const errors: string[] = [];
  if (!existsDir(dir)) return errors;
  for (const e of readdirSorted(dir)) {
    const rel = `${v.contracts.dir}/${e.name}`;
    if (e.isDirectory()) {
      errors.push(`项目声明集不接受子目录：${rel}/`);
      continue;
    }
    if (!e.isFile()) continue;
    if (!v.contractAllowedRe.some((re) => re.test(e.name))) {
      errors.push(`项目声明集外文件：${rel}`);
      continue;
    }
    const content = fs.readFileSync(path.join(dir, e.name), 'utf8');
    if (e.name.endsWith('.json')) {
      try {
        JSON.parse(content);
      } catch {
        errors.push(`项目声明集 JSON 解析失败：${rel}`);
      }
    }
    if (v.contractForbiddenRe.some((re) => re.test(content))) errors.push(`项目声明集含运行时逻辑：${rel}`);
  }
  return errors;
}

/** 结构自身一致性：定义必须含 structure/aiFirst 节点、深度派生与粒度词表齐备 */
export function validateStructureDefinition(def: AdmissionDefinition): string[] {
  const errors: string[] = [];
  const s = def.structure;
  if (!s || typeof s !== 'object') return [`准入定义缺 structure 节点`];
  const nodes: Record<string, { is?: string } | undefined> = {
    packageShape: s.packageShape,
    projectSurface: s.projectSurface,
    depth: s.depth,
    limits: s.limits,
  };
  for (const key of ['packageShape', 'projectSurface', 'depth', 'limits']) {
    const node = nodes[key];
    if (!node || typeof node.is !== 'string') errors.push(`structure.${key} 缺「是什么」判定式`);
  }
  if (!Array.isArray(s.packageShape?.requiredFiles) || !s.packageShape.requiredFiles.length) errors.push('packageShape.requiredFiles 为空');
  if (!Array.isArray(s.packageShape?.allowedRoleDirs) || !s.packageShape.allowedRoleDirs.length) errors.push('packageShape.allowedRoleDirs 为空');
  if (s.depth?.derivation?.pathSegmentsIsDirDepthPlusOne !== true
    || s.depth.maxPathSegmentsFromRepoRoot !== s.depth.maxDirDepthFromRepoRoot + 1) {
    errors.push('structure.depth 派生关系与封顶不一致');
  }
  const limitValues: Record<string, unknown> = {
    maxFilesPerPackage: s.limits?.maxFilesPerPackage,
    maxSourceFilesPerPackage: s.limits?.maxSourceFilesPerPackage,
    maxSourceLines: s.limits?.maxSourceLines,
    maxContractLines: s.limits?.maxContractLines,
  };
  for (const key of ['maxFilesPerPackage', 'maxSourceFilesPerPackage', 'maxSourceLines', 'maxContractLines']) {
    const value = limitValues[key];
    if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) errors.push(`structure.limits.${key} 非正整数`);
  }
  const contracts = def.project?.contracts;
  if (!contracts || typeof contracts.is !== 'string' || !Array.isArray(contracts.allowedPatterns) || !contracts.allowedPatterns.length) {
    errors.push('project.contracts 缺判定式或声明集词表');
  }
  return errors;
}

/** 独立自测：像脚本一样可直接跑，也可由 检查准入定义.ts 的自测吸收 */
export function runStructureSelfTest(def: AdmissionDefinition): {
  passed: number;
  total: number;
  failed: number;
  results: Array<{ name: string; ok: boolean; error?: string }>;
} {
  const v = derivedStructure(def);
  const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'kaiwu-structure-'));
  const results: Array<{ name: string; ok: boolean; error?: string }> = [];
  const check = (name: string, fn: () => void): void => {
    try {
      fn();
      results.push({ name, ok: true });
      console.log(`  PASS  ${name}`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      results.push({ name, ok: false, error: message });
      console.log(`  FAIL  ${name}: ${message}`);
    }
  };
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(msg);
  };
  const write = (file: string, content: string): void => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  const makePkg = (base: string, name: string): string => {
    const dir = path.join(base, name);
    for (const f of v.requiredFiles) {
      if (f === 'contract.d.ts') write(path.join(dir, f), `// ${name} ${f}\n`);
      else write(path.join(dir, f), f.endsWith('.json') ? '{}\n' : `# ${name} ${f}\n`);
    }
    for (const d of v.requiredRoleDirs) write(path.join(dir, d, '.keep'), '');
    return dir;
  };
  const makeProject = (base: string, name: string): string => {
    const dir = path.join(base, name);
    for (const face of v.surfaceFaces) write(path.join(dir, face, 'index.html'), '');
    return dir;
  };
  try {
    const pkgRoot = path.join(tmp, 'platform', 'frontend', 'components');
    const ok = makePkg(pkgRoot, 'good-pack');
    check('正例：能力包五文件+角色目录+深度封顶通过', () => {
      const errs = checkPackageShape(ok, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.length === 0, errs.join('；'));
    });

    const badFile = makePkg(pkgRoot, 'no-version');
    fs.rmSync(path.join(badFile, 'version.json'));
    check('反例：能力包缺固定文件判红', () => {
      const errs = checkPackageShape(badFile, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('缺固定文件')), '未缺固定文件');
    });

    const badRole = makePkg(pkgRoot, 'bad-role');
    write(path.join(badRole, 'utils', 'x.ts'), '');
    check('反例：包内出现封闭词表外目录（utils）判红', () => {
      const errs = checkPackageShape(badRole, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('封闭角色词表')), '未检未登记角色目录');
    });

    const deep = makePkg(pkgRoot, 'too-deep');
    write(path.join(deep, 'data', 'a', 'b', 'c.json'), '{}');
    check('反例：包内目录超过深度封顶判红', () => {
      const errs = checkPackageShape(deep, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('深度封顶')), '未检深度超限');
    });

    const projRoot = path.join(tmp, 'projects');
    const pj = makeProject(projRoot, 'good-proj');
    check('正例：项目面目录合规通过', () => {
      const errs = checkProjectSurface(pj, def, { scopeRoot: projRoot });
      assert(errs.length === 0, errs.join('；'));
    });

    const bad = makeProject(projRoot, 'bad-face');
    write(path.join(bad, 'frontend', 'utils', 'x.ts'), '');
    check('反例：项目面出现技术类型目录（utils）判红', () => {
      const errs = checkProjectSurface(bad, def, { scopeRoot: projRoot });
      assert(errs.some((e) => e.includes('面内禁止目录名')), '未检技术类型目录');
    });

    const tooDeep = makeProject(projRoot, 'deep-proj');
    write(path.join(tooDeep, 'frontend', 'a', 'b', 'c', 'd', 'x.ts'), '');
    check('反例：项目内目录超过深度封顶判红', () => {
      const errs = checkProjectSurface(tooDeep, def, { scopeRoot: projRoot });
      assert(errs.some((e) => e.includes('深度封顶')), '未检项目深度超限');
    });

    const depthBoundary = makeProject(projRoot, 'depth-boundary');
    write(path.join(depthBoundary, 'frontend', 'm', 'role', 'group', 'x.ts'), '');
    check(`正例：仓库根 ${v.depthMaxDir} 级目录/${v.depthMaxPathSegments} 段路径边界通过`, () => {
      const errs = checkProjectSurface(depthBoundary, def, { scopeRoot: projRoot });
      assert(errs.length === 0, errs.join('；'));
    });
    write(path.join(depthBoundary, 'frontend', 'm', 'role', 'group', 'leaf', 'x.ts'), '');
    check('反例：仓库根起超第 6 级目录/第 7 段路径封顶判红', () => {
      const errs = checkProjectSurface(depthBoundary, def, { scopeRoot: projRoot });
      assert(errs.some((e) => e.includes('超过仓库根深度封顶')), '未检仓库根深度封顶');
    });

    const limitPkg = makePkg(pkgRoot, 'limit-ok');
    for (let i = 0; i < v.limitMaxSourceFiles; i++) write(path.join(limitPkg, 'src', `s${i}.ts`), 'export {};\n');
    check('正例：能力包结构文件与源码数/行数达上限边界通过', () => {
      const errs = checkPackageShape(limitPkg, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.length === 0, errs.join('；'));
    });

    const tooManySrc = makePkg(pkgRoot, 'too-many-src');
    for (let i = 0; i <= v.limitMaxSourceFiles; i++) write(path.join(tooManySrc, 'src', `s${i}.ts`), 'export {};\n');
    check('反例：能力包源码文件数超限判红', () => {
      const errs = checkPackageShape(tooManySrc, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('源码文件超过粒度上限')), '未检源码文件数上限');
    });

    const tooManyFiles = makePkg(pkgRoot, 'too-many-files');
    for (let i = 0; i <= v.limitMaxFiles; i++) write(path.join(tooManyFiles, `README-extra-${i}.md`), '# extra\n');
    check('反例：能力包结构文件数超限判红', () => {
      const errs = checkPackageShape(tooManyFiles, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('结构文件超过粒度上限')), '未检文件数上限');
    });

    const longSource = makePkg(pkgRoot, 'long-source');
    write(path.join(longSource, 'src', 'big.ts'), 'x\n'.repeat(v.limitMaxSourceLines + 1));
    check('反例：单源码文件超行数上限判红', () => {
      const errs = checkPackageShape(longSource, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('单源码文件超过行数上限')), '未检单源码行数上限');
    });

    const longContract = makePkg(pkgRoot, 'long-contract');
    write(path.join(longContract, v.limitContractFile), '// c\n'.repeat(v.limitMaxContractLines + 1));
    check('反例：单契约 contract.d.ts 超行数上限判红', () => {
      const errs = checkPackageShape(longContract, def, { scopeRoot: path.join(tmp, 'platform', 'frontend') });
      assert(errs.some((e) => e.includes('单契约文件超过行数上限')), '未检单契约行数上限');
    });

    const scopeProj = makeProject(projRoot, 'source-scope');
    const longStatic = 'x\n'.repeat(v.limitMaxSourceLines + 50);
    write(path.join(scopeProj, 'frontend', 'static', 'pages.js'), longStatic);
    write(path.join(scopeProj, 'frontend', 'generated', 'bundle.js'), longStatic);
    write(path.join(scopeProj, 'frontend', 'real.ts'), 'x\n'.repeat(v.limitMaxSourceLines + 1));
    const scopePkg = makePkg(pkgRoot, 'source-scope-pkg');
    write(path.join(scopePkg, 'src', 'static', 'pages.js'), longStatic);
    write(path.join(scopePkg, 'src', 'generated', 'bundle.js'), longStatic);
    write(path.join(scopePkg, 'src', 'real.ts'), 'x\n'.repeat(v.limitMaxSourceLines + 1));
    check('反例：静态资源/生成物超长不误判，真源码超行数上限仍判红', () => {
      const projErrs = checkProjectSurface(scopeProj, def, { scopeRoot: projRoot });
      assert(projErrs.length === 1 && projErrs[0]!.includes('项目源码超过行数上限：frontend/real.ts'), `项目面判定不符：${projErrs.join('；')}`);
      const pkgErrs = checkPackageLimits(scopePkg, def);
      assert(pkgErrs.length === 1 && pkgErrs[0]!.includes('单源码文件超过行数上限：src/real.ts'), `能力包判定不符：${pkgErrs.join('；')}`);
    });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  const failed = results.filter((r) => !r.ok).length;
  console.log(`[结构判定 --self-test] ${results.length - failed}/${results.length} 通过（正例 ${results.filter((r) => r.name.startsWith('正例')).length} / 反例 ${results.filter((r) => r.name.startsWith('反例')).length}）`);
  return { passed: results.length - failed, total: results.length, failed, results };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const def = readJson<AdmissionDefinition>(DEFAULT_DEF);
  const errors = validateStructureDefinition(def);
  if (errors.length) {
    for (const e of errors) console.log(`  [红] ${e}`);
    process.exitCode = 1;
  } else {
    const r = runStructureSelfTest(def);
    process.exitCode = r.failed ? 1 : 0;
  }
  void REPO_ROOT;
}
