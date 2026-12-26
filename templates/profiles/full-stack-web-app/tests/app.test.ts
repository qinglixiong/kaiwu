import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { formatGreeting } from '../src/shared.ts';
import { build } from '../build.ts';

test('共享规则生成问候语', () => {
  assert.equal(formatGreeting(' 开物 '), '你好，开物');
  assert.equal(formatGreeting('   '), '你好，访客');
});

test('客户端与页面产物生成', async () => {
  await build();
  const app = await readFile(new URL('../dist/app.mjs', import.meta.url), 'utf8');
  assert.match(app, /from '\.\/shared\.mjs'/);
  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  assert.match(html, /app\.mjs/);
});
