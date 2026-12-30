import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findViolations, isExempt } from '../check-source-policy.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

// 拆成两段拼接：本测试文件自身也会被扫描，不能让源码里出现行首的 CJS 导出语句
const CJS_EXPORT = ['module', 'exports'].join('.') + ' = { a: 1 };\n';

function makeRepo(): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-source-policy-'));
  const write = (rel: string, content = 'export const x = 1;\n'): void => {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  };

  write('platform/a/src/violation.js', 'export const x = 1;\n');
  write('platform/a/src/ok.ts');
  write('platform/a/dist/build-output.mjs', 'export const y = 1;\n');
  write('platform/method/pstack/skills/demo/demo.js', 'export const d = 1;\n');
  write('platform/b/src/cjs.ts', CJS_EXPORT);
  write('tooling/c/src/violation.mjs', 'export const c = 1;\n');
  write('kaiwu.ts');
  write('entry.js', 'export const e = 1;\n');
  return root;
}

test('只报第一方源码区的 JS 文件与 CJS 导出', () => {
  const root = makeRepo();
  try {
    const violations = findViolations(root);
    assert.deepEqual(
      violations.map((v) => [v.path, v.kind]),
      [
        ['entry.js', 'js-source'],
        ['platform/a/src/violation.js', 'js-source'],
        ['platform/b/src/cjs.ts', 'cjs-exports'],
        ['tooling/c/src/violation.mjs', 'js-source'],
      ],
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('生成物与第三方资产豁免', () => {
  assert.equal(isExempt('platform/a/dist/build-output.mjs'), true);
  assert.equal(isExempt('platform/method/pstack/skills/demo/demo.js'), true);
  assert.equal(isExempt('platform/a/src/violation.js'), false);
});

test('被 git 忽略的产物目录不参与判定：本机构建出来的 JS 不该把检查打红', () => {
  const root = makeRepo();
  for (const rel of ['platform/a/src/generated/client.js', 'platform/a/src/generated/nested/preview-client.js']) {
    const abs = path.join(root, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, 'export const built = 1;\n');
  }
  fs.writeFileSync(path.join(root, '.gitignore'), 'node_modules/\n# 注释\nplatform/a/src/generated/\n!keep.js\n');
  try {
    assert.deepEqual(
      findViolations(root).map((v) => v.path).filter((rel) => rel.includes('generated')),
      [],
      '被忽略目录里的构建产物必须豁免',
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('当前仓库无违规', () => {
  const violations = findViolations(REPO_ROOT);
  assert.deepEqual(violations, [], `仓库出现第一方 JS 或 CJS 导出：${JSON.stringify(violations)}`);
});
