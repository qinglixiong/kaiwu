/** 应用形态组合守卫：渲染时机 × 框架的每个组合四个维度都落在登记表里，错配必须当场抛错。 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { APP_SHAPES, assertAppShape, availableAppShapes, resolveAppShape, type AppShape } from '../index.ts';
import { RENDERERS } from '../../renderers/index.ts';
import { RENDER_MODES } from '../../render-modes/index.ts';
import { CLIENT_RUNTIMES } from '../../clients/index.ts';
import { HOST_RUNTIMES } from '../../hosts/index.ts';
import { loadAppContext } from '../../context.ts';

test('形态组合：每一项的四个维度都在各自登记表里', () => {
  for (const declaration of Object.values(APP_SHAPES)) {
    assert.ok(RENDER_MODES[declaration.renderMode], `渲染形态 ${declaration.renderMode} 未登记`);
    assert.ok(HOST_RUNTIMES[declaration.host], `宿主 ${declaration.host} 未登记`);
    assert.ok(CLIENT_RUNTIMES[declaration.client], `客户端 ${declaration.client} 未登记`);
    assert.ok(RENDERERS[declaration.renderer], `渲染器 ${declaration.renderer} 未登记`);
  }
});

test('形态组合：每个渲染时机都有 react 与 vue 两套可用组合，默认参数兼容只传 renderMode', () => {
  assert.equal(Object.keys(APP_SHAPES).length, Object.keys(RENDER_MODES).length * 2);
  for (const mode of Object.keys(RENDER_MODES)) {
    assert.equal(resolveAppShape(mode as never).renderer.framework, 'react');
    assert.equal(resolveAppShape(mode as never, 'vue').renderer.framework, 'vue');
  }
});

test('形态组合：静态导出配非长驻宿主，其余配长驻宿主', () => {
  assert.equal(resolveAppShape('static').host.longRunning, false);
  assert.equal(resolveAppShape('static', 'vue').host.longRunning, false);
  assert.equal(resolveAppShape('ssr').host.longRunning, true);
  assert.equal(resolveAppShape('ssr', 'vue').host.longRunning, true);
});

test('形态组合：每个形态的客户端运行时与渲染框架同一家', () => {
  for (const shape of availableAppShapes()) {
    assert.equal(shape.client.framework, shape.renderer.framework);
  }
});

test('形态组合：availableAppShapes 只由已实现的位组成', () => {
  const shapes = availableAppShapes();
  assert.equal(shapes.length, Object.keys(APP_SHAPES).length);
  for (const shape of shapes) {
    assert.equal(shape.host.status, 'available');
    assert.equal(shape.client.status, 'available');
    assert.equal(shape.renderer.status, 'available');
  }
});

test('形态错配：静态形态配长驻宿主、客户端与渲染框架不同家、用保留位，都抛错', () => {
  const base = resolveAppShape('ssr');
  const wrongHost: AppShape = { ...base, renderMode: 'static', host: HOST_RUNTIMES['node-http'] as AppShape['host'] };
  assert.throws(() => assertAppShape(wrongHost), /非长驻宿主/);

  const wrongFramework: AppShape = { ...base, client: CLIENT_RUNTIMES.vue as AppShape['client'], renderer: RENDERERS.react as AppShape['renderer'] };
  assert.throws(() => assertAppShape(wrongFramework), /不是同一家/);

  const fakeReservedRenderer = { ...(RENDERERS.vue as NonNullable<typeof RENDERERS.vue>), status: 'reserved' as const };
  const reservedShape: AppShape = { ...resolveAppShape('ssr', 'vue'), renderer: fakeReservedRenderer };
  assert.throws(() => assertAppShape(reservedShape), /保留位/);
});

test('形态错配：未登记的名字不静默降级', () => {
  assert.throws(() => resolveAppShape('stream' as never), /未知的应用形态/);
  assert.throws(() => resolveAppShape('ssr', 'svelte'), /未知的应用形态/);
});

test('装配接线：非法渲染形态在装配入口即抛错，不带着错配继续读盘', async () => {
  await assert.rejects(loadAppContext({ renderMode: 'stream' as never }), /未知的应用形态/);
  await assert.rejects(loadAppContext({ framework: 'svelte' }), /未知的应用形态/);
});
