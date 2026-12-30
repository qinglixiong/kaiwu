/**
 * 用户可观察的验收断言。
 *
 * 约定只有一条：**测试名里包含验收条目 id**（`project-context.json` 的 `acc-*`），
 * `npm run acceptance` 按名字把结论写回该条目。加需求时在这里加对应用例；
 * 删掉功能时这些用例必须变红——这是「验收通过」唯一被允许的来源。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server.ts';

test('acc-runs：独立启动后首页与健康接口可用', async () => {
  const started = await startServer({ port: 0 });
  try {
    const base = `http://127.0.0.1:${started.port}`;
    const home = await fetch(`${base}/`);
    assert.equal(home.status, 200);
    assert.match(await home.text(), /<h1>/);
    const health = await fetch(`${base}/api/health`);
    assert.equal(health.status, 200);
    const body = await health.json() as { ok?: boolean; data?: { status?: string } };
    assert.equal(body.ok, true);
    assert.equal(body.data?.status, 'ok');
  } finally {
    await started.close();
  }
});
