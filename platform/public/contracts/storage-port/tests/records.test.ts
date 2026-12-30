import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertCollection, createRecordId } from '../src/records.ts';
import { assertCollection as viaSubpath } from '#kaiwu/storage-port/records';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ADAPTERS_ROOT = path.resolve(HERE, '..', '..', '..', '..', 'backend', 'adapters');

function walkTs(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTs(full));
    else if (entry.name.endsWith('.ts')) out.push(full);
  }
  return out;
}

/** 判断一条 import 目标是否横向指向了 backend/adapters 下的另一个适配器目录。 */
function isCrossAdapterImport(fromFile: string, specifier: string): boolean {
  if (!specifier.startsWith('.')) return false;
  const resolved = path.resolve(path.dirname(fromFile), specifier);
  const relative = path.relative(ADAPTERS_ROOT, resolved);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return false;
  const targetAdapter = relative.split(path.sep)[0];
  const selfAdapter = path.relative(ADAPTERS_ROOT, path.dirname(path.dirname(fromFile))).split(path.sep)[0];
  return targetAdapter !== selfAdapter;
}

test('assertCollection 放行合法集合名，拒绝非法名且保持原错误格式', () => {
  for (const ok of ['users', 'order_items', 'a-b', '1st']) assert.doesNotThrow(() => assertCollection(ok));
  for (const bad of ['Users', '_lead', '-lead', '', 'a/b', '../x', '中文']) {
    assert.throws(() => assertCollection(bad), {
      name: 'Error',
      message: '非法集合名：' + bad + '（只允许小写字母、数字、下划线、连字符）',
    });
  }
});

test('createRecordId 生成 UUID v4 且多次不重复', () => {
  const ids = new Set(Array.from({ length: 20 }, () => createRecordId()));
  assert.equal(ids.size, 20);
  for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('共享纯逻辑经 #kaiwu/storage-port 子路径映射可直接加载，且模块不含 node:* 依赖', async () => {
  assert.equal(viaSubpath, assertCollection);
  const mod = await import('#kaiwu/storage-port/records');
  assert.equal(typeof mod.createRecordId, 'function');
  const source = fs.readFileSync(path.join(HERE, '..', 'src', 'records.ts'), 'utf8');
  assert.equal(/from\s+['"]node:/.test(source), false);
});

test('后端适配器源码之间零横向 import，共享逻辑只引 #kaiwu 契约入口或包内相对路径', () => {
  const offenders: string[] = [];
  for (const file of walkTs(ADAPTERS_ROOT)) {
    if (file.includes(`${path.sep}tests${path.sep}`)) continue;
    const source = fs.readFileSync(file, 'utf8');
    for (const match of source.matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)) {
      const specifier = match[1] as string;
      if (isCrossAdapterImport(file, specifier)) offenders.push(`${path.relative(ADAPTERS_ROOT, file)} -> ${specifier}`);
    }
  }
  assert.deepEqual(offenders, []);
  // 负向自检：构造跨适配器引用必须被识别出来，证明上面的零违规不是漏判。
  const fakeFile = path.join(ADAPTERS_ROOT, 'web-store', 'src', 'web-store.ts');
  assert.equal(isCrossAdapterImport(fakeFile, '../../file-store/src/file-store.ts'), true);
});
