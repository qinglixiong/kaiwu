import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateConformanceSuite, validateCapabilityContract } from '../src/validate.ts';
import { validateSuiteAgainstContract, evaluateConformanceCase } from '../src/conformance.ts';
import { handleSlugify } from '../examples/slugify-conformance/ts/slugify.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXAMPLE_DIR = path.resolve(HERE, '../examples/slugify-conformance');
const CONTRACT_PATH = path.join(EXAMPLE_DIR, 'kaiwu.text.slugify.contract.json');
const SUITE_PATH = path.join(EXAMPLE_DIR, 'kaiwu.text.slugify.conformance.json');
const PYTHON_SCRIPT = path.join(EXAMPLE_DIR, 'py/slugify.py');

/**
 * Python 只是这一个可选跨语言样例的验证工具：
 * - 任何 Kaiwu 核心模块都不导入它，TypeScript 构建/发布也不依赖它；
 * - 本地没有 python3 时允许跳过（只给出 diagnostic）；
 * - CI 用 KAIWU_REQUIRE_PYTHON=1 强制实跑，缺失即失败。
 */
const REQUIRE_PYTHON = process.env.KAIWU_REQUIRE_PYTHON === '1';

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
}

function sha256(file: string): string {
  return createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

interface PythonProbe {
  readonly available: boolean;
  readonly version: string;
}

function probePython(): PythonProbe {
  const probe = spawnSync('python3', ['--version'], { encoding: 'utf8' });
  if (probe.error !== undefined || probe.status !== 0) return { available: false, version: '' };
  return { available: true, version: `${probe.stdout ?? ''}${probe.stderr ?? ''}`.trim() };
}

const PYTHON = probePython();

test('跨语言样例：契约与 suite 均通过 Schema 校验并互相引用一致', () => {
  const contract = validateCapabilityContract(readJson(CONTRACT_PATH));
  assert.equal(contract.ok, true, JSON.stringify(contract.diagnostics));
  const suite = validateConformanceSuite(readJson(SUITE_PATH));
  assert.equal(suite.ok, true, JSON.stringify(suite.diagnostics));

  const linked = validateSuiteAgainstContract(contract.value, suite.value);
  assert.equal(linked.ok, true, JSON.stringify(linked.diagnostics));

  const reference = contract.value.conformance[0];
  assert.equal(reference?.contentDigest, 'sha256:' + sha256(SUITE_PATH));
});

test('跨语言样例：TypeScript 实现对共享 suite 全部向量一致', () => {
  const suite = validateConformanceSuite(readJson(SUITE_PATH));
  assert.equal(suite.ok, true);

  for (const testCase of suite.value.cases) {
    const input = testCase.when.input as { text: string };
    const actual = handleSlugify(input) as unknown as Record<string, unknown>;
    const evaluation = evaluateConformanceCase(testCase, { output: actual });
    assert.equal(evaluation.ok, true, `${testCase.caseId}: ${JSON.stringify(evaluation.diagnostics)}`);
  }
});

test('跨语言样例：Python 实现与 TypeScript 实现对同一 suite 输出完全一致', async (t) => {
  if (!PYTHON.available) {
    const message = 'python3 不可用：跳过 Python 侧一致性断言（本地允许跳过，CI 使用 KAIWU_REQUIRE_PYTHON=1 强制实跑）。';
    if (REQUIRE_PYTHON) assert.fail(message);
    t.diagnostic(message);
    return;
  }
  assert.match(PYTHON.version, /^Python 3\./, `Python 版本必须为 3.x，实际为 ${PYTHON.version}`);

  const contract = validateCapabilityContract(readJson(CONTRACT_PATH));
  const suite = validateConformanceSuite(readJson(SUITE_PATH));
  assert.equal(contract.ok, true);
  assert.equal(suite.ok, true);

  let executed = 0;
  for (const testCase of suite.value.cases) {
    const input = testCase.when.input as { text: string };
    const expected = handleSlugify(input) as unknown as Record<string, unknown>;

    const run = spawnSync('python3', [PYTHON_SCRIPT], {
      input: JSON.stringify(input),
      encoding: 'utf8',
    });
    assert.equal(run.status, 0, `${testCase.caseId}: python3 退出码 ${run.status} ${run.stderr}`);
    const actual = JSON.parse(run.stdout) as Record<string, unknown>;

    const evaluation = evaluateConformanceCase(testCase, { output: actual });
    assert.equal(evaluation.ok, true, `${testCase.caseId}: ${JSON.stringify(evaluation.diagnostics)}`);
    assert.deepEqual(actual, expected, testCase.caseId);
    executed += 1;
  }

  assert.equal(executed, suite.value.cases.length);
  console.log(`[cross-language] ${PYTHON.version} · 跨语言向量 ${executed}/${suite.value.cases.length} TS≡Python`);
});
