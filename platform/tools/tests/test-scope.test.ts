import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { TEST_ROOTS, changedFiles, dependencyClosure, listTests, main, selectTests } from '../test-scope.ts';

function git(root: string, args: readonly string[]): string {
  const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: root, encoding: 'utf8' });
  assert.equal(result.status, 0, `git ${args.join(' ')} 失败：${result.stderr}`);
  return result.stdout.trim();
}

function writeFile(root: string, relative: string, content: string): void {
  const absolute = path.join(root, relative);
  fs.mkdirSync(path.dirname(absolute), { recursive: true });
  fs.writeFileSync(absolute, content, 'utf8');
}

function commitAll(root: string, message: string): void {
  git(root, ['add', '-A']);
  git(root, ['commit', '--allow-empty', '-m', message]);
}

function makeRepo(t: import('node:test').TestContext): string {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'kw-test-scope-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  git(root, ['init', '-b', 'main']);
  writeFile(root, 'package.json', JSON.stringify({ name: 'fixture', type: 'module' }));
  return root;
}

function captureStdout(fn: () => number): { code: number; stdout: string } {
  let stdout = '';
  const originalOut = process.stdout.write.bind(process.stdout);
  const originalErr = process.stderr.write.bind(process.stderr);
  process.stdout.write = ((chunk: string | Uint8Array): boolean => {
    stdout += typeof chunk === 'string' ? chunk : Buffer.from(chunk).toString('utf8');
    return true;
  }) as typeof process.stdout.write;
  process.stderr.write = (() => true) as typeof process.stderr.write;
  try {
    return { code: fn(), stdout };
  } finally {
    process.stdout.write = originalOut;
    process.stderr.write = originalErr;
  }
}

test('依赖闭包跟随 package.json imports 中的 # 别名（如 #kaiwu/*）', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'package.json', JSON.stringify({ name: 'fixture', type: 'module', imports: { '#test/util': './src/util.ts' } }));
  writeFile(root, 'src/util.ts', 'export const v = 1;\n');
  writeFile(root, 'src/entry.ts', "export { v } from '#test/util';\n");
  writeFile(root, 'tests/a.test.ts', "import { v } from '../src/entry.ts';\nif (v !== 1) throw new Error('bad');\n");
  commitAll(root, 'init');

  writeFile(root, 'src/util.ts', 'export const v = 2;\n');
  assert.ok(dependencyClosure('tests/a.test.ts', root).has('src/util.ts'));
  assert.deepEqual(selectTests(['src/util.ts'], root), ['tests/a.test.ts']);
  assert.deepEqual(changedFiles(undefined, root), ['src/util.ts']);
});

test('字符串、模板字符串与注释里的假 import 不进入依赖闭包', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'src/other.ts', 'export const other = 1;\n');
  writeFile(
    root,
    'src/entry.ts',
    [
      'const s = "import x from \'./other.ts\'";',
      'const t = `import \'./other.ts\'`;',
      "const u = 'export * from \"./other.ts\"';",
      '// import x from \'./other.ts\';',
      "/* import './other.ts' */",
      'export const values = [s, t, u];',
      '',
    ].join('\n'),
  );
  writeFile(root, 'tests/fake.test.ts', "import { values } from '../src/entry.ts';\nif (!values.length) throw new Error('x');\n");

  const closure = dependencyClosure('tests/fake.test.ts', root);
  assert.ok(closure.has('src/entry.ts'));
  assert.ok(!closure.has('src/other.ts'));
  assert.deepEqual(selectTests(['src/other.ts'], root), []);
});

