// C05 壳端口契约测试：页面模型归一化、壳能力校验、缺槽/无适配器显式失败、console 渲染与槽位注入。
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
const render = (model, overrides = {}) => renderShellWithPort({ skeletonDir, mounted: [project], currentProject: project, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: model, ...overrides });

test('槽位契约与两套壳能力声明可加载且互相一致', () => {
  const contract = loadShellContract(skeletonDir);
  assert.equal(contract.$schema, 'a10/shell-contract@1');
  assert.equal(contract.slots.length, 12);
  const { capabilities } = loadShellCapabilities(skeletonDir, 'console');
  assert.equal(capabilities.slots.main.state, 'provided');
  assert.equal(capabilities.slots['page-header'].state, 'provided');
  const cool = loadShellCapabilities(skeletonDir, 'cooladmin');
  assert.equal(cool.capabilities.slots['project-switcher'].state, 'degraded');
  assert.throws(() => loadShellCapabilities(skeletonDir, 'not-a-shell'), ShellContractError);
});

test('视图返回值契约：只接受显式页面模型；裸 VNode 与其他返回值一律拒绝（S45 无过渡适配）', () => {
  const vnode = h('div', { class: 'app-page' }, 'x');
  assert.throws(() => normalizePageModel(page, vnode), /必须返回页面模型/);
  const explicit = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: vnode });
  assert.equal(normalizePageModel(page, explicit), explicit);
  assert.throws(() => normalizePageModel(page, null), ShellContractError);
  assert.throws(() => normalizePageModel(page, { nope: true }), ShellContractError);
  assert.throws(() => normalizePageModel(page, h('div', { class: 'hs-shell' })), ShellContractError);
});

test('console 适配器渲染 shell 页头/正文/浮层槽位并保留壳标记', () => {
  const model = createPageModel({
    id: 'demo', title: '演示页', description: '说明文字', requiredSlots: ['main', 'overlay'],
    actions: [h('button', { type: 'button', class: 'hs-btn' }, '主按钮')],
    content: [h('div', { class: 'app-body' }, '页面正文')],
    slots: { overlay: [h('div', { class: 'hs-dialog' }, '对话框')] },
  });
  const html = render(model);
  assert.equal(html.tag, 'div');
  assert.equal(html.props['data-shell'], 'console');
  const text = JSON.stringify(html);
  assert.match(text, /页面正文/);
  assert.match(text, /演示页/);
  assert.match(text, /说明文字/);
  assert.match(text, /主按钮/);
  assert.match(text, /hs-page-head/);
  assert.match(text, /对话框/);
});

test('console 适配器支持 detail-panel/topbar/footer 槽位；壳自有槽位注入显式失败', () => {
  const model = createPageModel({
    id: 'demo', title: '演示页', requiredSlots: ['main', 'detail-panel', 'topbar', 'footer'],
    content: [h('div', {}, '正文')],
    slots: {
      'detail-panel': [h('aside', {}, '右侧详情')],
      topbar: [h('span', {}, '顶栏注入')],
      footer: [h('span', {}, '底栏注入')],
    },
  });
  const text = JSON.stringify(render(model));
  assert.match(text, /右侧详情/);
  assert.match(text, /顶栏注入/);
  assert.match(text, /底栏注入/);
  const owned = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: [h('div')], slots: { 'primary-nav': [h('a', {}, 'x')] } });
  assert.throws(() => render(owned), /槽位 primary-nav 由 console 壳自有/);
});

test('通知页：没有当前页也能构造页面模型并渲染 shell 页头', () => {
  const model = buildNoticePageModel({ id: 'home', title: '开物', content: h('div', { class: 'app-card' }, '空') });
  const text = JSON.stringify(render(model, { currentProject: null, currentPage: null, mounted: [], title: '开物' }));
  assert.match(text, /空/);
  assert.match(text, /开物/);
  assert.match(text, /hs-page-head/);
});

test('缺槽且无降级时显式失败；已登记壳走各自适配器，未登记壳显式失败不回落到 console', () => {
  const needsUnsupported = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['notifications'], content: h('div') });
  assert.throws(() => render(needsUnsupported), /不支持页面所需槽位 notifications/);
  const model = createPageModel({ id: 'demo', title: '演示页', requiredSlots: ['main'], content: h('div', {}, '正文') });
  const coolProject = { ...project, shell: 'cooladmin', appearance: 'admin-blue' };
  const coolHtml = render(model, { currentProject: coolProject, mounted: [coolProject] });
  assert.equal(coolHtml.props['data-shell'], 'cooladmin');
  assert.match(JSON.stringify(coolHtml), /ca-layout/);
  const unknownProject = { ...project, shell: 'not-a-shell' };
  assert.throws(() => render(model, { currentProject: unknownProject, mounted: [unknownProject] }), (e) => e instanceof ShellContractError);
});
