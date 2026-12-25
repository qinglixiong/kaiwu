import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { collectClientRuntimeFiles } from '../../../resource-engine/I02_codegen/generators/standard-client-runtime/build.mjs';

test('标准客户端运行时生成物：零 Node 内建、零框架裸导入、可直接运行', async () => {
  const files = collectClientRuntimeFiles();
  assert.ok(files.has('index.mjs'));
  assert.ok(files.has('standard.css'));
  for (const [rel, content] of files) {
    if (!rel.endsWith('.mjs')) continue;
    assert.ok(!/from\s+['"]node:|require\(['"]node:/.test(content), `${rel} 不得依赖 node: 内建`);
    assert.ok(!/from\s+['"](react|vue|preact|svelte|@angular|lit|jquery)['"]/.test(content), `${rel} 不得直连框架包`);
    assert.ok(!/from\s+['"]#a0\d['"]/.test(content), `${rel} 不得残留工作区别名`);
  }
  const css = files.get('standard.css');
  assert.ok(css.includes('--') && css.includes('.button'), '标准样式应包含 A10 令牌与组件外观');

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-std-runtime-'));
  try {
    for (const [rel, content] of files) {
      const abs = path.join(dir, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, content);
    }
    const mod = await import(pathToFileURL(path.join(dir, 'index.mjs')).href);
    assert.equal(mod.STANDARD_COMPONENT_NAMES.length, 15);
    assert.equal(typeof mod.mountStandard, 'function');
    assert.equal(typeof mod.hydrateStandard, 'function');
    assert.equal(typeof mod.createStandardReactBindings, 'function');
    assert.equal(typeof mod.createStandardVueBindings, 'function');
    assert.equal(typeof mod.defineStandardElement, 'function');
    const html = mod.renderStandardToString('button', { props: {}, content: '纯静态按钮' });
    assert.ok(html.includes('纯静态按钮'));
    const tabs = mod.renderStandardToString('tabs', { props: { tabs: [{ id: 'a', label: 'A', panel: '面板A' }, { id: 'b', label: 'B', panel: '面板B' }], value: 'b' } });
    assert.ok(tabs.includes('面板B') && tabs.includes('aria-selected="true"'));
    const ctrl = mod.createStandardController('button', { onClick: () => {} });
    ctrl.dispatch({ type: 'button.activate' });
    ctrl.destroy();

    const page = mod.renderStaticPage({ component: 'button', props: {}, content: '静态页' });
    assert.ok(page.startsWith('<!doctype html>') && page.includes('静态页'));
    const cloud = mod.createCloudFunctionHandler({ renderHtml: () => page });
    const res = await cloud({ path: '/' });
    assert.equal(res.statusCode, 200);
    assert.ok(res.body.includes('静态页'));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
