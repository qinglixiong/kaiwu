/** 结构位对齐守卫：凡「允许多套」的位，登记表与并列目录必须双向对齐、状态显式。 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { RENDERERS } from '../renderers/index.ts';
import { RENDER_MODES } from '../render-modes/index.ts';
import { CLIENT_RUNTIMES } from '../clients/index.ts';
import { HOST_RUNTIMES } from '../hosts/index.ts';
import { SHELL_ADAPTERS } from '../shell-adapters/index.ts';

const APP = path.resolve(import.meta.dirname, '..');
const REPO = path.resolve(APP, '../..');

function dirsOf(dir: string): string[] {
  return fs.readdirSync(path.join(APP, dir), { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== 'tests')
    .map((entry) => entry.name)
    .sort();
}

function assertAligned(dir: string, registered: readonly string[]): void {
  const dirs = dirsOf(dir);
  assert.deepEqual(dirs, [...registered].sort(), `${dir} 的目录与登记表不一致：目录 ${dirs.join(',')} / 登记 ${registered.join(',')}`);
}

test('渲染器：登记一项一个目录', () => {
  assertAligned('renderers', Object.keys(RENDERERS));
  for (const entry of Object.values(RENDERERS)) {
    assert.ok(entry.status === 'available' || entry.status === 'reserved', `渲染器 ${entry.framework} 状态必须显式`);
    assert.ok(fs.existsSync(path.join(APP, 'renderers', entry.framework, 'renderer.ts')), `渲染器 ${entry.framework} 缺 renderer.ts`);
  }
});

test('渲染形态：登记一项一个目录', () => {
  assertAligned('render-modes', Object.keys(RENDER_MODES));
});

test('客户端运行时：登记的文件路径真实存在', () => {
  assertAligned('clients', Object.keys(CLIENT_RUNTIMES));
  for (const entry of Object.values(CLIENT_RUNTIMES)) {
    for (const file of [entry.consoleEntry, entry.shellEntry, entry.previewEntry]) {
      assert.ok(fs.existsSync(path.resolve(REPO, file)), `客户端 ${entry.framework} 入口不存在：${file}`);
    }
  }
});

test('宿主运行时：登记一项一个目录，文档装配入口存在', () => {
  assertAligned('hosts', Object.keys(HOST_RUNTIMES));
  for (const entry of Object.values(HOST_RUNTIMES)) {
    assert.ok(fs.existsSync(path.join(APP, 'hosts', entry.runtime, 'index.ts')), `宿主 ${entry.runtime} 缺 index.ts`);
    assert.ok(fs.existsSync(path.resolve(REPO, entry.documentHost)), `宿主 ${entry.runtime} 的 documentHost 不存在`);
  }
});

test('外壳适配器：登记一项一个目录', () => {
  assertAligned('shell-adapters', Object.keys(SHELL_ADAPTERS));
  for (const entry of Object.values(SHELL_ADAPTERS)) {
    const file = path.join(APP, 'shell-adapters', entry.kind, 'index.ts');
    assert.ok(fs.existsSync(file), `外壳适配器 ${entry.kind} 缺 index.ts`);
    if (entry.status === 'reserved') assert.ok(entry.reservedReason, `外壳适配器 ${entry.kind} 是保留位，必须写明原因`);
  }
});

test('Vue 渲染器与客户端入口已是可用实现而非空壳抛错', async () => {
  const renderers = await import('../renderers/vue/renderer.ts');
  const { h } = await import('vue');
  const html = await renderers.vueRenderer(h('p', { class: 'kw-demo' }, 'hello vue'));
  assert.equal(html, '<p class="kw-demo">hello vue</p>');
  const appRenderer = (await import('../renderers/vue/app-renderer.ts')).vueAppRenderer;
  assert.equal(appRenderer.framework, 'vue');
  assert.equal(typeof appRenderer.layout('console').shell, 'function');
  const clients = await import('../clients/vue/app.ts');
  assert.equal(typeof clients.mountVueApp, 'function');
  assert.equal(typeof clients.mountVueShellClient, 'function');
});
