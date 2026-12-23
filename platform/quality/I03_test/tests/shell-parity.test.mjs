// I03 跨层契约测试 · 多壳功能等价（Parity）：同一驾驶舱形态页面模型在全部已登记壳下渲染等价结果，
// 并经 preflightShell 预检 + renderShellWithPort 运行时双路校验能力协商（requiredSlots / requiredFeatures / 注入槽位）。
// 契约唯一源：A10 shells/contract/shell-contract.json；页面模型：A01 createPageModel；端口：C05 shell-port.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SHELL_CONTRACT } from '#a10';
import { createPageModel, h } from '#a01';
import { renderVNodeToString } from '#a08';
import { loadShellCapabilities, preflightShell, renderShellWithPort, ShellContractError } from '#c05';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const A10 = path.join(skeletonRoot, 'design-system/A10_design_system');
const shellsDir = path.join(A10, 'shells');

/* 已登记壳：A10 shells 目录下存在 passport.json 的壳（console / cooladmin / retiehe）。 */
const SHELLS = fs.readdirSync(shellsDir, { withFileTypes: true })
  .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
  .map((e) => e.name).sort();

const ROUTE = '/demo/business/demo/page';
const sampleProject = (shell) => ({
  id: 'demo',
  title: '演示项目',
  shell,
  theme: shell === 'cooladmin' ? 'admin-blue' : 'standard',
  runtime: 'host',
  sections: ['business'],
  modules: [{ section: 'business', title: '业务模块', icon: 'folder', pages: [{ title: '示例页', route: ROUTE, icon: 'file' }] }],
});

/* 各壳全局入口容器等价标记：cooladmin/retiehe 用 data-slot；console 结构不同，按真实类名断言（不强求统一 data-slot）。 */
const GLOBAL_MARKERS = {
  console: { brand: 'hs-project-switch', projectSwitcher: 'hs-rail-head', userMenu: 'hs-account-bar' },
  cooladmin: { brand: 'data-slot="brand"', projectSwitcher: 'data-slot="project-switcher"', userMenu: 'data-slot="user-menu"' },
  retiehe: { brand: 'data-slot="brand"', projectSwitcher: 'data-slot="project-switcher"', userMenu: 'data-slot="user-menu"' },
};

const session = { user: { name: '管理员', username: 'admin' }, csrf: 'test-csrf' };

function renderFor(shell, pageModel, extra = {}) {
  const project = sampleProject(shell);
  return renderShellWithPort({
    platformDir: skeletonRoot,
    pageModel,
    currentProject: project,
    currentPage: project.modules[0].pages[0],
    mounted: [project, { id: 'console', title: '验收台', runtime: 'standalone', entry: '/console/' }],
    title: '示例页',
    session,
    profileName: 'dev',
    defaultShell: 'console',
    defaultTheme: 'standard',
    ...extra,
  });
}

/* 驾驶舱形态 fixture：标题 / 说明 / 页头动作 / 正文标记 / overlay 对话框标记，与 projects/cockpit 页面模型同形。 */
const fixtureModel = () => createPageModel({
  id: 'ledger',
  title: '流水台账',
  description: '先选项目，再按类别、状态或关键词查找流水。',
  requiredSlots: ['main', 'overlay'],
  actions: [h('a', { class: 'button', 'data-variant': 'solid', 'data-tone': 'brand', 'data-size': 'sm', href: '#create', 'data-testid': 'ledger-action' }, '登记一条')],
  content: [h('section', { 'data-testid': 'ledger-table' }, [h('p', {}, '流水表格占位')])],
  slots: { overlay: [h('div', { class: 'hs-dialog-positioner', 'data-testid': 'ledger-dialog' }, '登记流水对话框')] },
});

const openTags = (html, tag) => [...html.matchAll(new RegExp(`<${tag}\\b[^>]*>`, 'g'))].map((m) => m[0]);
const attrOf = (open, name) => (open.match(new RegExp(`\\b${name}="([^"]*)"`)) || [])[1];

