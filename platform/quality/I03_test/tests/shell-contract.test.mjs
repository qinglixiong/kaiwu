// I03 跨层契约测试 · 壳槽位契约（App Shell Named Slots + Capability Declaration）
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SHELL_CONTRACT } from '#a10';
import { createPageModel, validatePageModel, h } from '#a01';
import { renderVNodeToString } from '#a08';
import { validate } from '../../../governance/J03_rules/门禁/lib/schema-lite.mjs';
import { parseLookCssSource, validateShellFeatures, scanPlatformShellCoupling } from '../../../governance/J03_rules/门禁/检查壳契约.mjs';
import { CONSOLE_SHELL_CONSTANTS, buildConsoleShellClientScript } from '../../../design-system/A10_design_system/shells/console/src/client-adapter.mjs';
import { CLIENT_JS, loadShellCapabilities, renderShellWithPort, ShellContractError } from '#c05';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../..');
const A10 = path.join(skeletonRoot, 'design-system/A10_design_system');
const contractPath = path.join(A10, 'shells/contract/shell-contract.json');
const schemaPath = path.join(A10, 'shells/contract/shell-capabilities.schema.json');

test('槽位契约唯一源：12 个标准槽位、id 唯一、main 必填、无隐式降级', () => {
  const c = SHELL_CONTRACT;
  assert.equal(c.$schema, 'a10/shell-contract@1');
  assert.match(c.version, /^\d+\.\d+\.\d+$/);
  assert.equal(c.slots.length, 12);
  assert.equal(new Set(c.slots.map((s) => s.id)).size, 12);
  assert.deepEqual(c.requiredSlots, ['main']);
  assert.equal(c.policies.unknownSlot, 'error');
  assert.equal(c.policies.implicitFallback, false);
  assert.deepEqual(JSON.parse(fs.readFileSync(contractPath, 'utf8')), c);
});

