import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const WORKSPACE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = path.resolve(WORKSPACE, '../..');
const SOURCE = path.join(REPO, 'projects/storefront');
const CI_TEMPLATE = path.join(WORKSPACE, 'templates/independent-product.ci.yml');

function run(cmd: string, args: string[], cwd: string, env: Record<string, string> = {}) {
  return spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, ...env }, timeout: 120000 });
}

test('独立产品 CI 设计零平台依赖（可整文件拷入独立仓库）', () => {
  const text = fs.readFileSync(CI_TEMPLATE, 'utf8');
  assert.match(text, /node build\.ts/);
  assert.match(text, /node check\.ts/);
  assert.match(text, /node --test tests\/\*\.test\.ts/);
  assert.doesNotMatch(text, /platform\/|#platform|\.\.\/\.\.\/|shell\.config|启动\.mjs|platform\.lock/);
});

test('storefront 脱离平台主仓库：独立 checkout 完成 build/check/test/start', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-autonomy-'));
  const isolated = path.join(tmp, 'storefront');
  try {
    // 完全复制到仓库外目录，路径中不含 platform/projects 父链
    fs.cpSync(SOURCE, isolated, { recursive: true, filter: (p) => !p.includes('/.data') });
    spawnSync('git', ['init', '-q'], { cwd: isolated });

    const build = run(process.execPath, ['build.ts'], isolated);
    assert.equal(build.status, 0, build.stdout + build.stderr);
    const check = run(process.execPath, ['check.ts'], isolated);
    assert.equal(check.status, 0, check.stdout + check.stderr);
    assert.match(check.stdout, /通过 5\/5 · 退出码 0/);
    const tests = run(process.execPath, ['--test', 'tests/*.test.ts'], isolated);
    assert.equal(tests.status, 0, tests.stdout + tests.stderr);

    // 真实启动独立 HTTP 服务并探测首页与商品列表接口
    const port = 53000 + Math.floor(Math.random() * 1000);
    const child = spawn(process.execPath, ['server.ts'], {
      cwd: isolated, env: { ...process.env, PORT: String(port), HOST: '127.0.0.1' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let logs = '';
    child.stdout.on('data', (d) => { logs += d; });
    child.stderr.on('data', (d) => { logs += d; });
    try {
      let healthy = false;
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/`);
          if (r.status === 200) { healthy = true; break; }
        } catch { /* 服务尚未监听 */ }
        await new Promise((r) => setTimeout(r, 200));
      }
      assert.equal(healthy, true, `独立服务未就绪：${logs}`);
      const api = await fetch(`http://127.0.0.1:${port}/api/products.list`);
      assert.equal(api.status, 401, `未登录访问商品列表应受会话守卫拦截：${logs}`);
    } finally {
      child.kill('SIGTERM');
      await new Promise((r) => child.once('exit', r));
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