test('底线等价：baseline 槽位/能力在全部已登记壳 provided 或显式降级，不得 unsupported；降级目标须 provided', () => {
  assert.ok(SHELLS.length >= 2, '至少登记两套壳');
  for (const shell of SHELLS) {
    const { capabilities } = loadShellCapabilities(skeletonRoot, shell);
    for (const sid of SHELL_CONTRACT.baseline.slots) {
      const slot = capabilities.slots[sid];
      assert.ok(slot && slot.state && slot.state !== 'unsupported', `${shell} 底线槽位 ${sid} 不得 unsupported`);
      if (slot.state === 'degraded') {
        const target = capabilities.slots[slot.degradation.target];
        assert.ok(target && target.state === 'provided', `${shell} 槽位 ${sid} 降级目标 ${slot.degradation.target} 必须 provided`);
      }
    }
    for (const fid of SHELL_CONTRACT.baseline.features) {
      const feat = capabilities.features?.[fid];
      assert.ok(feat && feat.state && feat.state !== 'unsupported', `${shell} 底线能力 ${fid} 不得 unsupported`);
    }
  }
});

test('同页同能力：同一 fixture 在各壳渲染出等价正文/标题/说明/动作/浮层/全局入口/主题切换/当前页链接', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    for (const marker of ['data-testid="ledger-table"', 'data-testid="ledger-action"', 'data-testid="ledger-dialog"']) {
      assert.ok(html.includes(marker), `${shell} 缺渲染标记 ${marker}`);
    }
    assert.ok(html.includes('流水台账') && html.includes('先选项目'), `${shell} 缺页头标题/说明`);
    const markers = GLOBAL_MARKERS[shell];
    assert.ok(html.includes(markers.brand), `${shell} 缺品牌容器`);
    assert.ok(html.includes(markers.projectSwitcher), `${shell} 缺项目切换容器`);
    assert.ok(html.includes(markers.userMenu), `${shell} 缺用户菜单容器`);
    assert.ok(html.includes('data-shell-action="theme-toggle"'), `${shell} 缺主题切换按钮`);
    const currentLinks = openTags(html, 'a').filter((t) => attrOf(t, 'aria-current') === 'page');
    assert.ok(currentLinks.some((t) => attrOf(t, 'href') === ROUTE), `${shell} 导航缺当前页 aria-current=page 链接（${ROUTE}）`);
  }
});

test('预检拦截 + 运行时显式报错：可选增强 tabs 仅在提供该能力的壳可用；底线 theme-toggle 三壳皆可渲染', () => {
  const needsTabs = createPageModel({ id: 'tabs-page', title: '需要页签', requiredSlots: ['main'], requiredFeatures: ['tabs'], content: h('div', {}, 'x') });
  const preflight = (shell, model) => preflightShell({ platformDir: skeletonRoot, shellKind: shell, pageModels: [model] });
  // retiehe 不支持 tabs：预检拦截且错误含 tabs；console / cooladmin 提供 tabs：预检通过
  assert.equal(preflight('retiehe', needsTabs).ok, false, 'retiehe 不支持 tabs，预检应拦截');
  assert.ok(preflight('retiehe', needsTabs).errors.some((e) => e.includes('tabs')), 'retiehe 预检错误应含 tabs');
  assert.equal(preflight('console', needsTabs).ok, true, 'console 提供 tabs，预检应通过');
  assert.equal(preflight('cooladmin', needsTabs).ok, true, 'cooladmin 提供 tabs，预检应通过');
  // 运行时兜底：retiehe 下渲染缺能力页面抛 ShellContractError，文案含「能力 tabs」
  assert.throws(
    () => renderFor('retiehe', needsTabs),
    (e) => e instanceof ShellContractError && e.message.includes('能力 tabs'),
    'retiehe 运行时缺能力应显式抛 ShellContractError',
  );
  // 底线能力 theme-toggle：三壳预检通过且渲染成功
  const needsTheme = createPageModel({ id: 'theme-page', title: '主题能力', requiredSlots: ['main'], requiredFeatures: ['theme-toggle'], content: h('div', {}, 'x') });
  for (const shell of SHELLS) {
    assert.equal(preflight(shell, needsTheme).ok, true, `${shell} 应提供底线能力 theme-toggle`);
    assert.doesNotThrow(() => renderFor(shell, needsTheme), `${shell} 底线能力页面应渲染成功`);
  }
});

