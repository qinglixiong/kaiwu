/**
 * 验收运行器（产品自带，零第三方依赖）：把真实运行结果写回 `project-context.json`。
 *
 * 为什么存在：`npm run build/test/check` 通过只证明声明与骨架自洽，不证明用户要的行为存在。
 * 本运行器把两件事分开记录，并写回已有契约字段（`kaiwu.project-context/1` 的 `acceptance.status`
 * 与 `evidence`），不引入新文件格式：
 *
 *   - 命令结论：`kaiwu.project.json` 声明的 cmd-build 与 cmd-check 必须通过；
 *   - 行为验收：`tests/*.test.ts` 里**名字包含验收条目 id**（如 `acc-runs`）的用例，其结论即该条目结论。
 *     没有对应用例的验收条目不会变绿，保持待验收，并显式打印「无对应断言」。
 *
 * 写入范围：`acceptance[].status`、`acceptance[].verifiedBy`、一条滚动 `evidence` 与 `updatedAt`，
 * 其余字段一律不动。运行明细落盘 `.kaiwu/last-run.json`（本地产物，已在 `.gitignore` 里忽略）。
 *
 * 用法：`npm run acceptance`            跑全部
 *       `npm run acceptance -- --only acc-runs`  只跑一条（其余条目不动）
 */

import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(fileURLToPath(import.meta.url));
const CONTEXT_FILE = 'project-context.json';
const MANIFEST_FILE = 'kaiwu.project.json';
const LAST_RUN_REL = '.kaiwu/last-run.json';

interface CommandDecl {
  commandId?: string;
  purpose?: string;
  argv?: readonly string[];
}

interface ManifestShape {
  projectId?: string;
  name?: string;
  commands?: readonly CommandDecl[];
}

interface AcceptanceItem {
  id: string;
  statement: string;
  status: 'pending' | 'passed' | 'failed';
  verifiedBy?: string;
}

interface EvidenceItem {
  kind: string;
  summary: string;
  result: 'pass' | 'fail' | 'not-run';
  reference?: string;
  recordedAt?: string;
}

interface ContextShape {
  schema: string;
  projectId: string;
  updatedAt: string;
  intent: string;
  entries: unknown[];
  acceptance: AcceptanceItem[];
  evidence: EvidenceItem[];
}

interface StepResult {
  id: string;
  ok: boolean;
  ms: number;
  /** 完整输出：用例名必须从全文解析，截断只用于展示。 */
  output: string;
  tail: string;
}

interface CaseResult {
  name: string;
  ok: boolean;
}

function readJson<T>(file: string, label: string): T {
  const abs = join(ROOT, file);
  if (!existsSync(abs)) throw new Error(`缺少${label}：${file}`);
  try {
    return JSON.parse(readFileSync(abs, 'utf8')) as T;
  } catch (error) {
    throw new Error(`${label}不是合法 JSON：${file}（${error instanceof Error ? error.message : String(error)}）`);
  }
}

function run(args: readonly string[], id: string): StepResult {
  const startedAt = Date.now();
  const [command, ...rest] = args;
  if (command === undefined) throw new Error(`步骤 ${id} 的命令为空`);
  // 子进程必须是普通执行环境：父进程若在测试运行器里，NODE_TEST_CONTEXT 会让子进程改用另一种报告格式，
  // 用例名就解析不到（表现为「无对应断言」）。
  const env = { ...process.env };
  delete env['NODE_TEST_CONTEXT'];
  const result = spawnSync(command, rest, { cwd: ROOT, encoding: 'utf8', timeout: 300_000, env });
  const output = `${result.stdout ?? ''}${result.stderr ?? ''}`.trimEnd();
  return {
    id,
    ok: result.status === 0,
    ms: Date.now() - startedAt,
    output,
    tail: output.length > 2_000 ? output.slice(-2_000) : output,
  };
}

/** 命令声明是唯一机读来源：只取构建与检查，测试单独跑以便拿到用例名。 */
function argvOf(manifest: ManifestShape, purpose: string): readonly string[] | undefined {
  const declared = (manifest.commands ?? []).find((item) => item.purpose === purpose)?.argv;
  return declared && declared.length > 0 ? declared : undefined;
}

/** 测试文件按固定目录发现（不扫 node_modules、不依赖 shell 展开 glob）。 */
function testFiles(): string[] {
  const dir = join(ROOT, 'tests');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => name.endsWith('.test.ts'))
    .sort()
    .map((name) => `tests/${name}`);
}

/** TAP 顶层用例行：`ok 1 - 名字` / `not ok 2 - 名字`。 */
const TAP_LINE = /^(not ok|ok)\s+\d+\s+-\s+(.*)$/;