test('每套已登记壳的能力声明覆盖全部槽位并通过 schema；缺槽/未知槽/隐式降级均被拒', () => {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const ids = SHELL_CONTRACT.slots.map((s) => s.id);
  const shellsDir = path.join(A10, 'shells');
  const shells = fs.readdirSync(shellsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
    .map((e) => e.name).sort();
  assert.ok(shells.length >= 2);
  for (const name of shells) {
    const cap = JSON.parse(fs.readFileSync(path.join(shellsDir, name, 'capabilities.json'), 'utf8'));
    assert.deepEqual(validate(cap, schema), [], `${name} 未过能力声明 schema`);
    assert.equal(cap.shell, name);
    assert.equal(cap.contractVersion, SHELL_CONTRACT.version);
    for (const id of ids) assert.ok(id in cap.slots, `${name} 缺槽位声明 ${id}`);
    for (const req of SHELL_CONTRACT.requiredSlots) assert.equal(cap.slots[req].state, 'provided', `${name} 必填槽 ${req} 须 provided`);
    for (const [sid, c] of Object.entries(cap.slots)) {
      if (c.state === 'degraded') {
        assert.ok(c.degradation && ids.includes(c.degradation.target) && c.degradation.target !== sid);
        assert.equal(cap.slots[c.degradation.target].state, 'provided');
      } else {
        assert.equal(c.degradation, undefined);
      }
    }
    assert.ok(validate({ ...cap, slots: { ...cap.slots, unknown: { state: 'provided' } } }, schema).length > 0, '未知槽位应被 schema 拒绝');
    const missing = { ...cap, slots: { ...cap.slots } };
    delete missing.slots.main;
    assert.ok(validate(missing, schema).length > 0, '缺槽位应被 schema 拒绝');
  }
});

test('页面模型可脱离壳构造并通过契约校验；壳布局类一律拒绝', () => {
  const model = createPageModel({
    id: 'demo',
    title: '演示页',
      requiredSlots: ['main'],
    content: [h('section', { class: 'app-page' }, [h('p', {}, 'hello')])],
  });
  assert.deepEqual(validatePageModel(model), []);
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-canvas' })] }).some((e) => e.includes('壳布局类')));
  assert.ok(validatePageModel({ ...model, content: [h('div', { class: 'hs-page-head' })] }).some((e) => e.includes('壳布局类')));
});

/* ── 同一套壳契约测试：console / cooladmin / retiehe 三壳同跑 ── */
const SHELLS = ['console', 'cooladmin', 'retiehe'];
const SHELL_MARKERS = {
  console: ['hs-shell', 'hs-rail', 'hs-tabstrip'],
  cooladmin: ['ca-layout', 'data-slot="brand"', 'data-slot="primary-nav"', 'data-slot="user-menu"', 'data-slot="main"'],
  retiehe: ['rt-shell', 'data-slot="brand"', 'data-slot="primary-nav"', 'data-slot="user-menu"', 'data-slot="main"', 'data-rt-pane="fn"', 'data-rt-pane="mod"'],
};
const SAMPLE_PROJECT = (shell) => ({
  id: 'demo',
  title: '演示项目',
  shell,
  theme: shell === 'cooladmin' ? 'admin-blue' : 'standard',
  runtime: 'host',
  sections: ['business'],
  modules: [{ section: 'business', title: '业务模块', icon: 'folder', pages: [{ title: '示例页', route: '/demo/business/demo/page', icon: 'file' }] }],
});
const sampleModel = () => createPageModel({
  id: 'demo-page',
  title: '示例页',
  description: '用于双壳契约测试的页面模型',
  requiredSlots: ['main', 'overlay'],
  actions: [h('a', { class: 'button', 'data-variant': 'solid', 'data-tone': 'brand', 'data-size': 'sm', href: '#act', 'data-testid': 'action-marker' }, '动作')],
  content: [h('section', { 'data-testid': 'content-marker' }, [h('p', {}, '页面正文')])],
  slots: { overlay: [h('div', { 'data-testid': 'overlay-marker' }, '浮层内容')] },
});
const renderFor = (shell, pageModel, extra = {}) => {
  const project = SAMPLE_PROJECT(shell);
  return renderShellWithPort({
    platformDir: skeletonRoot,
    pageModel,
    currentProject: project,
    currentPage: project.modules[0].pages[0],
    mounted: [project, { id: 'console', title: '验收台', runtime: 'standalone', entry: '/console/' }],
    title: '示例页',
    session: { user: { name: '管理员', username: 'admin' }, csrf: 'test-csrf' },
    profileName: 'dev',
    defaultShell: 'console',
    defaultTheme: 'standard',
    ...extra,
  });
};

test('壳契约三跑：console / cooladmin / retiehe 使用同一页面模型渲染出各自主结构与槽位标记', () => {
  for (const shell of SHELLS) {
    const html = renderVNodeToString(renderFor(shell, sampleModel()));
    for (const marker of SHELL_MARKERS[shell]) assert.ok(html.includes(marker), `${shell} 缺结构标记 ${marker}`);
    assert.ok(html.includes('data-testid="content-marker"'), `${shell} 未渲染页面正文`);
    assert.ok(html.includes('data-testid="action-marker"'), `${shell} 未渲染页面级动作`);
    assert.ok(html.includes('data-testid="overlay-marker"'), `${shell} 未渲染 overlay 槽位`);
    assert.ok(html.includes('/demo/business/demo/page'), `${shell} 未渲染主导航链接`);
  }
});

test('壳契约三跑：槽位能力声明与实际渲染一致（降级/不支持槽位显式处理，不静默丢内容）', () => {
  for (const shell of SHELLS) {
    const cap = JSON.parse(fs.readFileSync(path.join(A10, 'shells', shell, 'capabilities.json'), 'utf8'));
    // 1) unsupported 槽位：requiredSlots 与页面注入两条路径都必须显式报错
    const unsupported = Object.entries(cap.slots).find(([, c]) => c.state === 'unsupported')?.[0];
    assert.ok(unsupported, `${shell} 至少应有一个 unsupported 槽位用于验证显式失败`);
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'need-unsupported', title: '不支持槽位', requiredSlots: ['main', unsupported],
      content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError && e.message.includes(unsupported), `${shell} requiredSlots 含 unsupported 未报错`);
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'inject-unsupported', title: '注入不支持槽位', requiredSlots: ['main'],
      slots: { [unsupported]: [h('div', {}, 'x')] }, content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError && e.message.includes(unsupported), `${shell} 注入 unsupported 槽位未报错`);
    // 2) 壳自有槽位不得由页面注入
    assert.throws(() => renderFor(shell, createPageModel({
      id: 'inject-owned', title: '注入自有槽位', requiredSlots: ['main'],
      slots: { main: [h('div', {}, 'x')] }, content: [h('p', {}, 'x')],
    })), (e) => e instanceof ShellContractError || e instanceof Error, `${shell} 允许页面注入壳自有 main 槽位`);
    // 3) degraded 槽位必须按声明降级到目标槽（cooladmin：page-header → main inline；project-switcher → topbar replace；
    //    retiehe：page-header → main inline；project-switcher → topbar 内，位于 main 之前；retiehe 无 tabs，不要求 tabs 前后关系）
    for (const [sid, c] of Object.entries(cap.slots)) {
      if (c.state !== 'degraded') continue;
      const html = renderVNodeToString(renderFor(shell, sampleModel()));
      if (shell === 'cooladmin' && sid === 'page-header') {
        assert.ok(html.indexOf('data-slot="main"') < html.indexOf('data-slot="page-header"'), 'page-header 应内联降级到 main');
      }
      if (shell === 'cooladmin' && sid === 'project-switcher') {
        assert.ok(html.indexOf('data-slot="topbar"') < html.indexOf('data-slot="project-switcher"'), 'project-switcher 应替换降级到 topbar');
        assert.ok(html.indexOf('data-slot="project-switcher"') < html.indexOf('data-slot="tabs"'), 'project-switcher 应位于 topbar 内而非 tabs 之后');
      }
      if (shell === 'retiehe' && sid === 'page-header') {
        assert.ok(html.indexOf('data-slot="main"') < html.indexOf('data-slot="page-header"'), 'retiehe page-header 应内联降级到 main');
      }
      if (shell === 'retiehe' && sid === 'project-switcher') {
        assert.ok(html.indexOf('data-slot="topbar"') < html.indexOf('data-slot="project-switcher"'), 'retiehe project-switcher 应位于 topbar 内');
        assert.ok(html.indexOf('data-slot="project-switcher"') < html.indexOf('data-slot="main"'), 'retiehe project-switcher 应位于 main 之前');
      }
    }
  }
});