test('非 main 分支已提交改动：changedFiles 与默认 origin/main 自动基线', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'src/util.ts', 'export const v = 1;\n');
  writeFile(root, 'tests/branch.test.ts', "import { v } from '../src/util.ts';\nif (!v) throw new Error('v');\n");
  commitAll(root, 'base');
  const mainSha = git(root, ['rev-parse', 'main']);

  git(root, ['checkout', '-b', 'feat/x']);
  writeFile(root, 'src/util.ts', 'export const v = 2;\n');
  writeFile(root, 'src/space name.ts', 'export const s = 1;\n');
  commitAll(root, 'feat commit');

  // 干净工作区下未提交范围为空，但分支相对 main 的 diff 非空，且文件名含空格不丢。
  assert.deepEqual(changedFiles(undefined, root), []);
  const branchChanged = changedFiles('main', root);
  assert.ok(branchChanged.includes('src/util.ts'));
  assert.ok(branchChanged.includes('src/space name.ts'));

  // 没有 origin/main 时回退为未提交范围；配上 refs/remotes/origin/main 后自动识别整条分支差异。
  const noRemote = JSON.parse(captureStdout(() => main(['--json'], root)).stdout) as { base: string | null; changed: string[] };
  assert.equal(noRemote.base, null);
  assert.deepEqual(noRemote.changed, []);

  git(root, ['update-ref', 'refs/remotes/origin/main', mainSha]);
  const auto = captureStdout(() => main(['--json'], root));
  assert.equal(auto.code, 0);
  const parsed = JSON.parse(auto.stdout) as { schema: string; ok: boolean; base: string | null; changed: string[]; selected: string[]; reason: string };
  assert.equal(parsed.schema, 'kaiwu.test-scope/1');
  assert.equal(parsed.base, 'origin/main');
  assert.ok(parsed.changed.includes('src/util.ts'));
  assert.deepEqual(parsed.selected, ['tests/branch.test.ts']);
  assert.equal(parsed.ok, true);
});

test('退出码语义：代码 0 测试覆盖返回 3，纯文档与无改动返回 0，--json 纯输出', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'src/util.ts', 'export const v = 1;\n');
  commitAll(root, 'base');

  // 无改动 → 0
  const none = captureStdout(() => main([], root));
  assert.equal(none.code, 0);
  assert.match(none.stdout, /没有检测到改动/);

  // 纯文档改动 → 0
  writeFile(root, 'docs/guide.mdx', '# guide\n');
  const docs = captureStdout(() => main([], root));
  assert.equal(docs.code, 0);
  assert.match(docs.stdout, /纯文档改动，无需选测/);
  fs.rmSync(path.join(root, 'docs'), { recursive: true, force: true });

  // 未被测试引用的代码改动 → 3
  writeFile(root, 'src/untested.ts', 'export const neverUsed = 42;\n');
  const untested = captureStdout(() => main([], root));
  assert.equal(untested.code, 3);
  assert.match(untested.stdout, /src\/untested\.ts/);
  assert.match(untested.stdout, /没有测试覆盖（这是未测，不是通过）/);

  const jsonRun = captureStdout(() => main(['--json'], root));
  assert.equal(jsonRun.code, 3);
  const parsed = JSON.parse(jsonRun.stdout) as { schema: string; ok: boolean; selected: string[]; changed: string[] };
  assert.equal(parsed.schema, 'kaiwu.test-scope/1');
  assert.equal(parsed.ok, false);
  assert.deepEqual(parsed.selected, []);
  assert.ok(parsed.changed.includes('src/untested.ts'));

  // 参数错误与无效基线 → 2
  assert.equal(captureStdout(() => main(['--bogus'], root)).code, 2);
  assert.equal(captureStdout(() => main(['--base'], root)).code, 2);
  assert.equal(captureStdout(() => main(['--base', 'no-such-ref-xyz'], root)).code, 2);
  assert.equal(captureStdout(() => main(['--help'], root)).code, 0);
});

