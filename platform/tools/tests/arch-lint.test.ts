/** arch-lint 根因检查器测试：/correct 原则——每条规则必须用真实犯过的错或真实违规样本证明会失败，且不误伤合法写法。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { main, runArchLint } from '../arch-lint.ts';
import type { ArchLintReport, LintDiagnostic } from '../arch-lint.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');
const ARCH_LINT_PATH = path.join(ROOT, 'platform/tools/arch-lint.ts');

const BASE_IMPORTS: Record<string, string> = {
  '#kaiwu/shared/*': './platform/public/contracts/shared/src/*.ts',
  '#kaiwu/renderers': './platform/app/renderers/index.ts',
  '#kaiwu/button': './platform/frontend/components/button/index.ts',
};

function writeRepoFile(repoRoot: string, relFile: string, content: string): string {
  const abs = path.join(repoRoot, relFile);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, content, 'utf8');
  return abs;
}

function makeFixtureRepo(t: TestContext, imports: Record<string, string> = BASE_IMPORTS): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-arch-lint-'));
  t.after(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });
  writeRepoFile(
    dir,
    'package.json',
    JSON.stringify({ name: 'fixture', private: true, type: 'module', imports }, null, 2) + '\n',
  );
  writeRepoFile(dir, 'platform/public/contracts/shared/src/freeze.ts', 'export const deepFreeze = <T>(value: T): T => value;\n');
  return dir;
}

function codes(report: ArchLintReport, code: string): LintDiagnostic[] {
  return report.diagnostics.filter((d) => d.code === code);
}

test('ARCH-013 真实历史错例（commit 646b2002 删除行）：深链 ../../shared/src/freeze.ts 报违规并给出 #kaiwu 替代', (t) => {
  const repo = makeFixtureRepo(t);
  const parseRel = 'platform/public/contracts/capability-contract/src/parse.ts';
  // 646b2002 diff 中被删除的原行：
  writeRepoFile(repo, parseRel, "import { deepFreeze } from '../../shared/src/freeze.ts';\nexport const frozen = deepFreeze({ a: 1 });\n");

  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-013');
  assert.equal(hits.length, 1, `应报 1 条 ARCH-013，实际：${JSON.stringify(report.diagnostics)}`);
  const diag = hits[0]!;
  assert.equal(diag.file, parseRel);
  assert.equal(diag.line, 1);
  assert.match(diag.requiredFix, /#kaiwu\/shared\/freeze/);
  assert.match(diag.requiredFix, /import \.\.\. from '#kaiwu\/shared\/freeze'/);
  assert.equal(diag.reference, 'implementation-rules.md 规则 1/7 与根 AGENTS.md 契约硬边界');
  assert.ok(diag.rootCause.length > 0 && diag.acceptance.length > 0);

  // 修复为 646b2002 引入的公开别名后：ARCH-013 与 ARCH-002 均为 0（合法契约跨包 #kaiwu 不误伤）
  writeRepoFile(repo, parseRel, "import { deepFreeze } from '#kaiwu/shared/freeze';\nexport const frozen = deepFreeze({ a: 1 });\n");
  const fixed = runArchLint({ repoRoot: repo });
  assert.deepEqual(codes(fixed, 'ARCH-013'), []);
  assert.deepEqual(codes(fixed, 'ARCH-002'), []);
});

test('ARCH-013 边界：公开 index.ts/contract.d.ts、包内相对路径不报；无别名目标给出公开入口指引', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'platform/public/contracts/shared/src/index.ts', 'export { deepFreeze } from \'./freeze.ts\';\n');
  writeRepoFile(repo, 'platform/public/contracts/shared/src/contract.d.ts', 'export declare const x: number;\n');
  writeRepoFile(repo, 'platform/public/contracts/shared/src/internal-util.ts', 'export const util = 1;\n');
  writeRepoFile(
    repo,
    'platform/public/contracts/other/src/ok.ts',
    [
      "import { deepFreeze } from '../../shared/src/index.ts';",
      "import type { x } from '../../shared/src/contract.d.ts';",
      "import { deepFreeze as samePkg } from '../src/sibling.ts';",
      'void deepFreeze; void x; void samePkg;',
    ].join('\n') + '\n',
  );
  writeRepoFile(repo, 'platform/public/contracts/shared/src/sibling.ts', 'export const sibling = 2;\n');
  assert.deepEqual(codes(runArchLint({ repoRoot: repo }), 'ARCH-013'), []);

  writeRepoFile(repo, 'platform/public/contracts/unmapped/src/internal-util.ts', 'export const util = 1;\n');
  writeRepoFile(
    repo,
    'platform/public/contracts/other/src/bad-internal.ts',
    "import { util } from '../../unmapped/src/internal-util.ts';\nexport const v = util;\n",
  );
  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-013');
  assert.equal(hits.length, 1);
  assert.match(hits[0]!.requiredFix, /尚无公开 #kaiwu 别名映射/);
  assert.match(hits[0]!.requiredFix, /index\.ts\/contract\.d\.ts/);
});

test('ARCH-013 支持 --files 子集扫描时仍按真实包位置判定跨包', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'platform/public/contracts/shared/src/sibling.ts', 'export const sibling = 1;\n');
  const parseRel = 'platform/public/contracts/capability-contract/src/deep.ts';
  writeRepoFile(repo, parseRel, "import { sibling } from '../../shared/src/sibling.ts';\nexport const s = sibling;\n");
  // 只扫无关文件时不报；扫到该文件时报
  const unrelated = runArchLint({ repoRoot: repo, files: ['platform/public/contracts/shared/src/freeze.ts'] });
  assert.deepEqual(codes(unrelated, 'ARCH-013'), []);
  const scoped = runArchLint({ repoRoot: repo, files: [parseRel] });
  assert.equal(codes(scoped, 'ARCH-013').length, 1);
});

test('ARCH-002：契约引用适配器或消费侧（相对/#kaiwu 别名）报错；契约间 #kaiwu 与 tests 引用适配器不报', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'platform/backend/adapters/sqlite-store/src/sqlite-store.ts', 'export const store = 1;\n');
  writeRepoFile(repo, 'platform/app/renderers/index.ts', 'export const renderers = {};\n');
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/src/a.ts',
    "import { store } from '../../../backend/adapters/sqlite-store/src/sqlite-store.ts';\nexport const a = store;\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/src/b.ts',
    "import { renderers } from '#kaiwu/renderers';\nexport const b = renderers;\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/src/c.ts',
    "import { button } from '#kaiwu/button';\nexport const c = button;\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/src/ok.ts',
    "import { deepFreeze } from '#kaiwu/shared/freeze';\nexport const ok = deepFreeze({});\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/tests/conformance.test.ts',
    "import { store } from '../../../backend/adapters/sqlite-store/src/sqlite-store.ts';\nvoid store;\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/foo/tests/helpers.ts',
    "import { store } from '../../backend/adapters/sqlite-store/src/sqlite-store.ts';\nvoid store;\n",
  );

  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-002');
  assert.deepEqual(
    hits.map((d) => d.file).sort(),
    ['platform/public/contracts/foo/src/a.ts', 'platform/public/contracts/foo/src/b.ts', 'platform/public/contracts/foo/src/c.ts'].sort(),
  );
  for (const hit of hits) assert.equal(hit.reference, 'implementation-rules.md 规则 2');
});

test('ARCH-004：默认只扫 project-model/src/core，拦 node:fs 等内置模块，不误伤 src/node 与非 core 目录', (t) => {
  const repo = makeFixtureRepo(t);
  const coreDir = 'platform/public/contracts/project-model/src/core';
  writeRepoFile(
    repo,
    `${coreDir}/bad.ts`,
    "import { readFileSync } from 'node:fs';\nimport crypto from 'node:crypto';\nexport const load = () => readFileSync('x') + crypto;\n",
  );
  writeRepoFile(repo, `${coreDir}/clean.ts`, 'export const pure = (n: number): number => n + 1;\n');
  writeRepoFile(
    repo,
    'platform/public/contracts/project-model/src/node/loader.ts',
    "import { readFileSync } from 'node:fs';\nexport const read = (p: string) => readFileSync(p, 'utf8');\n",
  );
  writeRepoFile(
    repo,
    'platform/public/contracts/deployment/src/digest.ts',
    "import { createHash } from 'node:crypto';\nexport const digest = (s: string) => createHash('sha256').update(s).digest('hex');\n",
  );

  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-004');
  assert.equal(hits.length, 2);
  assert.ok(hits.every((d) => d.file === `${coreDir}/bad.ts`));
  assert.ok(hits.some((d) => d.problem.includes('node:fs')));
  assert.ok(hits.every((d) => d.requiredFix.includes('src/node/') && d.requiredFix.includes('runtime-agnostic')));

  // --core-dir / coreDirs 替换默认扫描根
  writeRepoFile(repo, 'custom-core/mod.ts', "import fs from 'fs';\nexport const f = fs;\n");
  const custom = runArchLint({ repoRoot: repo, coreDirs: ['custom-core'] });
  const customHits = codes(custom, 'ARCH-004');
  assert.equal(customHits.length, 1);
  assert.equal(customHits[0]!.file, 'custom-core/mod.ts');
});

test('DEP-014：未登记 #kaiwu/* 报违规并列出已登记示例；已登记的通配与精确键不报', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(
    repo,
    'platform/tools/consumer.ts',
    "import { a } from '#kaiwu/not-mapped/thing';\nimport { b } from '#kaiwu/shared/freeze';\nvoid a; void b;\n",
  );
  writeRepoFile(
    repo,
    'platform/app/renderer-consumer.ts',
    "import { renderers } from '#kaiwu/renderers';\nexport const r = renderers;\n",
  );
  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'DEP-014');
  assert.equal(hits.length, 1);
  assert.equal(hits[0]!.file, 'platform/tools/consumer.ts');
  assert.equal(hits[0]!.line, 1);
  assert.match(hits[0]!.requiredFix, /package\.json/);
  assert.equal(hits[0]!.reference, 'package.json imports');
});

test('DATA-009：仅当显式 drop YYYY-MM 早于当前月份时报；注释原文扫描、无 drop 或未来月份不误报', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(
    repo,
    'platform/app/compat.ts',
    [
      '// Compatib' + 'ility (2025-01): old client; drop 2025-06',
      '/*',
      ' * Migr' + 'ation (2024-03): legacy payload; drop <2025-03>',
      ' * Compatib' + 'ility (2024-01): no drop date long-term promise',
      ' * Compatib' + 'ility (2025-01): future migration; drop 2025-09',
      ' */',
      'export const shim = 1;',
    ].join('\n') + '\n',
  );

  const expired = runArchLint({ repoRoot: repo, at: '2025-07' });
  const hits = codes(expired, 'DATA-009');
  assert.equal(hits.length, 2, `应检出 2 条过期标记：${JSON.stringify(hits)}`);
  assert.deepEqual(hits.map((d) => d.line), [1, 3]);
  assert.ok(hits.every((d) => d.reference === 'implementation-rules.md 规则 9' && d.requiredFix.includes('不能默默改期')));

  const equalMonth = runArchLint({ repoRoot: repo, at: '2025-06' });
  assert.deepEqual(codes(equalMonth, 'DATA-009').map((d) => d.line), [3]);

  const beforeBoth = runArchLint({ repoRoot: repo, at: '2025-02' });
  assert.deepEqual(codes(beforeBoth, 'DATA-009'), []);

  assert.throws(() => runArchLint({ repoRoot: repo, at: '2025-13' }), /YYYY-MM/);
});

