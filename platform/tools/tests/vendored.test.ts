import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { VENDORED_ROOTS, isVendored } from '../vendored.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('第三方原样资产判定：整段命中才算，前缀相似的兄弟目录不算', () => {
  assert.equal(isVendored('platform/method/pstack'), true);
  assert.equal(isVendored('platform/method/pstack/skills/x/y.ts'), true);
  assert.equal(isVendored('platform\\method\\pstack\\skills\\x.ts'), true);
  assert.equal(isVendored('platform/method/pstack-extra/x.ts'), false);
  assert.equal(isVendored('platform/method/kaiwu-mode/SKILL.md'), false);
});

test('tsconfig.json 的 exclude 覆盖全部第三方原样资产', () => {
  const tsconfig = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'tsconfig.json'), 'utf8')) as {
    exclude: string[];
  };
  for (const root of VENDORED_ROOTS) {
    assert.ok(tsconfig.exclude.includes(root), `tsconfig.json 未排除第三方原样资产 ${root}`);
  }
});

test('每个第三方原样资产真实存在且留有来源说明', () => {
  for (const root of VENDORED_ROOTS) {
    const abs = path.join(REPO_ROOT, root);
    assert.ok(fs.existsSync(abs), `声明的第三方原样资产不存在：${root}`);
    assert.ok(fs.existsSync(path.join(abs, 'UPSTREAM.md')), `${root} 缺少 UPSTREAM.md 来源说明`);
  }
});
