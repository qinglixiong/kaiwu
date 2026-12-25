#!/usr/bin/env node
/**
 * 项目形态分轨判定（定义式，零依赖纯 ESM）：词表与目录集合全部派生自 准入定义.json。
 *
 * 旧形态 = 存在 project.json（按 准入定义.json 登记的历史入口文件），保留既有门禁全部校验强度；
 * 新形态 = 存在 package.json 且 frontend/backend/contracts 三者齐备、无 project.json，
 *          项目顶层、源码面与声明集判定以 准入定义.json 为准。
 *
 * 口径唯一源：platform/governance/standards/准入定义.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import type { AdmissionDefinition } from './准入类型.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_DEF = path.resolve(HERE, '../../../governance/standards/准入定义.json');

export function loadAdmissionDef(defPath = DEFAULT_DEF): AdmissionDefinition {
  return JSON.parse(fs.readFileSync(defPath, 'utf8')) as AdmissionDefinition;
}

const isDir = (p: string): boolean => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isFile = (p: string): boolean => { try { return fs.statSync(p).isFile(); } catch { return false; } };

/** 形态判定：legacy | new | unknown；词表派生自 准入定义.json。 */
export function projectForm(dir: string, def: AdmissionDefinition = loadAdmissionDef()): 'legacy' | 'new' | 'unknown' {
  const top = def.project.topLevelDirs;
  if (isFile(path.join(dir, 'project.json'))) return 'legacy';
  if (top.allowedEntryFiles.includes('package.json')
    && isFile(path.join(dir, 'package.json'))
    && top.required.every((d) => isDir(path.join(dir, d)))) return 'new';
  return 'unknown';
}

/** 枚举仓库 projects/ 下的项目目录。 */
export function projectDirs(repoRoot: string): string[] {
  const dir = path.join(repoRoot, 'projects');
  if (!isDir(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith('.'))
    .map((e) => path.join(dir, e.name))
    .sort();
}

/** 新形态源码面目录：准入定义.json structure.projectSurface.faces（frontend/backend）。 */
export function newFormSourceFaces(def: AdmissionDefinition = loadAdmissionDef()): string[] {
  return def.structure.projectSurface.faces;
}

/** 新形态生成物/非源码分区：准入定义.json dataDirs + 项目自带 build.ts 的 dist 产物目录。 */
export function newFormGeneratedDirs(def: AdmissionDefinition = loadAdmissionDef()): Set<string> {
  return new Set([...def.project.topLevelDirs.dataDirs, 'dist', 'node_modules', '.git', 'tests', 'docs', 'out', 'assets']);
}

/** 新形态业务源码扩展名：准入定义.json structure.limits.sourceExtensions（排除 .d.ts 声明）。 */
export function newFormSourceExtensions(def: AdmissionDefinition = loadAdmissionDef()): string[] {
  return def.structure.limits.sourceExtensions;
}

function walk(dir: string, skipDirs: Set<string>, out: string[] = []): string[] {
  if (!isDir(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (skipDirs.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, skipDirs, out);
    else out.push(p);
  }
  return out;
}

/**
 * 新形态业务源码：frontend/ 与 backend/ 面内、排除生成物/数据分区与声明文件。
 * 顶层入口文件（server.ts / build.ts / check.ts 等）由 newFormEntryFiles 单独枚举。
 */
export function newFormSourceFiles(projectDir: string, def: AdmissionDefinition = loadAdmissionDef()): string[] {
  const skip = newFormGeneratedDirs(def);
  const exts = newFormSourceExtensions(def);
  const files: string[] = [];
  for (const face of newFormSourceFaces(def)) {
    for (const f of walk(path.join(projectDir, face), skip)) {
      if (exts.some((ext) => f.endsWith(ext)) && !f.endsWith('.d.ts')) files.push(f);
    }
  }
  return files.sort();
}

/** 新形态顶层登记入口文件（准入定义.json allowedEntryFiles 中实际存在的文件）。 */
export function newFormEntryFiles(projectDir: string, def: AdmissionDefinition = loadAdmissionDef()): string[] {
  return def.project.topLevelDirs.allowedEntryFiles
    .map((name) => path.join(projectDir, name))
    .filter(isFile);
}

/** 并行施工 §五：旧形态派生产物 out/ 与 HEAD 一致才允许在并行分支保留至治理合并时统一重生成。 */
export function legacyOutDirMatchesHead(projectDir: string, repoRoot: string): boolean {
  const outRel = path.relative(repoRoot, path.join(projectDir, 'out')).split(path.sep).join('/');
  if (!fs.existsSync(path.join(projectDir, 'out'))) return false;
  return spawnSync('git', ['diff', '--quiet', 'HEAD', '--', outRel], { cwd: repoRoot }).status === 0
    && spawnSync('git', ['ls-files', '--others', '--exclude-standard', '--', outRel], { cwd: repoRoot, encoding: 'utf8' }).stdout.trim() === '';
}

/** 旧形态业务源码范围（原样保留既有门禁口径）：server.ts + shared/** + modules/**。 */
export function legacySourceFiles(projectDir: string, def: AdmissionDefinition = loadAdmissionDef()): string[] {
  const skip = new Set(['node_modules', '.git', 'out', 'data', 'docs', 'tests', 'assets']);
  const files: string[] = [];
  const server = path.join(projectDir, 'server.ts');
  if (isFile(server)) files.push(server);
  for (const sub of ['shared', 'modules']) {
    for (const f of walk(path.join(projectDir, sub), skip)) {
      if (def.structure.limits.sourceExtensions.some((ext) => f.endsWith(ext)) || f.endsWith('.mjs')) files.push(f);
    }
  }
  return files.sort();
}