test('页面模型跨壳验证：同一份驾驶舱形态页面模型在三壳下渲染，无页面代码分叉', () => {
  // 与 projects/cockpit/shared/ui/kit.mjs 的 pageModel() 产物同形：标题/说明/页头动作/正文/浮层对话框槽位
  const cockpitModel = createPageModel({
    id: 'ledger',
    title: '流水台账',
      description: '先选项目，再按类别、状态或关键词查找流水。',
    requiredSlots: ['main', 'overlay'],
    actions: [h('a', { class: 'button', 'data-variant': 'solid', 'data-tone': 'brand', 'data-size': 'sm', href: '#create', 'data-testid': 'ledger-action' }, '登记一条')],
    content: [
      h('div', { class: 'hs-view-bar', 'data-testid': 'ledger-viewbar' }, [h('span', {}, '全部 · 未完成 · 已完成')]),
      h('section', { class: 'hs-stack', 'data-testid': 'ledger-table' }, [h('p', {}, '流水表格占位')]),
    ],
    slots: { overlay: [h('div', { class: 'hs-dialog-positioner', 'data-testid': 'ledger-dialog' }, '登记流水对话框')] },
  });
  const rendered = Object.fromEntries(SHELLS.map((shell) => [shell, renderVNodeToString(renderFor(shell, cockpitModel))]));
  for (const shell of SHELLS) {
    assert.ok(rendered[shell].includes('data-testid="ledger-table"'), `${shell} 未渲染驾驶舱页面正文`);
    assert.ok(rendered[shell].includes('data-testid="ledger-action"'), `${shell} 未渲染驾驶舱页头动作`);
    assert.ok(rendered[shell].includes('data-testid="ledger-dialog"'), `${shell} 未渲染驾驶舱浮层槽位`);
  }
  // cooladmin / retiehe 的 page-header 降级到 main 内联：标题/说明/动作出现在 main 槽位内；
  // console 的 page-header 为 provided，结构为 hs-page-head，不查 data-slot 降级顺序
  for (const shell of ['cooladmin', 'retiehe']) {
    assert.ok(rendered[shell].indexOf('data-slot="main"') < rendered[shell].indexOf('data-slot="page-header"'), `${shell} 应将页头内联降级到 main`);
    assert.ok(rendered[shell].includes('流水台账') && rendered[shell].includes('先选项目'), `${shell} 未渲染驾驶舱页头标题/说明`);
  }
  assert.notEqual(rendered.console, rendered.cooladmin, 'console 与 cooladmin 应产出不同布局结构');
  assert.notEqual(rendered.console, rendered.retiehe, 'console 与 retiehe 应产出不同布局结构');
  assert.notEqual(rendered.cooladmin, rendered.retiehe, 'cooladmin 与 retiehe 应产出不同布局结构');
});

/* ── P1-A 外壳契约收口：look.css 声明源 / features / 平台运行时扫描 / 客户端行为收拢 ── */

