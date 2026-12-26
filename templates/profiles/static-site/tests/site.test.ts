import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from '../build.ts';

test('静态站点构建产物包含页面与渐进增强脚本', async () => {
  await build();
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /{{title}}/);
  const js = await readFile(new URL('../dist/main.mjs', import.meta.url), 'utf8');
  assert.match(js, /pageReady/);
});