test('未知能力：预检拦截（错误含 features 目录说明），运行时显式抛 ShellContractError', () => {
  const bogus = { id: 'bogus', title: 'x', requiredSlots: ['main'], requiredFeatures: ['bogus-feature'], content: h('div', {}, 'x') };
  const pre = preflightShell({ platformDir: skeletonRoot, shellKind: 'console', pageModels: [bogus] });
  assert.equal(pre.ok, false, '未知能力预检应拦截');
  assert.ok(pre.errors.some((e) => e.includes('不在 shell-contract.json features 目录')), '未知能力预检错误应含目录说明');
  assert.throws(() => renderFor('console', bogus), ShellContractError, '未知能力运行时应显式抛错');
});

test('不支持槽位：预检错误含槽位名，运行时显式抛 ShellContractError（与槽位契约测试互补）', () => {
  for (const shell of SHELLS) {
    const { capabilities } = loadShellCapabilities(skeletonRoot, shell);
    const unsupported = Object.entries(capabilities.slots).find(([, c]) => c.state === 'unsupported')?.[0];
    if (!unsupported) continue;
    const model = createPageModel({ id: 'need-unsupported', title: '不支持槽位', requiredSlots: ['main', unsupported], content: h('p', {}, 'x') });
    const pre = preflightShell({ platformDir: skeletonRoot, shellKind: shell, pageModels: [model] });
    assert.equal(pre.ok, false, `${shell} 缺槽位 ${unsupported} 预检应拦截`);
    assert.ok(pre.errors.some((e) => e.includes(unsupported)), `${shell} 预检错误应含槽位名 ${unsupported}`);
    assert.throws(
      () => renderFor(shell, model),
      (e) => e instanceof ShellContractError && e.message.includes(unsupported),
      `${shell} 运行时缺槽位 ${unsupported} 应显式抛错`,
    );
  }
});

test('降级等价：page-header 在各壳渲染标题/说明/动作（console provided；cooladmin/retiehe 内联降级到 main）', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, fixtureModel()));
    assert.ok(html.includes('流水台账'), `${shell} 未渲染页头标题`);
    assert.ok(html.includes('先选项目'), `${shell} 未渲染页头说明`);
    assert.ok(html.includes('data-testid="ledger-action"'), `${shell} 未渲染页头动作`);
  }
});

test('可选增强不阻塞：requiredSlots:[main] + requiredFeatures:[] 的普通页面在全部壳渲染成功', () => {
  const plain = createPageModel({ id: 'plain', title: '普通页', requiredSlots: ['main'], content: h('p', {}, '正文') });
  for (const shell of SHELLS) {
    assert.doesNotThrow(() => renderFor(shell, plain), `${shell} 普通页应渲染成功`);
  }
});


/* ── S68 设置中心（settings-center 底线能力）：三壳 user-menu 列表菜单有「设置」入口，overlay 渲染同一左列表模态框 ── */
const IDENTITY_SESSION = { user: { name: '管理员', username: 'admin', preferences: { shell: null, theme: null } }, role: { id: 'admin', name: '管理员' }, csrf: 'test-csrf' };

