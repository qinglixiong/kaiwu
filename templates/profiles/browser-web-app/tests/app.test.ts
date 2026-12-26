import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { addItem, createInitialState } from '../src/model.ts';
import { build } from '../build.ts';

test('视图模型支持新增且忽略空白输入', () => {
  const initial = createInitialState();
  assert.equal(initial.items.length, 0);
  assert.equal(addItem(initial, '   '), initial);
  const next = addItem(initial, ' 首项 ');
  assert.equal(next.items[0]?.title, '首项');
  assert.equal(initial.items.length, 0);
});

test('浏览器产物生成并重写模块说明符', async () => {
  await build();
  const app = await readFile(new URL('../dist/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /from '\.\/model\.mjs'/);
});
