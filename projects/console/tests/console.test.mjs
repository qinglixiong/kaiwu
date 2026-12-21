/** 验收台项目测试：标准入口由 J10 产物提供（node:test，零依赖）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import server from '../server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '../../../skeleton/J_governance/J10_console/out/index.html');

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

test('验收台产物存在且由单页入口提供', async () => {
  assert.ok(fs.existsSync(htmlPath), 'J10 验收台产物应已构建入库');
  const r = await call('/');
  assert.equal(r.status, 200);
  assert.ok(r.headers['content-type'].includes('text/html'));
  assert.ok(r.body.length > 100000, '应为完整单文件验收台');
  assert.ok(r.body.includes('<!doctype html') || r.body.includes('<!DOCTYPE html'));
});

test('非入口子路径返回 404', async () => {
  const r = await call('/not-a-page');
  assert.equal(r.status, 404);
});