test('CLI 参数错误与 main 直接调用退出码：未知参数、--at 格式错、--files 不存在均返回 2', () => {
  assert.equal(main(['--at', '2025-13'], ROOT), 2);
  assert.equal(main(['--at', 'bad'], ROOT), 2);
  assert.equal(main(['--unknown-flag'], ROOT), 2);
  assert.equal(main(['--files', 'definitely-not-existing-arch-lint.ts'], ROOT), 2);
});

test('真实仓库基线回归：全量 0 违规，耗时 < 5000ms，结果确定性排序', (t) => {
  const report = runArchLint({ repoRoot: ROOT });
  assert.deepEqual(report.diagnostics, []);
  assert.equal(report.ok, true);
  assert.equal(report.schema, 'kaiwu.arch-lint/1');
  assert.ok(report.scannedFiles > 500, `预期扫描数百个第一方 .ts 文件，实际 ${report.scannedFiles}`);
  assert.ok(report.durationMs < 5000, `全量耗时 ${report.durationMs}ms 超出 5000ms 上限`);
  t.diagnostic(`全量实测：scannedFiles=${report.scannedFiles}, durationMs=${report.durationMs}`);

  // --files 空数组扫描 0 个文件也通过
  const empty = runArchLint({ repoRoot: ROOT, files: [] });
  assert.equal(empty.ok, true);
  assert.equal(empty.scannedFiles, 0);
});

