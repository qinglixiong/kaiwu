import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectContractClosure, listKaiwuSpecifiers } from '../../../../tools/platform-deps.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CONTRACTS_ROOT = path.resolve(HERE, '..', '..');
const REPO_ROOT = path.resolve(CONTRACTS_ROOT, '../../..');

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** 按 Node package.json#imports 规则（精确键优先，其次单 `*` 通配）把 `#kaiwu/...` 映射为仓库内相对路径。 */
function resolveViaRootImports(specifier: string, imports: Record<string, string>): string | undefined {
  const direct = imports[specifier];
  if (typeof direct === 'string') return direct;
  for (const [key, target] of Object.entries(imports)) {
    const star = key.indexOf('*');
    if (star === -1 || typeof target !== 'string') continue;
    const prefix = key.slice(0, star);
    const suffix = key.slice(star + 1);
    if (specifier.startsWith(prefix) && specifier.endsWith(suffix) && specifier.length >= prefix.length + suffix.length) {
      return target.replace('*', specifier.slice(prefix.length, specifier.length - suffix.length));
    }
  }
  return undefined;
}

test('契约源码之间零跨包裸相对 import，一律经 #kaiwu/<包>/<子路径> 声明依赖', () => {
  const violations: string[] = [];
  const pattern = /(?:from|import)\s*\(?\s*['"](\.[^'"]+)['"]/g;
  for (const pkg of fs.readdirSync(CONTRACTS_ROOT)) {
    const srcDir = path.join(CONTRACTS_ROOT, pkg, 'src');
    if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) continue;
    for (const file of listTsFiles(srcDir)) {
      const code = fs.readFileSync(file, 'utf8');
      for (const match of code.matchAll(pattern)) {
        const target = path.resolve(path.dirname(file), match[1] as string);
        const rel = path.relative(CONTRACTS_ROOT, target);
        if (rel.startsWith('..') || path.isAbsolute(rel)) continue;
        if (rel.split(path.sep)[0] !== pkg) {
          violations.push(`${path.relative(REPO_ROOT, file)} -> ${match[1]}`);
        }
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('契约源码引用的 #kaiwu 契约入口均被仓库根 imports 覆盖且映射到真实存在的文件', () => {
  const rootPkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8')) as {
    imports?: Record<string, string>;
  };
  const imports = rootPkg.imports ?? {};
  const broken: string[] = [];
  for (const pkg of fs.readdirSync(CONTRACTS_ROOT)) {
    const srcDir = path.join(CONTRACTS_ROOT, pkg, 'src');
    if (!fs.existsSync(srcDir) || !fs.statSync(srcDir).isDirectory()) continue;
    for (const file of listTsFiles(srcDir)) {
      for (const specifier of listKaiwuSpecifiers(fs.readFileSync(file, 'utf8'))) {
        const name = specifier.slice('#kaiwu/'.length).split('/')[0] as string;
        if (!fs.existsSync(path.join(CONTRACTS_ROOT, name))) continue; // 前端资产等非契约入口
        const mapped = resolveViaRootImports(specifier, imports);
        if (!mapped || !fs.existsSync(path.resolve(REPO_ROOT, mapped))) {
          broken.push(`${path.relative(REPO_ROOT, file)}: ${specifier} -> ${mapped ?? '未映射'}`);
        }
      }
    }
  }
  assert.deepEqual(broken, []);
});

test('契约包与后端适配器目录不自带 package.json，避免截断对产品根 #kaiwu imports 的向上查找', () => {
  const roots = [CONTRACTS_ROOT, path.resolve(REPO_ROOT, 'platform', 'backend', 'adapters')];
  const found: string[] = [];
  for (const root of roots) {
    if (!fs.existsSync(root)) continue;
    for (const entry of fs.readdirSync(root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const pkgJson = path.join(root, entry.name, 'package.json');
      if (fs.existsSync(pkgJson)) found.push(pkgJson);
    }
  }
  assert.deepEqual(found, []);
});

test('collectContractClosure 从真实契约源码算出传递闭包，依赖先于本体', () => {
  const closure = collectContractClosure(['deployment'], (name) => {
    const dir = path.join(CONTRACTS_ROOT, name);
    return fs.existsSync(path.join(dir, 'src')) ? dir : undefined;
  });
  for (const expected of ['deployment', 'shared', 'host-capability', 'project-model', 'execution-evidence']) {
    assert.ok(closure.includes(expected), `闭包缺少 ${expected}：${closure.join(', ')}`);
  }
  assert.ok(closure.indexOf('shared') < closure.indexOf('deployment'));
  assert.ok(closure.indexOf('host-capability') < closure.indexOf('deployment'));
});
