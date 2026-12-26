import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { run } from '../src/index.ts';
import { build } from '../build.ts';

test('自定义入口可执行', () => {
  assert.match(run(' 开物 '), /开物/);
});

test('构建生成主入口产物', async () => {
  await build();
  const code = await readFile(new URL('../dist/main.mjs', import.meta.url), 'utf8');
  assert.match(code, /run/);
});
