import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from '../build.ts';
import { handle } from '../src/worker.ts';

test('Worker /health 返回 JSON', async () => {
  const response = await handle(new Request('https://example.test/health'), { APP_NAME: 'demo' });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, name: 'demo' });
});

test('Worker 未知路径返回 404', async () => {
  const response = await handle(new Request('https://example.test/missing'));
  assert.equal(response.status, 404);
});

test('Worker 产物生成', async () => {
  await build();
  const code = await readFile(new URL('../dist/worker.mjs', import.meta.url), 'utf8');
  assert.match(code, /export default/);
});
