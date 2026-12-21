/** 验收台项目测试：标准入口由本项目 out/ 产物提供（node:test，零依赖）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import server from '../server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '../out/index.html');

function call(pathname) {
  return new Promise((resolve) => {
    const chunks = [];
    const res = {
      status: 0,
      headers: {},
      writeHead(status, headers = {}) { this.status = status; this.headers = headers; },
      end(body = '') { chunks.push(String(body)); resolve({ status: this.status, headers: this.headers, body: chunks.join('') }); },
    };
    Promise.resolve(server.handler({ method: 'GET', url: pathname, headers: {} }, res, { pathname })).catch((e) => {
      resolve({ status: 500, body: String(e?.message) });
    });
  });
}

test('验收台产物存在且由派生项目入口提供', async () => {
  assert.ok(fs.existsSync(htmlPath), '派生项目产物应由地基生成器构建入库');
  const r = await call('/');
  assert.equal(r.status, 200);
  assert.ok(r.headers['content-type'].includes('text/html'));
  assert.ok(r.body.length > 100000, '应为完整单文件验收台');
  assert.ok(r.body.includes('<!doctype html') || r.body.includes('<!DOCTYPE html'));
  assert.ok(r.body.includes('"slices"'), '导航由导航片契约驱动');
  const ids = [...r.body.matchAll(/c-[0-9a-f]{10}/g)].map((m) => m[0]);
  assert.ok(ids.length > 0, '入口应引用至少一个分片');
  const chunk = await call(`/chunks/${ids[0]}.js`);
  assert.equal(chunk.status, 200);
  assert.ok(chunk.headers['content-type'].includes('javascript'));
  assert.ok(chunk.body.includes('__KAIWU_CHUNKS__'), '分片应为可执行加载脚本');
});

test('非入口子路径与越级路径返回 404', async () => {
  assert.equal((await call('/not-a-page')).status, 404);
  assert.equal((await call('/chunks/../index.html')).status, 404);
  assert.equal((await call('/../package.json')).status, 404);
});