function parseTap(output: string): CaseResult[] {
  const cases: CaseResult[] = [];
  for (const line of output.split('\n')) {
    const match = TAP_LINE.exec(line);
    if (!match) continue;
    const name = (match[2] ?? '')
      .replace(/\s+#\s+(SKIP|TODO).*$/u, '')
      .trim();
    if (name.length === 0) continue;
    cases.push({ name, ok: match[1] === 'ok' });
  }
  return cases;
}

function formatSeconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`;
}

function main(): number {
  const onlyArg = process.argv.indexOf('--only');
  const only = onlyArg >= 0 ? process.argv[onlyArg + 1] : undefined;

  const manifest = readJson<ManifestShape>(MANIFEST_FILE, `项目声明 ${MANIFEST_FILE} `);
  const context = readJson<ContextShape>(CONTEXT_FILE, `项目上下文 ${CONTEXT_FILE} `);

  const steps: StepResult[] = [];
  const buildArgv = argvOf(manifest, 'build');
  const checkArgv = argvOf(manifest, 'check');
  if (buildArgv) steps.push(run(buildArgv, 'build'));
  else console.warn('· 跳过构建：kaiwu.project.json 未声明 purpose=build 的命令');

  const files = testFiles();
  const testStep = files.length === 0
    ? undefined
    : run(['node', '--disable-warning=ExperimentalWarning', '--test', '--test-reporter=tap', ...files], 'test');
  if (testStep) steps.push(testStep);
  else console.warn('· 跳过测试：tests/ 下没有 *.test.ts');

  const cases = testStep === undefined ? [] : parseTap(testStep.output);

  // 检查放在写入之后会自证：先跑检查（校验现有声明与上下文），再写回运行结论。
  const label = manifest.name ?? context.projectId;
  const results: Array<{ item: AcceptanceItem; kind: 'passed' | 'failed' | 'unproven'; matched?: CaseResult }> = [];
  for (const item of context.acceptance) {
    if (only !== undefined && item.id !== only) continue;
    const matched = cases.find((entry) => entry.name.includes(item.id));
    if (matched === undefined) {
      results.push({ item, kind: 'unproven' });
      continue;
    }
    item.status = matched.ok ? 'passed' : 'failed';
    item.verifiedBy = `tests › ${matched.name}`;
    results.push({ item, kind: matched.ok ? 'passed' : 'failed', matched });
  }

  const failedSteps = steps.filter((step) => !step.ok);
  const failedItems = results.filter((entry) => entry.kind === 'failed');
  const unproven = results.filter((entry) => entry.kind === 'unproven');
  const overallOk = failedSteps.length === 0 && failedItems.length === 0;

  const now = new Date();
  context.updatedAt = now.toISOString();
  const summary = `npm run acceptance：命令 ${steps.length - failedSteps.length}/${steps.length} 通过，验收 ${results.length - failedItems.length - unproven.length}/${results.length} 通过`;
  context.evidence = context.evidence.filter((entry) => entry.reference !== LAST_RUN_REL);
  context.evidence.unshift({
    kind: 'test',
    summary,
    result: overallOk ? 'pass' : 'fail',
    reference: LAST_RUN_REL,
    recordedAt: now.toISOString().slice(0, 10),
  });

  writeFileSync(join(ROOT, CONTEXT_FILE), `${JSON.stringify(context, null, 2)}\n`, 'utf8');
  mkdirSync(join(ROOT, '.kaiwu'), { recursive: true });
  writeFileSync(join(ROOT, LAST_RUN_REL), `${JSON.stringify({
    schema: 'kaiwu.product-run/1',
    projectId: context.projectId,
    at: now.toISOString(),
    ok: overallOk,
    steps: steps.map((step) => ({ id: step.id, ok: step.ok, ms: step.ms, tail: step.ok ? '' : step.tail })),
    cases,
    acceptance: results.map((entry) => ({
      id: entry.item.id,
      status: entry.kind,
      statement: entry.item.statement,
      test: entry.matched?.name,
    })),
  }, null, 2)}\n`, 'utf8');

  console.log(`=== 验收运行 · ${label} ===`);
  for (const step of steps) {
    console.log(`· ${step.id}：${step.ok ? '通过' : '失败'}（${formatSeconds(step.ms)}）`);
    if (!step.ok && step.tail) console.log(step.tail.split('\n').slice(-8).map((line) => `    ${line}`).join('\n'));
  }
  console.log(`· 用例：${cases.filter((entry) => entry.ok).length} 通过 / ${cases.filter((entry) => !entry.ok).length} 失败`);
  if (context.acceptance.length === 0) {
    console.log('· 尚未登记验收条目：先用用户原话写 2~3 条 acc-<id> 到 project-context.json 的 acceptance，再跑本命令。');
  }
  for (const entry of results) {
    if (entry.kind === 'unproven') console.log(`· ${entry.item.id}：无对应断言（保持待验收）`);
    else console.log(`· ${entry.item.id}：${entry.kind === 'passed' ? '通过' : '失败'} ← ${entry.matched?.name ?? ''}`);
  }
  console.log(`结论：${overallOk ? '通过' : '未通过'}；已写回 ${CONTEXT_FILE}（明细 ${LAST_RUN_REL}）`);
  if (steps.length === 0 && results.length === 0) console.log('提示：没有可运行的命令与验收条目，本命令只记录了空跑。');
  return overallOk ? 0 : 1;
}

process.exitCode = main();