test('设置中心底线等价：settings-center 属 baseline；三壳用户菜单含「设置」入口、均渲染同一模态框（通用 / 外观 / 个人中心 / 快捷键 / 关于）', () => {
  assert.ok(SHELL_CONTRACT.baseline.features.includes('settings-center'), 'settings-center 应为 baseline 底线能力');
  for (const shell of SHELLS) {
    const { capabilities } = loadShellCapabilities(skeletonRoot, shell);
    assert.equal(capabilities.features['settings-center']?.state, 'provided', `${shell} 应声明 settings-center: provided`);
    const html = renderVNodeToString(renderFor(shell, fixtureModel(), { session: IDENTITY_SESSION }));
    assert.ok(html.includes('data-settings-action="open"'), `${shell} 用户菜单缺「设置」入口`);
    assert.ok(/aria-haspopup="dialog"/.test(html), `${shell} 设置入口缺 aria-haspopup=dialog`);
    assert.ok(/\bdata-settings-layer\b/.test(html), `${shell} 缺设置模态框容器`);
    assert.ok(html.includes('role="dialog"') && html.includes('aria-modal="true"'), `${shell} 设置中心缺模态框语义`);
    assert.ok(html.includes('aria-labelledby="settings-title"') && html.includes('id="settings-title"'), `${shell} 模态框缺可访问名`);
    assert.ok(html.includes('role="tablist"') && html.includes('aria-orientation="vertical"'), `${shell} 缺左侧设置分类列表`);
    assert.ok(html.includes('data-settings-tab="general"') && html.includes('data-settings-tab="appearance"') && html.includes('data-settings-tab="account"'), `${shell} 缺设置分类入口`);
    assert.ok(html.includes('data-settings-tab="shortcuts"') && html.includes('data-settings-tab="about"'), `${shell} 缺快捷键/关于分类`);
    assert.ok(html.includes('role="tabpanel"') && html.includes('data-settings-panel="appearance"') && html.includes('data-settings-panel="account"'), `${shell} 缺右侧分类面板`);
    assert.ok(html.includes('aria-controls="settings-panel-appearance"') && html.includes('aria-labelledby="settings-tab-appearance"'), `${shell} 分类列表与面板缺 aria 关联`);
    assert.ok(html.includes('name="shell"') && html.includes('name="theme"'), `${shell} 缺外壳/主题套偏好字段`);
    assert.ok(html.includes('data-theme-mode="light"') && html.includes('data-theme-mode="dark"') && html.includes('data-theme-mode="system"'), `${shell} 缺深浅色三态`);
    assert.ok(html.includes('action="/account/preferences"') && html.includes('action="/logout"'), `${shell} 缺偏好保存/退出登录表单`);
    assert.ok(html.includes('修改密码'), `${shell} 缺修改密码入口`);
    assert.ok(html.includes('data-settings-panel="account"') && html.includes('action="/account/profile"'), `${shell} 个人中心应为设置中心分类而非旧单页`);
    assert.ok(!html.includes('data-account-center'), `${shell} 不应残留旧「个人中心」单页形态`);
  }
});

test('账号偏好生效：preferences.shell / preferences.theme 覆盖项目默认，渲染切到所选壳与主题；未知值回退项目配置', () => {
  const prefSession = { ...IDENTITY_SESSION, user: { ...IDENTITY_SESSION.user, preferences: { shell: 'retiehe', theme: 'cockpit' } } };
  const html = renderVNodeToString(renderFor('console', fixtureModel(), { session: prefSession }));
  assert.ok(html.includes('rt-shell'), '账号偏好选 retiehe 后应渲染 retiehe 壳');
  assert.ok(html.includes('data-shell="retiehe"'), 'data-shell 应等于偏好外壳');
  const bogusSession = { ...IDENTITY_SESSION, user: { ...IDENTITY_SESSION.user, preferences: { shell: 'ghost', theme: 'ghost' } } };
  const fallback = renderVNodeToString(renderFor('console', fixtureModel(), { session: bogusSession }));
  assert.ok(fallback.includes('hs-shell'), '未知偏好值应回退项目默认壳');
});
