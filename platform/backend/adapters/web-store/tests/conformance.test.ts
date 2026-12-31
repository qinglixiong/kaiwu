import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createWebStorageStore } from '../src/web-store.ts';
import type { WebStorageLike } from '../contract.d.ts';
import {
  runBrowserStoragePortConformance,
  STORAGE_PORT_CONFORMANCE_SCHEMA,
  STORAGE_PORT_CONFORMANCE_VERSION,
} from '../../../../public/contracts/storage-port/src/index.ts';

/** 最小内存版 Web Storage：Node 环境下替身 window.localStorage */
function createMemoryStorage(): WebStorageLike & { size(): number } {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(key: string) {
      return map.has(key) ? (map.get(key) as string) : null;
    },
    setItem(key: string, value: string) {
      map.set(key, String(value));
    },
    removeItem(key: string) {
      map.delete(key);
    },
    size() {
      return map.size;
    },
  };
}

const HERE = path.dirname(fileURLToPath(import.meta.url));

test('web-store 用浏览器宿主环境（内存替身）通过同一份 Storage Port conformance', () => {
  const storage = createMemoryStorage();
  const report = runBrowserStoragePortConformance(
    'web-store',
    (options) => createWebStorageStore({ ...options, storage }),
    storage,
  );
  assert.equal(report.schema, STORAGE_PORT_CONFORMANCE_SCHEMA);
  assert.equal(report.suiteVersion, STORAGE_PORT_CONFORMANCE_VERSION);
  assert.equal(report.failed, 0, JSON.stringify(report.checks.filter((check) => !check.ok)));
  assert.equal(report.ok, true);
  assert.equal(report.passed, report.total);
  assert.ok(report.checks.some((check) => check.id === 'persistence'));
  assert.ok(report.checks.some((check) => check.id === 'invalid-collection'));
  // 跑完应把临时命名空间清干净，不残留键
  assert.equal(storage.size(), 0, 'conformance 结束后不应残留存储键');
});

test('web-store 的键空间按 dir 前缀隔离，且拒绝非法集合名', () => {
  const storage = createMemoryStorage();
  const a = createWebStorageStore({ dir: 'app-a', storage });
  const b = createWebStorageStore({ dir: 'app-b', storage });
  a.save('notes', { id: 'n1', title: 'a' });
  b.save('notes', { id: 'n1', title: 'b' });
  assert.equal(a.get('notes', 'n1')?.title, 'a');
  assert.equal(b.get('notes', 'n1')?.title, 'b');
  assert.equal(storage.getItem('app-a/notes') !== null, true);
  assert.equal(storage.getItem('app-b/notes') !== null, true);
  assert.throws(() => a.list('../evil'), /非法集合名/);
  assert.throws(() => a.list('Upper'), /非法集合名/);
});

test('web-store 在真实 Chrome 里通过同一份 conformance（双宿主闭环）', async (t) => {
  const esbuild = await import('esbuild').catch(() => null);
  if (!esbuild) {
    t.skip('未安装 esbuild，跳过浏览器宿主验收');
    return;
  }
  const playwright = await import('playwright').catch(() => null);
  if (!playwright) {
    t.skip('未安装 playwright，跳过浏览器宿主验收');
    return;
  }

  const bundled = await esbuild.build({
    entryPoints: [path.join(HERE, 'browser-harness.ts')],
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: 'chrome120',
    write: false,
    logLevel: 'silent',
  });
  const code = bundled.outputFiles[0]?.text;
  assert.ok(code && code.length > 0, 'esbuild 应产出浏览器脚本');

  let browser: import('playwright').Browser | undefined;
  for (const options of [{}, { channel: 'chrome' }] as const) {
    try {
      browser = await playwright.chromium.launch(options as never);
      break;
    } catch {
      browser = undefined;
    }
  }
  if (!browser) {
    t.skip('本机没有可用的 Chromium/Chrome，浏览器宿主验收交给 CI');
    return;
  }

  // 必须有真实 origin：about:blank / data: 页面访问 localStorage 会抛 SecurityError，
  // 那样测的就不是适配器而是浏览器的安全策略。用本地临时服务器 serve 一个空页面。
  const server = createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>web-store</title></head><body></body></html>');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : 0;

  try {
    const page = await browser.newPage();
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    await page.goto(`http://127.0.0.1:${port}/`, { waitUntil: 'load' });
    await page.addScriptTag({ content: code });
    if (pageErrors.length) assert.fail('浏览器脚本报错：' + pageErrors.join(' | '));
    const report = await page.evaluate(() => (globalThis as unknown as { __KAIWU_STORAGE_REPORT__?: unknown }).__KAIWU_STORAGE_REPORT__);
    assert.ok(report, '浏览器里应产出 conformance 报告');
    const typed = report as { ok: boolean; passed: number; total: number; failed: number; checks: { id: string; ok: boolean; message?: string }[] };
    assert.equal(typed.failed, 0, JSON.stringify(typed.checks.filter((check) => !check.ok)));
    assert.equal(typed.ok, true);
    assert.equal(typed.passed, typed.total);
    assert.ok(typed.checks.length >= 10);
  } finally {
    await browser.close();
    await new Promise<void>((resolve) => { server.close(() => resolve()); server.closeAllConnections(); });
  }
});
