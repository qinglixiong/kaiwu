#!/usr/bin/env node
/** 工具链最小自测：复制资产、能力目录、CLI/模板，保证 M4/M5 的工具本身有回归网。 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tests = [
  'tests/copy-asset.test.ts',
  'tests/asset-catalog.test.ts',
  'tests/kaiwu-cli.test.ts',
  'tests/ops-snapshot.test.ts',
  'tests/uninstall-asset.test.ts',
  'tests/project-inspect.test.ts',
  'tests/check-secrets.test.ts',
  'tests/agent-session.test.ts',
  'tests/task-board.test.ts',
  'tests/frontend-token-coverage.test.ts',
  'tests/profile-registry.test.ts',
  'tests/profile-lock.test.ts',
  'tests/profile-lock-cli.test.ts',
  'tests/profile-lock-edge-cases.test.ts',
  'tests/profile-generation-baseline.test.ts',
  'tests/ai-dev-control-plane.test.ts',
];
const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', ...tests], {
  cwd: here, encoding: 'utf8', timeout: 120000,
});
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
const pass = /# pass (\d+)/.exec(output)?.[1] ?? '?';
const fail = /# fail (\d+)/.exec(output)?.[1] ?? '?';
if (result.status !== 0) {
  console.error(`✗ 工具链自测失败（pass ${pass} / fail ${fail}）：`);
  console.error(output.trim()); // 保留失败子测试与断言上下文，禁止只输出被截断的 TAP 尾部
  process.exit(1);
}
console.log(`工具链自测通过：${pass} pass / ${fail} fail（copy-asset / asset-catalog / CLI 模板）`);