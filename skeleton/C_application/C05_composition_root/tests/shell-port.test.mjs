// C05 壳端口契约测试：页面模型归一化、壳能力校验、缺槽/无适配器显式失败、console 渲染不回落。
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createPageModel, h } from '#a01';
import {
  loadShellContract, loadShellCapabilities, normalizePageModel, buildNoticePageModel,
  renderShellWithPort, ShellContractError,
} from '../src/app/shell-port.mjs';

const skeletonDir = fileURLToPath(new URL('../../../', import.meta.url));
const page = { id: 'demo', title: '演示页', icon: 'file', route: '/demo/business/m/demo' };
const project = { id: 'demo', title: '演示项目', shell: 'console', appearance: 'standard', sections: ['business'], modules: [{ id: 'm', title: '模块', section: 'business', pages: [page] }] };
const session = { user: { name: '测试员', username: 'tester' }, csrf: 'csrf' };

test('槽位契约与两套壳能力声明可加载且互相一致', () => {
  const contract = loadShellContract(skeletonDir);
  assert.equal(contract.$schema, 'a10/shell-contract@1');
  assert.equal(contract.slots.length, 12);
  const { capabilities } = loadShellCapabilities(skeletonDir, 'console');
  assert.equal(capabilities.slots.main.state, 'provided');
  const cool = loadShellCapabilities(skeletonDir, 'cooladmin');
  assert.equal(cool.capabilities.slots['project-switcher'].state, 'degraded');
  assert.throws(() => loadShellCapabilities(skeletonDir, 'not-a-shell'), ShellContractError);
});

test('视图返回值归一化：旧 VNode 显式适配为页面模型；已构造页面模型原样接受；非法返回值拒绝', () => {
  const vnode = h('div', { class: 'hs-dash-fragment' }, 'x');
  const legacy = normalizePageModel(page, vnode);
  assert.equal(legacy.id, 'demo');
  assert.equal(legacy.content, vnode);
  assert.deepEqual(legacy.requiredSlots, ['main']);
  assert.ok(Object.isFrozen(legacy));
  const explicit = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: vnode });
  assert.equal(normalizePageModel(page, explicit), explicit);
  assert.throws(() => normalizePageModel(page, null), ShellContractError);
  assert.throws(() => normalizePageModel(page, { nope: true }), ShellContractError);
  assert.throws(() => normalizePageModel(page, h('div', { class: 'hs-shell' })), ShellContractError);
});

test('console 适配器渲染页面模型内容并保留壳标记；不静默回落', () => {
  const model = normalizePageModel(page, h('div', { class: 'hs-dash-fragment' }, '页面正文'));
  const html = renderShellWithPort({ skeletonDir, mounted: [project], currentProject: project, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: model });
  assert.equal(html.tag, 'div');
  assert.equal(html.props['data-shell'], 'console');
  const text = JSON.stringify(html);
  assert.match(text, /页面正文/);
  assert.match(text, /演示页/);
});

test('页头通知页：没有当前页也能构造页面模型并渲染', () => {
  const model = buildNoticePageModel({ id: 'home', title: '开物', content: h('div', { class: 'app-card' }, '空') });
  const html = renderShellWithPort({ skeletonDir, mounted: [project], currentProject: null, currentPage: null, title: '开物', session, profileName: 'dev', flash: {}, pageModel: model });
  assert.match(JSON.stringify(html), /空/);
});

test('缺槽且无降级时显式失败；页面槽位注入在 console 适配器未实现前显式失败（禁止静默忽略）', () => {
  const needsUnsupported = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['notifications'], content: h('div') });
  assert.throws(() => renderShellWithPort({ skeletonDir, mounted: [project], currentProject: project, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: needsUnsupported }), /不支持页面所需槽位 notifications/);
  const injects = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: h('div'), slots: { 'detail-panel': [h('aside', {}, '详情')] } });
  assert.throws(() => renderShellWithPort({ skeletonDir, mounted: [project], currentProject: project, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: injects }), /尚未支持页面槽位注入/);
});

test('已登记但 C05 无渲染适配器的壳显式失败，不回落到 console', () => {
  const coolProject = { ...project, shell: 'cooladmin' };
  const model = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: h('div') });
  assert.throws(() => renderShellWithPort({ skeletonDir, mounted: [coolProject], currentProject: coolProject, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: model }), /无对应渲染适配器/);
});