test('listTests 合并 git 发现结果，覆盖 TEST_ROOTS 外目录并排除 pstack/node_modules/dist/generated', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'package.json', JSON.stringify({ name: 'fixture', type: 'module' }));
  commitAll(root, 'base');

  writeFile(root, 'brand-new-area/deep/extra.test.ts', "import test from 'node:test';\ntest('x', () => {});\n");
  writeFile(root, 'platform/tools/tests/tracked.test.ts', "import test from 'node:test';\ntest('y', () => {});\n");
  git(root, ['add', 'platform/tools/tests/tracked.test.ts']);

  writeFile(root, 'platform/method/pstack/vendor.test.ts', 'throw new Error("third party");\n');
  writeFile(root, 'node_modules/pkg/dep.test.ts', 'throw new Error("dep");\n');
  writeFile(root, 'some/dir/dist/built.test.ts', 'throw new Error("dist");\n');
  writeFile(root, 'generated/gen.test.ts', 'throw new Error("gen");\n');

  const tests = listTests(root);
  assert.ok(TEST_ROOTS.includes('platform/tools/tests'));
  assert.ok(tests.includes('brand-new-area/deep/extra.test.ts'));
  assert.ok(tests.includes('platform/tools/tests/tracked.test.ts'));
  assert.ok(!tests.some((file) => file.startsWith('platform/method/pstack/')));
  assert.ok(!tests.some((file) => file.split('/').includes('node_modules')));
  assert.ok(!tests.some((file) => file.split('/').includes('dist')));
  assert.ok(!tests.some((file) => file.split('/').includes('generated')));
  // 去重且排序
  assert.deepEqual(tests, [...new Set(tests)].sort());
});

test('selectTests 在真实仓库大图上结果与 dependencyClosure 一致且缓存幂等', () => {
  const repoRoot = path.resolve(import.meta.dirname, '../../..');
  const changed = ['platform/app/context.ts'];
  const first = selectTests(changed, repoRoot);
  assert.ok(first.length > 0, '真实仓库改动常见模块应命中测试');
  assert.deepEqual([...first].sort(), first);
  // 抽样核对：选中项闭包必须包含改动文件；未选中项闭包不得包含改动文件。
  for (const file of first.slice(0, 3)) assert.ok(dependencyClosure(file, repoRoot).has(changed[0] as string));
  const unselected = listTests(repoRoot).filter((file) => !first.includes(file));
  for (const file of unselected.slice(0, 3)) assert.ok(!dependencyClosure(file, repoRoot).has(changed[0] as string));
  // 再次调用走 stat 校验缓存，结果完全一致。
  assert.deepEqual(selectTests(changed, repoRoot), first);
});

test('--json --run 在大输出（>2MiB TAP）下不因默认 maxBuffer 误报失败，且 stdout 保持纯 JSON', (t) => {
  const root = makeRepo(t);
  writeFile(root, 'package.json', JSON.stringify({ name: 'fixture', type: 'module' }));
  writeFile(root, 'platform/app/test-setup.ts', '// fixture preload\n');
  writeFile(
    root,
    'tests/noisy.test.ts',
    "import test from 'node:test';\nimport assert from 'node:assert/strict';\ntest('noisy', () => { console.log('x'.repeat(2 * 1024 * 1024)); assert.ok(true); });\n",
  );
  writeFile(root, 'src/util.ts', 'export const v = 1;\n');
  commitAll(root, 'base');

  writeFile(root, 'src/util.ts', 'export const v = 2;\n');
  // noisy.test.ts 需要引用 util.ts 才在依赖闭包里
  writeFile(
    root,
    'tests/noisy.test.ts',
    "import test from 'node:test';\nimport { v } from '../src/util.ts';\ntest('noisy', () => { if (v !== 2) throw new Error('v'); console.log('x'.repeat(2 * 1024 * 1024)); });\n",
  );
  const result = captureStdout(() => main(['--run', '--json'], root));
  assert.equal(result.code, 0);
  const parsed = JSON.parse(result.stdout) as { ok: boolean; selected: string[]; reason: string };
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.selected, ['tests/noisy.test.ts']);
  assert.equal(parsed.reason, 'run-passed');
});
