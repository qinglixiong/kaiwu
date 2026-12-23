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
