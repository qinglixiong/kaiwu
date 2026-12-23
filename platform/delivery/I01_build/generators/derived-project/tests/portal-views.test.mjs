/**
 * 派生站点视图测试：部署特性矩阵 v2 / 项目特性画像只读投影页在位、口径齐全、可复现。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getSliceProvider } from '../slices/registry.mjs';
import { loadLayerMap } from '../core/layer-map.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeletonRoot, '..');
const stdFile = path.join(skeletonRoot, 'governance/J02_docs/分层标准.md');
const layerMap = loadLayerMap({ stdFile, skeleton: skeletonRoot });
const cats = JSON.parse(
  fs.readFileSync(path.join(skeletonRoot, 'governance/J02_docs/复用类别.json'), 'utf8'),
).cats;

const ctx = { skeleton: skeletonRoot, repoRoot, stdFile, layerMap, cats };

function buildDelivery() {
  return getSliceProvider('delivery').build(ctx);
}

test('交付切片含部署矩阵与特性画像两个只读视图节点', () => {
  const slice = buildDelivery();
  const paths = slice.nodes.map((n) => n.p);
  assert.ok(paths.includes('platform/governance/J02_docs/~部署特性矩阵'));
  assert.ok(paths.includes('platform/governance/J04_skills/~项目特性画像'));
  assert.ok(slice.contents['platform/governance/J02_docs/~部署特性矩阵']);
  assert.ok(slice.contents['platform/governance/J04_skills/~项目特性画像']);
});

test('部署矩阵页投影载体形态、拓扑与适配器端口', () => {
  const slice = buildDelivery();
  const html = slice.contents['platform/governance/J02_docs/~部署特性矩阵'].html;
  for (const id of ['static', 'paas', 'vm', 'container', 'edge', 'serverless']) {
    assert.ok(html.includes(`<code>${id}</code>`), `缺载体形态 ${id}`);
  }
  for (const id of ['client-only', 'function', 'edge-function', 'full-integrated', 'full-separated']) {
    assert.ok(html.includes(`<code>${id}</code>`), `缺拓扑 ${id}`);
  }
  for (const port of ['store', 'auth', 'mail', 'objectStorage', 'event']) {
    assert.ok(html.includes(`<b>${port}</b>`), `缺适配器端口 ${port}`);
  }
});

test('特性画像页投影五形态卡片', () => {
  const slice = buildDelivery();
  const html = slice.contents['platform/governance/J04_skills/~项目特性画像'].html;
  for (const slug of ['admin ledger', 'storefront', 'ai-app', 'mobile-offline', 'first-public-project']) {
    assert.ok(html.includes(`<code>${slug}</code>`), `缺画像形态 ${slug}`);
  }
  for (const pt of ['PT-01', 'PT-02', 'PT-09', 'PT-11']) {
    assert.ok(html.includes(`<code>${pt}</code>`), `缺口径 ${pt}`);
  }
});

test('两次构建产物逐字节一致（纯函数投影）', () => {
  const a = buildDelivery();
  const b = buildDelivery();
  assert.deepEqual(
    a.contents['platform/governance/J02_docs/~部署特性矩阵'].html,
    b.contents['platform/governance/J02_docs/~部署特性矩阵'].html,
  );
  assert.deepEqual(
    a.contents['platform/governance/J04_skills/~项目特性画像'].html,
    b.contents['platform/governance/J04_skills/~项目特性画像'].html,
  );
});
