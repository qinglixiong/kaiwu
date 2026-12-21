/** 验收台项目测试：标准入口由本项目 out/ 产物提供（node:test，零依赖）。 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import server from '../server.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const htmlPath = path.resolve(here, '../out/index.html');

function call(pathname, method = 'GET') {
  return new Promise((resolve) => {
    const chunks = [];
    const res = {
      status: 0,
      headers: {},
      writeHead(status, headers = {}) { this.status = status; this.headers = headers; },
      end(body = '') { chunks.push(String(body)); resolve({ status: this.status, headers: this.headers, body: chunks.join('') }); },
    };
    Promise.resolve(server.handler({ method, url: pathname, headers: {} }, res, { pathname })).catch((e) => {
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

test('内容所有权清晰：目录树只映射元数据，文档树拥有 Markdown 正文，其他文件正文不进产物', () => {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const m = html.match(/window\.__CONSOLE__=(\{[\s\S]*?\});<\/script>/);
  assert.ok(m, '产物应含 __CONSOLE__ 数据块');
  const data = JSON.parse(m[1]);
  const dir = data.slices.find((s) => s.id === 'directory');
  const docs = data.slices.find((s) => s.id === 'docs');
  assert.equal(dir.metadataOnly, true, '目录树必须是 metadataOnly 结构映射片');
  assert.ok(!docs.metadataOnly, '文档树必须拥有并加载文档正文');
  const kinds = new Map();
  for (const s of data.slices) for (const n of s.nodes) if (!kinds.has(n.p)) kinds.set(n.p, n.k);
  const keys = Object.keys(data.content || {});
  assert.ok(keys.length > 0, '应存在内容表');
  const nonDoc = keys.filter((p) => kinds.get(p) !== 'doc' && kinds.get(p) !== 'view');
  assert.deepEqual(nonDoc, [], '除 Markdown 文档与生成视图外，不得把其他文件正文写入内容表');
  const docKeys = keys.filter((p) => kinds.get(p) === 'doc');
  assert.ok(docKeys.length > 0, '文档树应拥有至少一个 Markdown 文档正文');
  assert.ok(docKeys.every((p) => docs.nodes.some((n) => n.p === p && n.d === 0)), '文档正文键必须属于文档树节点');
  assert.ok(Object.keys(data.content).every((p) => !p.includes('/out/')), '运行态/产物目录不得进入内容表');
});

test('非入口子路径与越级路径返回 404，旧默认页面路径跳回站点入口', async () => {
  assert.equal((await call('/not-a-page')).status, 404);
  assert.equal((await call('/chunks/../index.html')).status, 404);
  assert.equal((await call('/../package.json')).status, 404);
  const legacy = await call('/business/governance/console');
  assert.equal(legacy.status, 302);
  assert.equal(legacy.headers.location, '/console/');
  assert.equal((await call('/', 'POST')).status, 405);
  const head = await call('/', 'HEAD');
  assert.equal(head.status, 200);
  assert.equal(head.body, '');
});

test('派生站点在项目内声明 modules/derived 导航模块', () => {
  const manifest = JSON.parse(fs.readFileSync(path.resolve(here, '../project.json'), 'utf8'));
  assert.ok(manifest.derived && !('primary' in manifest.derived) && !('slices' in manifest.derived));
  const mods = fs.readdirSync(path.resolve(here, '../modules/derived')).filter((f) => fs.statSync(path.resolve(here, '../modules/derived', f)).isDirectory());
  assert.equal(mods.length, 6);
  for (const id of mods) {
    const mm = JSON.parse(fs.readFileSync(path.resolve(here, '../modules/derived', id, 'module.json'), 'utf8'));
    assert.equal(mm.id, id);
    assert.ok(mm.title && mm.hint && mm.provider && Number.isFinite(mm.order));
  }
});
