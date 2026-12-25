#!/usr/bin/env node
/** 工具链最小自测：复制资产、能力目录、CLI/模板，保证 M4/M5 的工具本身有回归网。 */
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const tests = [
  'tests/copy-asset.test.mjs',
  'tests/asset-catalog.test.mjs',
  'tests/kaiwu-cli.test.mjs',
  'tests/ops-snapshot.test.mjs',
  'tests/uninstall-asset.test.mjs',
];
const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', ...tests], {
  cwd: here, encoding: 'utf8', timeout: 120000,
});
const output = `${result.stdout ?? ''}${result.stderr ?? ''}`;
const pass = /# pass (\d+)/.exec(output)?.[1] ?? '?';
const fail = /# fail (\d+)/.exec(output)?.[1] ?? '?';
if (result.status !== 0) {
  console.error(`✗ 工具链自测失败（pass ${pass} / fail ${fail}）：`);
  console.error(output.trim().split('\n').slice(-25).join('\n'));
  process.exit(1);
}
console.log(`工具链自测通过：${pass} pass / ${fail} fail（copy-asset / asset-catalog / CLI 模板）`);