test('R-CN-24 look.css 头部“同目录 <file>.json”声明源真实存在（防 console contract.json 死引用回归）', () => {
  const shellsDir = path.join(A10, 'shells');
  for (const name of ['console', 'cooladmin']) {
    const look = fs.readFileSync(path.join(shellsDir, name, 'look.css'), 'utf8');
    const declared = parseLookCssSource(look);
    assert.ok(declared, `${name} look.css 必须声明同目录 json 外观源`);
    assert.ok(fs.existsSync(path.join(shellsDir, name, declared)), `${name} 声明源 ${declared} 必须真实存在`);
  }
  // 负例：旧 console 死引用 contract.json 能被解析器识别，且该文件在 console 目录确实不存在
  const dead = parseLookCssSource('/* 契约唯一源＝同目录 contract.json（历史死引用） */');
  assert.equal(dead, 'contract.json');
  assert.equal(fs.existsSync(path.join(shellsDir, 'console', dead)), false);
  // 无声明时返回 null（门禁据此报错）
  assert.equal(parseLookCssSource('/* 没有同目录 json 声明 */'), null);
});

test('壳级能力 features：schema 接纳合法声明并拒绝未知键；门禁/端口校验未知能力与降级指向', () => {
  const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
  const shellsDir = path.join(A10, 'shells');
  const registered = fs.readdirSync(shellsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(shellsDir, e.name, 'passport.json')))
    .map((e) => e.name).sort();
  for (const name of registered) {
    const cap = JSON.parse(fs.readFileSync(path.join(shellsDir, name, 'capabilities.json'), 'utf8'));
    assert.deepEqual(validate(cap, schema), [], `${name} capabilities.json 须过含 features 的 schema`);
    assert.ok(cap.features && Object.keys(cap.features).length >= 7, `${name} 应声明壳级能力`);
  }
  // schema 层：未知 feature 键被 additionalProperties:false 拒绝
  const consoleCap = JSON.parse(fs.readFileSync(path.join(A10, 'shells', 'console', 'capabilities.json'), 'utf8'));
  const unknown = { ...consoleCap, features: { ...consoleCap.features, 'no-such-feature': { state: 'provided' } } };
  assert.ok(validate(unknown, schema).length > 0, '未知 feature 应被 schema 拒绝');
  // 门禁/端口共用规则：未知能力、非法降级目标、降级目标非 provided 均报错
  const contract = { features: ['rail-collapse', 'theme-toggle'], slots: [{ id: 'topbar' }] };
  assert.deepEqual(
    validateShellFeatures({ slots: { topbar: { state: 'provided' } }, features: { 'rail-collapse': { state: 'provided' } } }, contract),
    [],
  );
  const errs = validateShellFeatures({
    slots: { topbar: { state: 'provided' } },
    features: {
      'bogus-feature': { state: 'provided' },
      'theme-toggle': { state: 'degraded', degradation: { target: 'missing-target', mode: 'replace' } },
    },
  }, contract);
  assert.ok(errs.some((e) => e.includes('未知壳级能力')), '未知能力须报错');
  assert.ok(errs.some((e) => e.includes('降级目标')), '非法降级目标须报错');
  const errs2 = validateShellFeatures({
    slots: { topbar: { state: 'unsupported' } },
    features: { 'theme-toggle': { state: 'degraded', degradation: { target: 'topbar', mode: 'replace' } } },
  }, contract);
  assert.ok(errs2.some((e) => e.includes('必须为 provided')), '降级目标非 provided 须报错');
  // shell-port 运行时加载真实两壳能力声明成功，且 features 进入返回值
  const loaded = loadShellCapabilities(skeletonRoot, 'console');
  assert.equal(loaded.capabilities.features['rail-collapse'].state, 'provided');
  assert.equal(loadShellCapabilities(skeletonRoot, 'cooladmin').capabilities.features['project-switcher'].state, 'degraded');
});

test('契约 v1.2.0：baseline 底线清单/策略/预算非空；requiredFeatures 合法保留、未知与重复被拒', () => {
  const c = SHELL_CONTRACT;
  assert.equal(c.version, '1.2.0');
  assert.ok(Array.isArray(c.baseline.slots) && c.baseline.slots.length > 0 && c.baseline.slots.includes('main'), 'baseline.slots 非空且含 main');
  assert.ok(Array.isArray(c.baseline.features) && c.baseline.features.length > 0, 'baseline.features 非空');
  assert.ok(Array.isArray(c.baseline.duties) && c.baseline.duties.length > 0, 'baseline.duties 非空');
  assert.equal(c.policies.unknownFeature, 'error');
  assert.equal(c.policies.missingRequiredFeature, 'error');
  for (const [k, v] of Object.entries(c.budgets || {})) {
    assert.ok(Number.isInteger(v) && v > 0, `budgets.${k} 须为正整数`);
  }
  const m = createPageModel({ id: 'tabs-page', title: '页签页', requiredSlots: ['main'], requiredFeatures: ['tabs'], content: h('div', {}, 'x') });
  assert.deepEqual([...m.requiredFeatures], ['tabs']);
  assert.deepEqual(validatePageModel(m), []);
  assert.ok(validatePageModel({ id: 'x', title: 'X', requiredFeatures: ['no-such-feature'], content: h('div') }).some((e) => e.includes('未知壳级能力')));
  assert.ok(validatePageModel({ id: 'x', title: 'X', requiredFeatures: ['tabs', 'tabs'], content: h('div') }).some((e) => e.includes('重复能力')));
});

