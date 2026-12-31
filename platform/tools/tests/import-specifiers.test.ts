import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  findKaiwuAliasForTarget,
  listImportRefs,
  matchImportMap,
  readPackageImports,
  resolveImportTarget,
} from '../import-specifiers.ts';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

test('只提取真实 import/export/require，不吃字符串、模板与注释里的假 import', () => {
  const source = [
    '// import { fake } from "./comment.ts"',
    '/* export { x } from "./block.ts" */',
    'const s = "export * from \'../${v}\'";',
    'const t = `export * from "../${v}"`;',
    'import { a } from "./real.ts";',
    'import type {',
    '  B,',
    '} from "./types.ts";',
    'export { c } from "../other/mod.ts";',
    'export * from "./barrel.ts";',
    'import "./side-effect.ts";',
    'const dyn = import("./dyn.ts");',
    'const req = require.resolve("./req.cjs");',
  ].join('\n');
  const refs = listImportRefs(source);
  const specs = refs.map((r) => r.specifier);
  assert.deepEqual(specs, [
    './real.ts',
    './types.ts',
    '../other/mod.ts',
    './barrel.ts',
    './side-effect.ts',
    './dyn.ts',
    './req.cjs',
  ]);
  assert.equal(refs[0]?.line, 5);
  assert.equal(refs[5]?.kind, 'dynamic');
  assert.equal(refs[6]?.kind, 'require');
});

test('matchImportMap 支持精确键与通配键，且不在键前后多吞字符', () => {
  const imports = { '#a/b': './x/b.ts', '#pkg/*': './x/pkg/*.ts' };
  assert.equal(matchImportMap('#a/b', imports), './x/b.ts');
  assert.equal(matchImportMap('#pkg/sub/mod', imports), './x/pkg/sub/mod.ts');
  assert.equal(matchImportMap('#pkgx/sub', imports), undefined);
});

test('resolveImportTarget 与 findKaiwuAliasForTarget 在临时仓库互逆', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-imp-'));
  try {
    fs.mkdirSync(path.join(root, 'platform/public/contracts/shared/src'), { recursive: true });
    fs.writeFileSync(
      path.join(root, 'package.json'),
      JSON.stringify({ imports: { '#kaiwu/shared/*': './platform/public/contracts/shared/src/*.ts' } }),
    );
    fs.writeFileSync(path.join(root, 'platform/public/contracts/shared/src/freeze.ts'), 'export const f = 1;\n');
    const imports = readPackageImports(root);
    const resolved = resolveImportTarget(
      'platform/public/contracts/demo/src/a.ts',
      '../../shared/src/freeze.ts',
      imports,
      root,
    );
    assert.equal(resolved, 'platform/public/contracts/shared/src/freeze.ts');
    assert.equal(findKaiwuAliasForTarget(resolved as string, imports), '#kaiwu/shared/freeze');
    assert.equal(resolveImportTarget('a.ts', '#kaiwu/shared/freeze', imports, root), resolved);
    assert.equal(resolveImportTarget('a.ts', '#kaiwu/shared/missing', imports, root), undefined);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('真实仓库 package.json imports 能反查出契约跨包常用别名', () => {
  const imports = readPackageImports(REPO_ROOT);
  assert.equal(findKaiwuAliasForTarget('platform/public/contracts/shared/src/freeze.ts', imports), '#kaiwu/shared/freeze');
});
