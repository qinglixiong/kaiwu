// I03 跨层契约测试 · 容器适配器（S46）：与 native 壳同一套验收标准的可运行样例（不接生产页面）。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONTAINER_ADAPTER_CONTRACT, SHELL_CONTRACT } from '#a10';
import { createPageModel, h, validateThemeTokens, validateOverlayList } from '#a01';
import { renderVNodeToString } from '#a08';
import { createContainerBridge, ContainerAdapterError, renderShellWithPort } from '#c05';
import { createSampleContainer } from './fixtures/container-adapter-sample.mjs';
import { validate } from '../../../governance/J03_rules/门禁/lib/schema-lite.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const contractPath = path.join(skeletonRoot, 'design-system/A10_design_system/shells/contract/container-adapter.contract.json');
const REQUIREMENT_IDS = [
  'route-sync', 'focus-management', 'a11y-semantics', 'theme-token-bridge',
  'overlay-stacking', 'lifecycle-destroy', 'error-isolation',
];
const tick = () => new Promise((resolve) => setImmediate(resolve));

test('容器适配器契约唯一源：协议双向消息与 7 项必测项齐全，生产启用清单为空（仅保留类型空位）', () => {
  const disk = JSON.parse(fs.readFileSync(contractPath, 'utf8'));
  assert.deepEqual(disk, CONTAINER_ADAPTER_CONTRACT);
  assert.equal(CONTAINER_ADAPTER_CONTRACT.$schema, 'a10/container-adapter-contract@1');
  assert.match(CONTAINER_ADAPTER_CONTRACT.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(CONTAINER_ADAPTER_CONTRACT.adapterKinds, ['web-component', 'iframe']);
  assert.deepEqual(CONTAINER_ADAPTER_CONTRACT.productionEnabled, []);
  const ids = CONTAINER_ADAPTER_CONTRACT.conformance.map((c) => c.id);
  assert.deepEqual([...ids].sort(), [...REQUIREMENT_IDS].sort());
  for (const item of CONTAINER_ADAPTER_CONTRACT.conformance) {
    assert.ok(item.label && item.requirement, `一致性项 ${item.id} 缺 label/requirement`);
  }
  const p = CONTAINER_ADAPTER_CONTRACT.protocol;
  assert.equal(p.channel, 'kaiwu:shell');
  assert.equal(p.version, '1.0.0');
  assert.ok(p.hostToContainer.includes('init') && p.hostToContainer.includes('destroy'));
  assert.ok(p.containerToHost.includes('ready') && p.containerToHost.includes('route.change'));
  assert.equal(new Set([...p.hostToContainer, ...p.containerToHost]).size, p.hostToContainer.length + p.containerToHost.length);
});

test('容器适配器与 native 壳共用同一验收基线：页面模型、语义地标、主题标识与浮层槽位', () => {
  const pageModel = createPageModel({
    id: 'container-baseline', title: '容器基线', requiredSlots: ['main', 'overlay'],
    content: [h('p', { 'data-testid': 'baseline-body' }, '正文')],
    slots: { overlay: [h('div', { 'data-testid': 'baseline-overlay', role: 'dialog', 'aria-modal': 'true' }, '对话框')] },
  });
  const project = {
    id: 'demo', title: '演示项目', shell: 'console', appearance: 'standard', runtime: 'host', sections: ['business'],
    modules: [{ section: 'business', title: '业务模块', icon: 'folder', pages: [{ title: '示例页', route: '/demo/business/page', icon: 'file' }] }],
  };
  const html = renderVNodeToString(renderShellWithPort({
    platformDir: skeletonRoot, pageModel, currentProject: project, currentPage: project.modules[0].pages[0],
    mounted: [project], title: '容器基线', session: { user: { name: '管理员', username: 'admin' }, csrf: 'x' },
    profileName: 'dev', defaultShell: 'console', defaultAppearance: 'standard',
  }));
  assert.equal((html.match(/<main\b/g) || []).length, 1, 'native 壳应有唯一主内容地标');
  assert.ok(/<main\b[^>]*tabindex="-1"/.test(html), 'native 壳主内容地标应可编程聚焦');
  assert.ok(html.includes('aria-label="主导航"'), 'native 壳导航应有可读名称');
  assert.ok(html.includes('appearance="standard"') || html.includes('appearance=standard'), 'native 壳应渲染外观标识');
  assert.ok(html.includes('data-testid="baseline-overlay"'), 'native 壳应承载页面注入浮层');
});

function setupContainer(extra = {}) {
  const container = createSampleContainer({ kind: 'iframe', origin: 'https://legacy.example' });
  const events = [];
  const errors = [];
  const navigations = [];
  const overlayRequests = [];
  const bridge = createContainerBridge({
    kind: 'iframe',
    transport: container.transport,
    origin: 'https://legacy.example',
    targetOrigin: 'https://legacy.example',
    onEvent: (event, payload) => events.push({ event, payload }),
    onNavigate: (href) => navigations.push(href),
    onOverlayRequest: (payload) => overlayRequests.push(payload),
    onError: (err) => errors.push(err),
    ...extra,
  });
  return { container, bridge, events, errors, navigations, overlayRequests };
}

test('必测项 route-sync：宿主下发路由，容器路由请求只经宿主回调裁决，不自行改宿主状态', async () => {
  const { container, bridge, navigations, errors } = setupContainer();
  await tick();
  assert.equal(bridge.getState().ready, true);
  bridge.syncRoute({ href: '/demo/orders', title: '订单台账', breadcrumb: [{ label: '首页', href: '/demo' }, { label: '订单' }] });
  assert.equal(container.state.route.href, '/demo/orders');
  container.requestRoute('/demo/orders/new');
  assert.deepEqual(navigations, ['/demo/orders/new']);
  assert.equal(bridge.getState().route.href, '/demo/orders', '容器不得直接修改宿主当前路由');
  assert.deepEqual(errors, []);
  bridge.destroy();
});

test('必测项 focus-management：模态浮层内焦点陷阱循环，Escape 归还宿主焦点', async () => {
  const { container, bridge, events } = setupContainer();
  await tick();
  bridge.syncOverlays([{ id: 'dialog:new', zIndex: 20, modal: true }]);
  bridge.requestFocus({ slot: 'overlay', reason: 'dialog-open' });
  assert.equal(container.state.focus.trapped, true);
  assert.equal(container.pressTab(), 'overlay:first');
  assert.equal(container.pressTab(), 'overlay:last');
  assert.equal(container.pressTab(), 'overlay:first', 'Tab 必须在浮层内循环');
  assert.equal(container.pressEscape(), 'host');
  assert.ok(events.some((e) => e.event === 'focus.escape' && e.payload.slot === 'overlay'));
  bridge.syncOverlays([{ id: 'dialog:new', zIndex: 20, modal: false }]);
  bridge.requestFocus({ slot: 'overlay', reason: 'non-modal' });
  assert.equal(container.state.focus.trapped, false, '非模态浮层不得锁死宿主焦点');
  bridge.destroy();
});

test('必测项 a11y-semantics：语言/方向/偏好/可读名称同步到容器，非法语义被宿主拒绝', async () => {
  const { container, bridge } = setupContainer();
  await tick();
  bridge.syncA11y({ lang: 'zh-CN', dir: 'ltr', contrast: 'more', reduceMotion: true, labels: { main: '订单台账主内容', nav: '业务导航' } });
  assert.deepEqual(container.state.a11y, { lang: 'zh-CN', dir: 'ltr', contrast: 'more', reduceMotion: true, labels: { main: '订单台账主内容', nav: '业务导航' } });
  assert.throws(() => bridge.syncA11y({ lang: 'zh-CN', dir: 'diagonal' }), ContainerAdapterError);
  assert.throws(() => bridge.syncA11y({ lang: '' }), ContainerAdapterError);
  bridge.destroy();
});

test('必测项 theme-token-bridge：只传外观标识与 -- 前缀设计令牌，拒绝私有样式字段', async () => {
  const { container, bridge } = setupContainer();
  await tick();
  bridge.syncTheme({ appearance: 'admin-blue', tokens: { '--color-brand': '#175fd3', '--space-3': 12 } });
  assert.equal(container.state.theme.appearance, 'admin-blue');
  assert.deepEqual(container.state.theme.tokens, { '--color-brand': '#175fd3', '--space-3': 12 });
  assert.ok(validateThemeTokens({ colorBrand: 'red' }).length > 0);
  assert.throws(() => bridge.syncTheme({ appearance: 'admin-blue', tokens: { colorBrand: 'red' } }), ContainerAdapterError);
  assert.throws(() => bridge.syncTheme({ appearance: '', tokens: {} }), ContainerAdapterError);
  bridge.destroy();
});

test('必测项 overlay-stacking：普通浮层按 zIndex 升序，模态恒在普通层之上，重复 id 显式失败', async () => {
  const { container, bridge } = setupContainer();
  await tick();
  const { overlays } = bridge.syncOverlays([
    { id: 'toast', zIndex: 100, modal: false },
    { id: 'confirm', zIndex: 1, modal: true },
    { id: 'popover', zIndex: 50, modal: false },
  ]);
  assert.deepEqual(overlays.map((o) => o.id), ['popover', 'toast', 'confirm']);
  assert.deepEqual(overlays.map((o) => o.stack), [0, 1, 2]);
  assert.deepEqual(container.state.overlays.map((o) => o.id), ['popover', 'toast', 'confirm']);
  assert.ok(validateOverlayList([{ id: 'a', zIndex: 1 }, { id: 'a', zIndex: 2 }]).length > 0);
  assert.throws(() => bridge.syncOverlays([{ id: 'a', zIndex: 1 }, { id: 'a', zIndex: 2 }]), ContainerAdapterError);
  bridge.destroy();
});

test('必测项 lifecycle-destroy：销毁发送 destroy、取消订阅、清理定时器并拒绝后续发送', async () => {
  const { container, bridge, errors } = setupContainer({ timeoutMs: 5 });
  await tick();
  assert.equal(container.listenerCount(), 1);
  bridge.destroy();
  assert.equal(container.state.destroyCount, 1);
  assert.equal(container.listenerCount(), 0);
  assert.equal(bridge.getState().destroyed, true);
  assert.throws(() => bridge.syncRoute({ href: '/x' }), ContainerAdapterError);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.deepEqual(errors, [], '销毁后不得残留处理函数或超时定时器');
  container.emitRaw({ channel: 'kaiwu:shell', protocolVersion: '1.0.0', direction: 'container->host', type: 'error', payload: { message: 'ghost' } });
  assert.deepEqual(errors, [], '销毁后不得再消费容器消息');
});

test('必测项 error-isolation：非法来源/信封/协议/类型、容器报错与回调异常均隔离到错误通道，不击穿宿主', async () => {
  const { container, bridge, errors, navigations } = setupContainer({
    onNavigate: () => { throw new Error('宿主路由回调异常'); },
  });
  await tick();
  container.emitRaw({ channel: 'kaiwu:shell', protocolVersion: '1.0.0', direction: 'container->host', type: 'ready', payload: {} }, 'https://evil.example');
  container.emitRaw({ nope: true });
  container.emitRaw({ channel: 'kaiwu:shell', protocolVersion: '9.9.9', direction: 'container->host', type: 'ready', payload: {} });
  container.emitRaw({ channel: 'kaiwu:shell', protocolVersion: '1.0.0', direction: 'container->host', type: 'host.type', payload: {} });
  container.emitRaw({ channel: 'kaiwu:shell', protocolVersion: '1.0.0', direction: 'container->host', type: 'route.change', payload: {} });
  container.emitError('legacy crash');
  container.requestRoute('/demo/new');
  assert.ok(errors.length >= 6, '所有异常均应进入错误通道');
  assert.ok(errors.some((e) => /拒绝来源/.test(e.message)));
  assert.ok(errors.some((e) => /非法容器消息/.test(e.message)));
  assert.ok(errors.some((e) => /容器报错/.test(e.message)));
  assert.ok(errors.some((e) => /宿主路由回调异常/.test(e.message)));
  assert.deepEqual(navigations, []);
  bridge.syncRoute({ href: '/demo/alive' });
  assert.equal(bridge.getState().route.href, '/demo/alive', '错误隔离后宿主桥接仍可继续工作');
  bridge.destroy();
});

test('必测项 error-isolation：等待 ready 超时只报告错误，不阻塞宿主', async () => {
  const container = createSampleContainer({ autoReady: false });
  const errors = [];
  const bridge = createContainerBridge({
    kind: 'web-component', transport: container.transport, origin: container.origin, timeoutMs: 5,
    onError: (err) => errors.push(err),
  });
  assert.equal(bridge.getState().ready, false);
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /超时/);
  bridge.destroy();
});

test('类型与协议校验：未知适配器类型、缺 transport、非法信封字段均显式失败', () => {
  assert.throws(() => createContainerBridge({ kind: 'flash', transport: createSampleContainer().transport }), ContainerAdapterError);
  assert.throws(() => createContainerBridge({ kind: 'iframe', transport: {} }), ContainerAdapterError);
  const schema = JSON.parse(fs.readFileSync(path.join(skeletonRoot, 'design-system/A10_design_system/shells/contract/shell-capabilities.schema.json'), 'utf8'));
  const shell = JSON.parse(fs.readFileSync(path.join(skeletonRoot, 'design-system/A10_design_system/shells/console/capabilities.json'), 'utf8'));
  assert.deepEqual(validate(shell, schema), []);
  assert.equal(shell.adapter, 'native');
  assert.equal(SHELL_CONTRACT.adapterKinds.includes('iframe'), true);
});