test('R-CN-24 platform 运行时壳耦合扫描：A10 适配器 src 为唯一合法宿主，其余裸耦合即红', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-shell-scan-'));
  try {
    fs.mkdirSync(path.join(tmp, 'legal', 'src'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'legal', 'src', 'adapter.mjs'), "document.querySelector('.hs-shell');");
    fs.writeFileSync(path.join(tmp, 'bad.mjs'), "document.querySelector('#hs-rail');");
    fs.writeFileSync(path.join(tmp, 'bad2.mjs'), "el.style.setProperty('--hs-c-shell-frame-rail-width','0px');");
    const hits = scanPlatformShellCoupling(tmp, { legalHostRoot: path.join(tmp, 'legal') });
    assert.equal(hits.length, 2, 'legal src 豁免，bad.mjs/bad2.mjs 各命中一处');
    assert.ok(hits.every((h) => !h.file.includes(`${path.sep}legal${path.sep}src${path.sep}`)));
    assert.ok(hits.some((h) => h.label.includes('#hs-rail')));
    assert.ok(hits.some((h) => h.label.includes('rail-width')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('壳客户端行为收拢：A10 console 适配器为单一事实源，C05 仅加载/组装注入', () => {
  // 适配器常量集中了选择器/存储键/CSS 变量/行为常量
  assert.equal(CONSOLE_SHELL_CONSTANTS.selectors.shell, '.hs-shell');
  assert.equal(CONSOLE_SHELL_CONSTANTS.selectors.railId, '#hs-rail');
  assert.equal(CONSOLE_SHELL_CONSTANTS.cssVars.railWidth, '--hs-c-shell-frame-rail-width');
  assert.equal(CONSOLE_SHELL_CONSTANTS.storageKeys.rail, 'hs.rail.collapsed');
  const script = buildConsoleShellClientScript();
  for (const marker of ['rail-toggle', 'drawer-close', 'theme-toggle', 'popstate', 'hs.rail.collapsed', '--hs-c-shell-frame-rail-width']) {
    assert.ok(script.includes(marker), `A10 壳脚本缺行为标记 ${marker}`);
  }
  // 生成的浏览器脚本必须语法合法（常量注入须为带引号的字面量）
  assert.doesNotThrow(() => new Function(script), 'A10 壳脚本语法必须合法');
  assert.ok(script.includes('"hs.rail.collapsed"'), '存储键须以字符串字面量注入');
  // C05 组装产物同时含壳行为与宿主页面套件，且 C05 源码不再内联裸耦合令牌
  assert.equal(typeof CLIENT_JS, 'string');
  for (const marker of ['rail-toggle', 'hs.rail.collapsed', 'initTabs', 'initHelpAnchors']) {
    assert.ok(CLIENT_JS.includes(marker), `C05 CLIENT_JS 缺 ${marker}`);
  }
  assert.match(CLIENT_JS, /a\.appendChild\(sp\);\s*d\.appendChild\(a\);\s*var x = document\.createElement\('button'\)/, '标签栏普通标签必须挂载可点击标题链接，不能只渲染关闭按钮');
  const c05Source = fs.readFileSync(
    path.join(skeletonRoot, 'host/C05_composition_root/src/app/server-client-js.mjs'), 'utf8',
  );
  for (const token of ['.hs-shell', '#hs-rail', '--hs-c-shell-frame-rail-width']) {
    assert.ok(!c05Source.includes(token), `C05 server-client-js.mjs 不得再内联 ${token}`);
  }
});

test('R-CN-24 门禁 CLI 在当前 worktree 退出 0（含 look.css 源校验与 platform 扫描）', () => {
  const gate = path.join(skeletonRoot, 'governance/J03_rules/门禁/检查壳契约.mjs');
  const r = spawnSync(process.execPath, [gate], { cwd: path.resolve(skeletonRoot, '..'), encoding: 'utf8' });
  assert.equal(r.status, 0, `${r.stderr || r.stdout}`);
  assert.match(r.stdout, /platform 运行时壳耦合扫描 0 处/);
});