test('CLI 子进程：--json 纯净可 JSON.parse 且 0 违规；--at bad / --files 不存在退出码 2；--help 退出码 0', () => {
  const okRun = spawnSync(process.execPath, [ARCH_LINT_PATH, '--json', '--at', '2025-07'], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(okRun.status, 0, `stderr: ${okRun.stderr}`);
  const parsed = JSON.parse(okRun.stdout) as { schema: string; ok: boolean; scannedFiles: number; diagnostics: unknown[] };
  assert.equal(parsed.schema, 'kaiwu.arch-lint/1');
  assert.equal(parsed.ok, true);
  assert.deepEqual(parsed.diagnostics, []);

  const badAt = spawnSync(process.execPath, [ARCH_LINT_PATH, '--at', 'bad'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(badAt.status, 2);
  const badFile = spawnSync(process.execPath, [ARCH_LINT_PATH, '--files', 'no-such.ts'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(badFile.status, 2);
  const help = spawnSync(process.execPath, [ARCH_LINT_PATH, '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /ARCH-013/);
});

test('CLI 子进程在 fixture 违规仓库：输出规定人类可读字段格式且退出码 1', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(
    repo,
    'platform/public/contracts/capability-contract/src/parse.ts',
    "import { deepFreeze } from '../../shared/src/freeze.ts';\nexport const frozen = deepFreeze({});\n",
  );
  const run = spawnSync(process.execPath, [ARCH_LINT_PATH, '--at', '2025-07'], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(run.status, 1, `stdout: ${run.stdout} stderr: ${run.stderr}`);
  assert.match(run.stdout, /^ERROR: ARCH-013$/m);
  assert.match(run.stdout, /Location: platform\/public\/contracts\/capability-contract\/src\/parse\.ts:1/);
  assert.match(run.stdout, /Problem: .+/);
  assert.match(run.stdout, /Root cause: .+/);
  assert.match(run.stdout, /Required fix: .*#kaiwu\/shared\/freeze/);
  assert.match(run.stdout, /Acceptance: 1\) /);
  assert.match(run.stdout, /Reference: /);
});

test('--base 增量模式：只扫 diff/未提交改动的 .ts；改动仅非 .ts 时 0 违规通过', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, '.gitignore', 'node_modules/\n');
  const git = (args: string[]): string => {
    const r = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')} failed: ${r.stderr}`);
    return r.stdout;
  };
  git(['init', '-q']);
  git(['config', 'user.email', 'arch-lint-test@example.com']);
  git(['config', 'user.name', 'arch-lint-test']);
  git(['add', '.']);
  git(['commit', '-qm', 'init']);
  const baseCommit = git(['rev-parse', 'HEAD']).trim();

  // 改动只有 README.md，没有 .ts 改动 → 0 违规通过
  writeRepoFile(repo, 'README.md', 'only docs changed\n');
  git(['add', 'README.md']);
  const docsOnly = main(['--base', baseCommit, '--json'], repo);
  assert.equal(docsOnly, 0);

  // 新增未跟踪违规 .ts 文件 → --base 扫出 ARCH-013
  writeRepoFile(
    repo,
    'platform/public/contracts/capability-contract/src/new-deep.ts',
    "import { deepFreeze } from '../../shared/src/freeze.ts';\nexport const v = deepFreeze(1);\n",
  );
  const withTs = spawnSync(process.execPath, [ARCH_LINT_PATH, '--base', baseCommit, '--json'], {
    cwd: repo,
    encoding: 'utf8',
    timeout: 20000,
  });
  assert.equal(withTs.status, 1, `stderr: ${withTs.stderr}`);
  const parsed = JSON.parse(withTs.stdout) as { ok: boolean; scannedFiles: number; diagnostics: { code: string }[] };
  assert.equal(parsed.ok, false);
  assert.equal(parsed.scannedFiles, 1);
  assert.deepEqual(parsed.diagnostics.map((d) => d.code), ['ARCH-013']);

  const badBase = main(['--base', 'no-such-ref-000'], repo);
  assert.equal(badBase, 2);
});

test('TEST-ENTRY-001 真实历史错例：仓库曾靠 npm test 跑全仓，第三个入口一出现就报违规', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'package.json', JSON.stringify({
    name: 'fixture', private: true, type: 'module', imports: BASE_IMPORTS,
    scripts: { 'test:scope': 'node platform/tools/test-scope.ts --run', 'test:one': 'node --test', 'test': 'node --test platform' },
  }, null, 2) + '\n');

  const hits = codes(runArchLint({ repoRoot: repo }), 'TEST-ENTRY-001');
  assert.ok(hits.length >= 1, `应报至少 1 条 TEST-ENTRY-001，实际：${JSON.stringify(hits)}`);
  assert.ok(hits.some((hit) => hit.problem.includes('scripts.test')), hits.map((h) => h.problem).join(' | '));
  assert.match(hits[0]!.requiredFix, /test:scope/);
  assert.match(hits[0]!.requiredFix, /test:one/);
});

test('TEST-ENTRY-001 通配与目录树跑法同样报违规（换名字装回来的全仓入口）', (t) => {
  const glob = makeFixtureRepo(t);
  writeRepoFile(glob, 'package.json', JSON.stringify({
    name: 'fixture', private: true, type: 'module', imports: BASE_IMPORTS,
    scripts: { 'test:all': 'node --test "platform/**/*.test.ts"' },
  }, null, 2) + '\n');
  const globHits = codes(runArchLint({ repoRoot: glob }), 'TEST-ENTRY-001');
  assert.ok(globHits.some((hit) => hit.problem.includes('通配')), JSON.stringify(globHits));

  const dir = makeFixtureRepo(t);
  writeRepoFile(dir, 'package.json', JSON.stringify({
    name: 'fixture', private: true, type: 'module', imports: BASE_IMPORTS,
    scripts: { 'test:full': 'node --import ./platform/app/test-setup.ts --test platform' },
  }, null, 2) + '\n');
  const dirHits = codes(runArchLint({ repoRoot: dir }), 'TEST-ENTRY-001');
  assert.ok(dirHits.some((hit) => hit.problem.includes('目录树')), JSON.stringify(dirHits));
});

test('TEST-ENTRY-001 选测工具自己开全量开关也算把入口装回来', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'package.json', JSON.stringify({
    name: 'fixture', private: true, type: 'module', imports: BASE_IMPORTS,
    scripts: { 'test:scope': 'node platform/tools/test-scope.ts --run', 'test:one': 'node --test' },
  }, null, 2) + '\n');
  writeRepoFile(repo, 'platform/tools/test-scope.ts', "const argv = process.argv.slice(2);\nif (argv.includes('--all')) runEverything();\n");
  const hits = codes(runArchLint({ repoRoot: repo }), 'TEST-ENTRY-001');
  assert.equal(hits.length, 1, JSON.stringify(hits));
  assert.equal(hits[0]!.file, 'platform/tools/test-scope.ts');
  assert.equal(hits[0]!.line, 2, '定位到加开关的那一行');
});

test('TEST-ENTRY-001 不误伤：只有 test:scope 与 test:one 的仓库零违规', (t) => {
  const repo = makeFixtureRepo(t);
  writeRepoFile(repo, 'package.json', JSON.stringify({
    name: 'fixture', private: true, type: 'module', imports: BASE_IMPORTS,
    scripts: {
      'test:scope': 'node platform/tools/test-scope.ts --run',
      'test:one': 'node --import ./platform/app/test-setup.ts --test',
      dev: 'node --watch platform/app/dev-entry.ts',
    },
  }, null, 2) + '\n');
  assert.deepEqual(codes(runArchLint({ repoRoot: repo }), 'TEST-ENTRY-001'), []);
});

test('TEST-ENTRY-001 现状合法：本仓库没有任何全仓测试入口', () => {
  const hits = codes(runArchLint({ repoRoot: ROOT }), 'TEST-ENTRY-001');
  assert.deepEqual(hits, [], `仓库里不该存在全仓入口：${JSON.stringify(hits)}`);
});

test('ARCH-021：资产模块 import 具体资产或写死样式路径必报；走投影的写法不误伤', (t) => {
  const repo = makeFixtureRepo(t);
  // 真实会犯的错：想给资产页加一个「直接引某个组件」的快捷入口，顺手写死了它的样式 URL。
  writeRepoFile(
    repo,
    'platform/modules/assets/bad.ts',
    [
      "import { Button } from '../../../frontend/components/button/index.ts';",
      "export const stylesheet = '/assets/button.css';",
      'export const entry = Button;',
    ].join('\n') + '\n',
  );
  writeRepoFile(
    repo,
    'platform/modules/assets/good.ts',
    [
      'interface Projection { readonly components: readonly { id: string }[] }',
      'export function count(ctx: { projection: Projection }): number {',
      "  return ctx.projection.components.length;",
      '}',
    ].join('\n') + '\n',
  );

  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-021');
  assert.equal(hits.length, 2, `应检出 2 条 ARCH-021：${JSON.stringify(hits)}`);
  assert.ok(hits.every((d) => d.file === 'platform/modules/assets/bad.ts'), '只该打具体资产清单的文件');
  assert.ok(hits.some((d) => d.requiredFix.includes('ctx.projection')), '修复指引要指向投影');
  assert.deepEqual(hits.map((d) => d.line).sort((a, b) => a - b), [1, 2]);
});

test('ARCH-030 容器 id 当角色分派：按字面量比较报违规，按变量做主键匹配不误伤', (t) => {
  const repo = makeFixtureRepo(t);
  const badRel = 'platform/frontend/shells/implementations/partition/src/panels.ts';
  writeRepoFile(repo, badRel, "export const isSide = (region: { id: string }): boolean => region.id === 'side';\n");
  const goodRel = 'platform/frontend/shells/implementations/partition/src/lookup.ts';
  writeRepoFile(repo, goodRel, [
    'export function findRegion(regions: { id: string }[], id: string) {',
    '  return regions.find((region) => region.id === id);',
    '}',
    '',
  ].join('\n'));

  const report = runArchLint({ repoRoot: repo });
  const hits = codes(report, 'ARCH-030');
  assert.equal(hits.length, 1, `应报 1 条 ARCH-030，实际：${JSON.stringify(report.diagnostics)}`);
  const diag = hits[0]!;
  assert.equal(diag.file, badRel);
  assert.equal(diag.line, 1);
  assert.match(diag.requiredFix, /序位/);
});
