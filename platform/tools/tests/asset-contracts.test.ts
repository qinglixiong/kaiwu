/**
 * 资产契约套件：所有资产共用同一条契约，一条测试覆盖全部资产。
 *
 * 以前每个资产各自带一份 tests/uninstall.test.ts（21 份同构副本，且新增资产时经常忘了复制，
 * 实际只有 21 个资产有、40 个资产里 19 个没有）。这里把契约提到一处，资产清单自己发现：
 *   1. 出处与版本：.capability.json 的 source 指向真实目录、version 与 version.json 一致、标记为可移除；
 *   2. 可移除：整包拷到临时目录再删掉，不留下任何残留；
 *   3. 依赖登记：源码里引用另一个资产（`#kaiwu/<x>` 或相对路径），使用方 manifest.dependencies 必须登记；
 *   4. 依赖闭包：manifest.dependencyClosure.files 与 src 下真实文件一致，不允许出现第二套键。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const REPO_ROOT = path.resolve(import.meta.dirname, '../../..');
const PLATFORM_ROOT = path.join(REPO_ROOT, 'platform');

interface Asset {
  readonly capability: string;
  readonly dir: string;
}

function listFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(abs));
    else out.push(abs);
  }
  return out;
}

function readJson(file: string): Record<string, unknown> {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
}

function discoverAssets(): Asset[] {
  const assets: Asset[] = [];
  for (const bucket of ['frontend', 'backend', 'public']) {
    const root = path.join(PLATFORM_ROOT, bucket);
    for (const manifest of listFiles(root).filter((file) => file.endsWith('/manifest.json'))) {
      const parsed = readJson(manifest);
      const capability = parsed.capability;
      if (typeof capability !== 'string') continue;
      assets.push({ capability, dir: path.dirname(manifest) });
    }
  }
  return assets.sort((a, b) => a.capability.localeCompare(b.capability));
}

const ASSETS = discoverAssets();
const BY_DIR = new Map(ASSETS.map((asset) => [asset.dir, asset.capability]));
const rel = (abs: string): string => path.relative(REPO_ROOT, abs).split(path.sep).join('/');

function ownerOf(target: string): string | undefined {
  for (const [dir, capability] of BY_DIR) {
    if (target === dir || target.startsWith(`${dir}/`)) return capability;
  }
  return undefined;
}

const SPECIFIER = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g;

function sourceFiles(asset: Asset): string[] {
  return listFiles(path.join(asset.dir, 'src')).concat(
    listFiles(path.join(asset.dir, 'tests')).filter((file) => file.endsWith('.ts')),
  ).filter((file) => file.endsWith('.ts'));
}

function referencedCapabilities(asset: Asset): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of sourceFiles(asset)) {
    const text = fs.readFileSync(file, 'utf8');
    for (const match of text.matchAll(SPECIFIER)) {
      const specifier = match[1] ?? '';
      let target: string | undefined;
      if (specifier.startsWith('#kaiwu/')) {
        target = ASSETS.find((candidate) => candidate.capability === specifier.split('/')[1])?.dir;
      } else if (specifier.startsWith('.')) {
        target = path.resolve(path.dirname(file), specifier);
      }
      if (target === undefined) continue;
      const capability = ownerOf(target);
      if (capability !== undefined && capability !== asset.capability && !found.has(capability)) {
        found.set(capability, rel(file));
      }
    }
  }
  return found;
}

test('资产清单可被发现，且每个资产都有出处与版本声明', () => {
  assert.ok(ASSETS.length >= 30, `资产数量异常：${ASSETS.length}`);
  for (const asset of ASSETS) {
    const descriptorPath = path.join(asset.dir, '.capability.json');
    assert.ok(fs.existsSync(descriptorPath), `${asset.capability} 缺少 .capability.json`);
    const descriptor = readJson(descriptorPath);
    assert.equal(descriptor.source, rel(asset.dir), `${asset.capability} 的出处路径与真实目录不一致`);
    const versionPath = path.join(asset.dir, 'version.json');
    assert.ok(fs.existsSync(versionPath), `${asset.capability} 缺少 version.json`);
    assert.equal(descriptor.version, readJson(versionPath).version, `${asset.capability} 的版本与 version.json 不一致`);
    assert.equal(descriptor.removable, true, `${asset.capability} 未声明为可移除资产`);
  }
});

test('资产整包拷走再删除不留残留', () => {
  for (const asset of ASSETS) {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), `kaiwu-uninstall-${asset.capability}-`));
    const target = path.join(tmp, 'assets', asset.capability);
    try {
      for (const abs of listFiles(asset.dir)) {
        if (path.basename(abs) === '.provenance.json') continue;
        const dest = path.join(target, path.relative(asset.dir, abs));
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(abs, dest);
      }
      assert.ok(listFiles(target).length > 0, `${asset.capability} 拷贝后为空`);
      fs.rmSync(target, { recursive: true, force: true });
      assert.deepEqual(fs.readdirSync(path.join(tmp, 'assets')), [], `${asset.capability} 删除后仍有残留`);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
});

test('跨资产引用都在使用方的 manifest.dependencies 里登记', () => {
  const violations: string[] = [];
  for (const asset of ASSETS) {
    const declared = new Set(Array.isArray(readJson(path.join(asset.dir, 'manifest.json')).dependencies)
      ? (readJson(path.join(asset.dir, 'manifest.json')).dependencies as string[])
      : []);
    for (const [capability, file] of referencedCapabilities(asset)) {
      if (!declared.has(capability)) violations.push(`${asset.capability} 引用了 ${capability} 但未登记（${file}）`);
    }
    for (const capability of declared) {
      assert.ok(BY_DIR.size > 0);
      assert.ok(
        ASSETS.some((candidate) => candidate.capability === capability),
        `${asset.capability} 声明了不存在的依赖：${capability}`,
      );
    }
  }
  assert.deepEqual(violations, [], `依赖声明缺失：\n${violations.join('\n')}`);
});

test('依赖闭包声明与 src 真实文件一致，且只有一套键', () => {
  const problems: string[] = [];
  for (const asset of ASSETS) {
    const closure = readJson(path.join(asset.dir, 'manifest.json')).dependencyClosure;
    if (closure === undefined) continue;
    const record = closure as Record<string, unknown>;
    const extraKeys = Object.keys(record).filter((key) => !['policy', 'runtime', 'files'].includes(key));
    if (extraKeys.length > 0) problems.push(`${asset.capability} 依赖闭包含多余键：${extraKeys.join('/')}`);
    const files = record.files;
    if (!Array.isArray(files) || files.length === 0) {
      problems.push(`${asset.capability} 依赖闭包没有列出文件`);
      continue;
    }
    for (const entry of files as string[]) {
      if (!fs.existsSync(path.resolve(asset.dir, entry))) problems.push(`${asset.capability} 依赖闭包指向不存在的文件：${entry}`);
    }
    const srcDir = path.join(asset.dir, 'src');
    if (!fs.existsSync(srcDir)) continue;
    const actual = listFiles(srcDir)
      .map((abs) => path.relative(asset.dir, abs).split(path.sep).join('/'))
      .filter((entry) => /\.(ts|tsx|css|json)$/.test(entry));
    const declared = new Set((files as string[]).filter((entry) => !entry.startsWith('..')));
    for (const entry of actual) {
      if (!declared.has(entry)) problems.push(`${asset.capability} 的 src 文件未进依赖闭包：${entry}`);
    }
  }
  assert.deepEqual(problems, [], `依赖闭包与真实源码不一致：\n${problems.join('\n')}`);
});
