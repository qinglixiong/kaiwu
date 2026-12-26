import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatTitle } from '../src/index.ts';
import { build } from '../build.ts';

test('公开入口格式化标题', () => {
  assert.equal(formatTitle('  开物 '), '开物');
  assert.equal(formatTitle('   '), 'untitled');
});

test('产物生成并重写模块说明符', async () => {
  await build();
  const cli = await readFile(new URL('../dist/cli.mjs', import.meta.url), 'utf8');
  assert.match(cli, /from '\.\/index\.mjs'/);
});
