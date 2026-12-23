// C05 壳端口契约测试：页面模型归一化、壳能力校验、缺槽/无适配器显式失败、console 渲染与槽位注入。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPageModel, h } from '#a01';
import {
  loadShellContract, loadShellCapabilities, normalizePageModel, buildNoticePageModel,
  renderShellWithPort, preflightShell, ShellContractError,
} from '../src/app/shell-port.mjs';

const platformDir = fileURLToPath(new URL('../../../', import.meta.url));
const page = { id: 'demo', title: '演示页', icon: 'file', route: '/demo/business/m/demo' };
const project = { id: 'demo', title: '演示项目', shell: 'console', theme: 'standard', sections: ['business'], modules: [{ id: 'm', title: '模块', section: 'business', pages: [page] }] };
const session = { user: { name: '测试员', username: 'tester' }, csrf: 'csrf' };
const render = (model, overrides = {}) => renderShellWithPort({ platformDir, mounted: [project], currentProject: project, currentPage: page, title: page.title, session, profileName: 'dev', flash: {}, pageModel: model, ...overrides });

test('槽位契约与两套壳能力声明可加载且互相一致', () => {
  const contract = loadShellContract(platformDir);
  assert.equal(contract.$schema, 'a10/shell-contract@1');
  assert.equal(contract.slots.length, 12);
  const { capabilities } = loadShellCapabilities(platformDir, 'console');
  assert.equal(capabilities.slots.main.state, 'provided');
  assert.equal(capabilities.slots['page-header'].state, 'provided');
  const cool = loadShellCapabilities(platformDir, 'cooladmin');
  assert.equal(cool.capabilities.slots['project-switcher'].state, 'degraded');
  assert.throws(() => loadShellCapabilities(platformDir, 'not-a-shell'), ShellContractError);
});

test('壳契约缓存按文件指纹失效：契约文件更新后无需重启进程即可读到新版本（避免能力声明与旧缓存错配）', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-shell-contract-'));
  try {
    const dir = path.join(tmp, 'design-system/A10_design_system/shells/contract');
    fs.mkdirSync(dir, { recursive: true });
    const src = path.join(platformDir, 'design-system/A10_design_system/shells/contract/shell-contract.json');
    const dst = path.join(dir, 'shell-contract.json');
    const contract = JSON.parse(fs.readFileSync(src, 'utf8'));
    fs.writeFileSync(dst, JSON.stringify(contract));
    assert.equal(loadShellContract(tmp).version, contract.version);
    contract.version = '99.0.0-probe';
    fs.writeFileSync(dst, JSON.stringify(contract));
    assert.equal(loadShellContract(tmp).version, '99.0.0-probe');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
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
  const coolProject = { ...project, shell: 'cooladmin', theme: 'admin-blue' };
  const coolHtml = render(model, { currentProject: coolProject, mounted: [coolProject] });
  assert.equal(coolHtml.props['data-shell'], 'cooladmin');
  assert.match(JSON.stringify(coolHtml), /ca-layout/);
  const unknownProject = { ...project, shell: 'not-a-shell' };
  assert.throws(() => render(model, { currentProject: unknownProject, mounted: [unknownProject] }), (e) => e instanceof ShellContractError);
});

/* ── S67 多壳功能等价契约：requiredFeatures 能力协商、预检拦截、底线强制 ── */
test('契约 v1.2.0：baseline 底线清单与 requiredFeatures 能力协商（预检 + 运行时显式报错）', () => {
  const contract = loadShellContract(platformDir);
  assert.equal(contract.version, '1.2.0');
  assert.ok(contract.baseline.slots.includes('main'));
  assert.deepEqual(contract.baseline.features, ['theme-toggle', 'motion-reduce', 'settings-center']);
  // 可选增强：retiehe 不支持 tabs，console 支持
  const needsTabs = createPageModel({ id: 'tabs-page', title: '需要页签', requiredSlots: ['main'], requiredFeatures: ['tabs'], content: h('div', {}, 'x') });
  const retiePre = preflightShell({ platformDir, shellKind: 'retiehe', pageModels: [needsTabs] });
  assert.equal(retiePre.ok, false);
  assert.ok(retiePre.errors.some((e) => e.includes('tabs')));
  assert.equal(preflightShell({ platformDir, shellKind: 'console', pageModels: [needsTabs] }).ok, true);
  const retieProject = { ...project, shell: 'retiehe', theme: 'standard' };
  assert.throws(() => render(needsTabs, { currentProject: retieProject, mounted: [retieProject] }),
    (e) => e instanceof ShellContractError && e.message.includes('能力 tabs'));
  // 底线能力：三壳全部提供
  const needsTheme = createPageModel({ id: 'theme-page', title: '主题能力', requiredSlots: ['main'], requiredFeatures: ['theme-toggle'], content: h('div', {}, 'x') });
  for (const shell of ['console', 'cooladmin', 'retiehe']) assert.equal(preflightShell({ platformDir, shellKind: shell, pageModels: [needsTheme] }).ok, true, `${shell} 应提供 theme-toggle`);
  // 未知能力：预检拦截 + 运行时显式报错
  const bogus = preflightShell({ platformDir, shellKind: 'console', pageModels: [{ id: 'bogus', title: 'x', content: h('div'), requiredSlots: ['main'], requiredFeatures: ['no-such-feature'] }] });
  assert.equal(bogus.ok, false);
  assert.ok(bogus.errors.some((e) => e.includes('不在 shell-contract.json features 目录')));
});

test('壳体量底线强制：底线槽位/能力在能力声明中为 unsupported 或缺失即拒绝加载', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-shell-baseline-'));
  try {
    const contractFile = path.join(platformDir, 'design-system/A10_design_system/shells/contract/shell-contract.json');
    const srcCaps = JSON.parse(fs.readFileSync(path.join(platformDir, 'design-system/A10_design_system/shells/console/capabilities.json'), 'utf8'));
    const writeShell = (name, caps) => {
      const dir = path.join(tmp, 'design-system/A10_design_system/shells', name);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'capabilities.json'), JSON.stringify(caps));
    };
    const contractDir = path.join(tmp, 'design-system/A10_design_system/shells/contract');
    fs.mkdirSync(contractDir, { recursive: true });
    fs.copyFileSync(contractFile, path.join(contractDir, 'shell-contract.json'));
    const badSlot = JSON.parse(JSON.stringify(srcCaps));
    badSlot.slots['primary-nav'] = { state: 'unsupported' };
    writeShell('bad-slot', { ...badSlot, shell: 'bad-slot' });
    assert.throws(() => loadShellCapabilities(tmp, 'bad-slot'), /底线槽位 primary-nav 不得 unsupported/);
    const badFeature = JSON.parse(JSON.stringify(srcCaps));
    badFeature.features['motion-reduce'] = { state: 'unsupported' };
    writeShell('bad-feature', { ...badFeature, shell: 'bad-feature' });
    assert.throws(() => loadShellCapabilities(tmp, 'bad-feature'), /底线能力 motion-reduce 不得 unsupported/);
    const missingFeature = JSON.parse(JSON.stringify(srcCaps));
    delete missingFeature.features['theme-toggle'];
    writeShell('missing-feature', { ...missingFeature, shell: 'missing-feature' });
    assert.throws(() => loadShellCapabilities(tmp, 'missing-feature'), /缺底线能力 theme-toggle/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
