// I03 跨层契约测试 · 样式所有权与级联（R-DS-24）：
// 1) 全局 html/body 基础排版只归宿主 C05 assets/app.css，壳/组件/迁入投影/桥接样式不得声明裸 html/body；
// 2) documentHtml 先加载宿主 /assets/app.css，再加载当前壳 look.css（壳外观由自身样式终局接管）；
// 3) 设置中心等宿主共享表面按内容密度排版（--text-title/--text-body/--text-caption），不得用 --text-heading/--text-control 抬高密度。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { h } from '#a01';
import { documentHtml, readCss } from '#c05';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const A10 = path.join(platformRoot, 'design-system/A10_design_system');
const assets = path.join(platformRoot, 'host/C05_composition_root/src/app/assets');
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '');
const BARE_ROOT = /(?:^|[};{\n])\s*(?:html|body)(?=\s*[,{])/;

test('全局基础样式唯一所有者：只有宿主 app.css 可写裸 html/body，壳/组件/迁入投影/桥接均不得泄漏', () => {
  const appCss = stripComments(fs.readFileSync(path.join(assets, 'app.css'), 'utf8'));
  const bodyRules = [...appCss.matchAll(/(?:^|[};{\n])\s*body\s*\{[^}]*\}/g)].map((m) => m[0]);
  assert.ok(bodyRules.length > 0, '宿主 app.css 缺 body 基础规则');
  assert.ok(bodyRules.some((r) => /font\s*:\s*var\(--text-body/.test(r)), '宿主 body 字号/字族须走 A10 --text-body');
  for (const f of ['headless-console.css', 'shell-bridge.css']) {
    const css = stripComments(fs.readFileSync(path.join(assets, f), 'utf8'));
    assert.ok(!BARE_ROOT.test(css), `${f} 不得声明裸 html/body（全局基础样式只归 app.css）`);
  }
  for (const shell of fs.readdirSync(path.join(A10, 'shells'), { withFileTypes: true }).filter((e) => e.isDirectory())) {
    const look = path.join(A10, 'shells', shell.name, 'look.css');
    if (!fs.existsSync(look)) continue;
    const css = stripComments(fs.readFileSync(look, 'utf8'));
    assert.ok(!BARE_ROOT.test(css), `shells/${shell.name}/look.css 不得声明裸 html/body`);
    assert.ok(!/(?:body|html)\s*\{[^}]*font\s*:/.test(css), `shells/${shell.name}/look.css 不得接管全局排版`);
  }
  const compDir = path.join(A10, 'components');
  for (const comp of fs.readdirSync(compDir, { withFileTypes: true }).filter((e) => e.isDirectory())) {
    for (const variant of fs.readdirSync(path.join(compDir, comp.name), { withFileTypes: true }).filter((e) => e.isDirectory())) {
      const look = path.join(compDir, comp.name, variant.name, 'look.css');
      if (!fs.existsSync(look)) continue;
      const css = stripComments(fs.readFileSync(look, 'utf8'));
      assert.ok(!BARE_ROOT.test(css), `components/${comp.name}/${variant.name}/look.css 不得声明裸 html/body`);
    }
  }
});

test('迁入投影不再以全局 body 覆盖 A10 排版：readCss 输出不得回退到 --hs-s-font-family-text 全局字族', () => {
  const css = readCss(platformRoot, []);
  assert.ok(!/body\s*\{[^}]*--hs-s-font-family-text/.test(css), 'readCss 仍输出全局 body 字族覆盖');
  assert.ok(!/(?:^|[};{\n])\s*body\s*\{/.test(stripComments(fs.readFileSync(path.join(assets, 'headless-console.css'), 'utf8'))), 'headless-console.css 不得再保留 body 规则');
});

test('readCss 级联：兼容桥接先于迁入投影与 A10 标准外观，规范化样式终局接管', () => {
  const css = readCss(platformRoot, []);
  const bridgeIdx = css.indexOf('/* shell-bridge.css */');
  const headlessIdx = css.indexOf('/* headless-console.css */');
  const lookIdx = css.indexOf('/* look.css */');
  assert.ok(bridgeIdx >= 0, 'readCss 缺 shell-bridge.css');
  assert.ok(headlessIdx > bridgeIdx, 'shell-bridge.css 必须先于 headless-console.css 加载，迁入投影的规范化样式终局接管');
  assert.ok(lookIdx > headlessIdx, 'A10 组件/布局 look.css 必须在迁入投影之后加载');
});

test('帮助文章容器与页签布局归规范化样式所有，桥接层不得用 0 横向 padding 贴边覆盖', () => {
  const bridge = stripComments(fs.readFileSync(path.join(assets, 'shell-bridge.css'), 'utf8'));
  assert.ok(!/\.hs-help-article\s*\{/.test(bridge), '桥接层不得整块覆盖 .hs-help-article 的内边距与布局');
  assert.ok(!/\.hs-help-article:last-child\s*\{/.test(bridge), '桥接层不得裁掉帮助文章卡片的底边框');
  assert.ok(!/\.hs-tabs-list\s*\{/.test(bridge), '桥接层不得再覆盖 .hs-tabs-list 布局');
  assert.ok(!/\.hs-tabs-trigger\s*\{/.test(bridge), '桥接层不得再用硬编码字号/间距覆盖 .hs-tabs-trigger');
  const headless = fs.readFileSync(path.join(assets, 'headless-console.css'), 'utf8');
  assert.match(headless, /\.hs-help-article\{[^}]*padding:var\(--hs-s-space-section\)/, '迁入投影须为帮助文章卡片提供标准区块内边距');
});

test('级联顺序：documentHtml 先加载宿主 app.css，再加载当前壳 look.css，壳外观由自身样式终局接管', () => {
  const html = documentHtml({
    title: '样式所有权验收',
    config: { name: '开物', design: { shell: 'retiehe', theme: 'cockpit' } },
    body: h('div', {}, '正文'),
    sprite: '',
    project: { id: 'demo', title: '演示项目', shell: 'retiehe', theme: 'cockpit' },
    settings: null,
  });
  const hostIdx = html.indexOf('/assets/app.css');
  const shellIdx = html.indexOf('/framework/a10/shells/retiehe/look.css');
  assert.ok(hostIdx >= 0, '缺宿主 app.css 链接');
  assert.ok(shellIdx >= 0, '缺 retiehe 壳 look.css 链接');
  assert.ok(hostIdx < shellIdx, 'app.css 必须在壳 look.css 之前加载（壳外观最后接管）');
});

test('共享表面排版密度：设置中心弹层/标题/导航/控件消费内容密度令牌，不使用页面级 --text-heading/--text-control', () => {
  const css = stripComments(fs.readFileSync(path.join(assets, 'app.css'), 'utf8'));
  const settingsBlocks = [...css.matchAll(/(\.settings-[^{]+)\{([^}]*)\}/g)];
  assert.ok(settingsBlocks.length >= 8, '设置中心样式缺失或未按 settings-* 命名');
  for (const [, selector, body] of settingsBlocks) {
    assert.ok(!/--text-(?:heading|control)/.test(body), `${selector.trim()} 使用页面级排版令牌，须按内容密度用 --text-title/--text-body/--text-caption`);
  }
  const block = (selector) => {
    const m = css.match(new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
    return m ? m[1] : '';
  };
  assert.match(block('.settings-dialog'), /font\s*:\s*var\(--text-body/, '设置弹层须与项目正文同密度 --text-body');
  assert.match(block('.settings-title'), /font\s*:\s*var\(--text-title/, '设置标题须对齐项目页标题 --text-title');
  assert.match(block('.settings-nav-item'), /font\s*:\s*var\(--text-body/, '设置导航项须用 --text-body');
  assert.match(block('.settings-option'), /font\s*:\s*var\(--text-body/, '设置选项须用 --text-body');
  assert.match(block('.settings-btn'), /font\s*:\s*var\(--text-body/, '设置按钮须用 --text-body');
});



test('设置中心全量对标历史项目：五分类/个人中心改姓名+页内改密+退出/通用密度/快捷键/关于', () => {
  const settingsSrc = fs.readFileSync(path.join(platformRoot, 'host/C05_composition_root/src/app/settings-center.mjs'), 'utf8');
  for (const id of ['general', 'appearance', 'account', 'shortcuts', 'about']) {
    assert.ok(settingsSrc.includes(`id: '${id}'`), `SETTINGS_SECTIONS 缺 ${id}`);
  }
  assert.ok(settingsSrc.includes("action: '/account/profile'"), '个人中心缺改名表单');
  assert.ok(settingsSrc.includes("action: '/account/password'"), '个人中心缺页内改密表单');
  assert.ok(settingsSrc.includes("action: '/logout'"), '个人中心缺退出登录');
  assert.ok(settingsSrc.includes('data-density-mode'), '通用面板缺界面密度');
  const css = fs.readFileSync(path.join(assets, 'app.css'), 'utf8');
  assert.ok(css.includes('@media (max-width: 640px)'), '设置中心窄屏断点应为共享 compact=640');
  assert.ok(css.includes('safe-area-inset-bottom'), '设置弹层缺安全区补丁');
  assert.ok(css.includes('pointer: coarse'), '缺粗指针透明热区外扩');
});

test('跨端响应式契约：断点单一来源、字号锁定、viewports 基准与设置弹层居中形态', () => {
  const rcPath = path.join(A10, 'geometry/responsive/contract.json');
  const rc = JSON.parse(fs.readFileSync(rcPath, 'utf8'));
  assert.equal(rc.$schema, 'a10/responsive-contract@1');
  assert.deepEqual(rc.viewports, { mobile: 390, tablet: 768, desktop: 1440 });
  assert.equal(rc.invariants.fontSizeLockedAcrossViewports, true);
  assert.equal(rc.invariants.layoutReflowOnly, true);
  assert.equal(rc.invariants.mediaQueryFontSizeForbidden, true);
  assert.equal(rc.invariants.touchTargetMinPx, 44);
  assert.equal(rc.invariants.touchHitExpansion, 'transparent');
  assert.equal(rc.invariants.viewportFit, 'cover');
  assert.equal(rc.surfaces.settings.breakpoint, 'compact');
  assert.equal(rc.surfaces.settings.formFactor, 'centered-dialog');
  const http = fs.readFileSync(path.join(platformRoot, 'host/C05_composition_root/src/app/server-http.mjs'), 'utf8');
  const tags = [...http.matchAll(/<meta name="viewport"[^>]*>/g)].map((m) => m[0]);
  assert.ok(tags.length >= 3 && tags.every((t) => t.includes('viewport-fit=cover')), '每个 HTML 模板的 viewport 都应带 viewport-fit=cover');
});
