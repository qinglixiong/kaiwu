#!/usr/bin/env node
// 门禁：无头组件内化与多宿主薄绑定（A01 契约/渲染 · A02 控制器 · A08 宿主 · I02 生成器）
// 用法：node governance/J03_rules/门禁/检查组件内化.mjs [--strict]
// 校验：① 单一契约清单与外观引用真实在位（look 文件存在且 classes 根类有定义）；② A01/A02 无头内核零框架/零 DOM 依赖；
//       ③ A08 不直连框架包；④ I02 生成的 React/Vue/WebComponents 薄绑定与契约一致（哈希防手改）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const strict = process.argv.includes('--strict');
const errors = [];
const warnings = [];
const rel = (p) => path.relative(root, p);
const read = (p) => fs.readFileSync(p, 'utf8');
const stripComments = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');

const manifestFile = path.join(root, 'app-shell/A01_view/contracts/headless-components.json');

if (!fs.existsSync(manifestFile)) {
  console.error(`✗ 缺少无头组件契约清单：${rel(manifestFile)}`);
  process.exit(1);
}
let manifest;
try { manifest = JSON.parse(read(manifestFile)); } catch (e) { console.error(`✗ 契约清单 JSON 解析失败：${e.message}`); process.exit(1); }
const comps = manifest.components ?? {};
const names = Object.keys(comps).sort();
if (!names.length) errors.push('契约清单 components 为空');

// ① 与设计系统外观一一对应（真实校验，不再靠目录存在与否放行）
//   标准 13 组件：A10 components/<name>/default 的清单与 look.css 必须在位；
//   内核 27 组件：外观唯一登记＝A10 registry/kernel-appearance.json（样式表存在且 styled 根类在该样式表中有定义）。
const a10ComponentsDir = path.join(root, 'design-system/A10_design_system/components');
const standardComponentNames = fs.existsSync(a10ComponentsDir)
  ? fs.readdirSync(a10ComponentsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(a10ComponentsDir, d.name, 'default', 'manifest.json')))
    .map((d) => d.name).sort()
  : [];
if (!standardComponentNames.length) errors.push(`A10 组件目录为空或缺 default/manifest.json：${rel(a10ComponentsDir)}`);
for (const n of standardComponentNames) {
  const look = path.join(a10ComponentsDir, n, 'default', 'look.css');
  if (!fs.existsSync(look)) errors.push(`标准组件 ${n} 缺外观样式：${rel(look)}`);
}

// ② 与运行时实现一一对应（A01 渲染 + A02 控制器）
let A01, A02, A08;
try {
  A01 = await import(pathToFileURL(path.join(root, 'app-shell/A01_view/src/index.mjs')).href);
  A02 = await import(pathToFileURL(path.join(root, 'design-system/A02_interaction/src/index.mjs')).href);
  A08 = await import(pathToFileURL(path.join(root, 'design-system/A08_rendering/src/index.mjs')).href);
} catch (e) {
  console.error(`✗ 无头组件实现导入失败：${e.message}`);
  process.exit(1);
}
const implNames = [...A01.COMPONENT_NAMES].sort();
if (JSON.stringify(implNames) !== JSON.stringify(names)) {
  errors.push(`A01 渲染器注册表与契约不一致：缺 [${names.filter((n) => !implNames.includes(n)).join('、')}] / 多 [${implNames.filter((n) => !names.includes(n)).join('、')}]`);
}
const NATIVE_SEMANTIC = new Set(['button']); // 原生 button 自带键盘/激活语义，无需控制器
for (const n of names) {
  const c = comps[n];
  for (const key of ['zh', 'kind', 'render', 'root', 'appearance', 'props', 'states', 'events', 'aria']) {
    if (c[key] === undefined) errors.push(`${n} 契约缺字段 ${key}`);
  }
  if (c.render !== `render${n.charAt(0).toUpperCase()}${n.slice(1)}`) errors.push(`${n} render 命名不符约定：${c.render}`);
  if (c.controller) {
    if (typeof A02.headless?.[c.controller] !== 'function') errors.push(`${n} 声明控制器 ${c.controller} 但 A02 无此导出`);
  } else if (c.kind === 'interactive' && !NATIVE_SEMANTIC.has(n)) {
    errors.push(`${n} 为交互组件但既无控制器也非原生语义组件`);
  }
  if (c.kind === 'display' && c.controller) errors.push(`${n} 为展示组件却有控制器 ${c.controller}`);
  if (c.kind === 'interactive' && !(c.events?.length > 0)) errors.push(`${n} 交互组件未声明 events`);
  for (const [pname, pdef] of Object.entries(c.props ?? {})) {
    if (!pdef || typeof pdef.type !== 'string') errors.push(`${n}.props.${pname} 缺 type`);
  }
  for (const cb of c.callbacks ?? []) {
    if (!(cb in (c.props ?? {}))) errors.push(`${n} callbacks.${cb} 未在 props 中声明`);
  }
}

// ③ 内核纯性：A01/A02 无头源码不得引框架/Node 内建/DOM 全局；A08 不得引框架包
const frameworkWords = /\b(react|react-dom|vue|preact|svelte|solid-js|@angular|lit|jquery)\b/i;
function checkImports(dir, label, opts) {
  if (!fs.existsSync(dir)) return;
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
  for (const f of walk(dir)) {
    if (!/\.(mjs|js|ts|tsx)$/.test(f)) continue;
    const src = stripComments(read(f));
    const importRe = /(?:import|export)\s+(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)/g;
    let m;
    while ((m = importRe.exec(src))) {
      const spec = m[1] ?? m[2];
      if (spec.startsWith('.')) continue;
      if (opts.allowAliases && /^#a0\d$/.test(spec)) continue;
      errors.push(`${rel(f)} 存在不允许的导入：${spec}（${label}）`);
    }
    if (opts.noFramework && frameworkWords.test(src)) errors.push(`${rel(f)} 源码出现框架词（${label}）`);
    if (opts.noDom && /\b(document|window|navigator|HTMLElement|customElements|localStorage)\b/.test(src)) {
      errors.push(`${rel(f)} 同时碰了 DOM 全局（${label} 应为纯逻辑/纯渲染）`);
    }
    if (opts.noNode && /['"]node:/.test(src)) errors.push(`${rel(f)} 引用了 node: 内建（${label}）`);
  }
}
checkImports(path.join(root, 'app-shell/A01_view/src/headless'), 'A01 渲染模型（框架无关）', { noDom: true, noNode: true, noFramework: true });
checkImports(path.join(root, 'design-system/A02_interaction/src/headless'), 'A02 行为内核（框架无关）', { noDom: true, noNode: true, noFramework: true });
checkImports(path.join(root, 'design-system/A08_rendering/src'), 'A08 宿主绑定（只准 #a01/#a02 与相对导入）', { allowAliases: true });
checkImports(path.join(root, 'design-system/A08_rendering/bindings'), 'A08 生成薄绑定', { allowAliases: true });

// ④ 生成物一致（I02 生成器）
try {
  execFileSync(process.execPath, ['resource-engine/I02_codegen/generators/headless-bindings/build.mjs', '--check'], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
} catch (e) {
  errors.push(`I02 无头薄绑定生成物过期或被手改：${String(e.stderr || e.stdout || e.message).trim().split('\n').slice(-1)[0]}`);
}
for (const host of ['react', 'vue', 'web-component']) {
  const f = path.join(root, `design-system/A08_rendering/bindings/${host}/components.mjs`);
  if (!fs.existsSync(f)) { errors.push(`缺少生成绑定：${rel(f)}`); continue; }
  const src = read(f);
  if (!src.includes('@generated') || !src.includes('manifest-sha256:')) errors.push(`${rel(f)} 缺生成头/哈希`);
}
try {
  execFileSync(process.execPath, ['resource-engine/I02_codegen/generators/standard-client-runtime/build.mjs', '--check'], { cwd: root, stdio: 'pipe', encoding: 'utf8' });
} catch (e) {
  errors.push(`I02 标准客户端运行时生成物过期或被手改：${String(e.stderr || e.stdout || e.message).trim().split('\n').slice(-1)[0]}`);
}
const kernelAppearanceFile = path.join(root, 'design-system/A10_design_system/registry/kernel-appearance.json');
if (!fs.existsSync(kernelAppearanceFile)) errors.push('缺少内核外观统一登记：design-system/A10_design_system/registry/kernel-appearance.json');
else {
  try {
    const ka = JSON.parse(read(kernelAppearanceFile));
    const kaNames = Object.keys(ka.components ?? {}).sort();
    if (JSON.stringify(kaNames) !== JSON.stringify(names)) errors.push('A10 kernel-appearance.json 与内核组件契约不一致');
    /* 外观真实校验：登记的样式表必须存在，且 styled 根类必须在该样式表中有定义（否则外观声明形同虚设） */
    const sheets = ka.stylesheets ?? {};
    const sheetText = new Map();
    for (const [key, def] of Object.entries(sheets)) {
      const abs = path.join(root, def.path ?? '');
      if (!fs.existsSync(abs)) { errors.push(`内核外观登记的样式表不存在：${def.path}`); continue; }
      sheetText.set(key, read(abs));
    }
    for (const [n, def] of Object.entries(ka.components ?? {})) {
      if (def.stylesheet && !sheetText.has(def.stylesheet)) errors.push(`${n} 引用了未登记的样式表 ${def.stylesheet}`);
      const text = def.stylesheet ? sheetText.get(def.stylesheet) ?? '' : '';
      for (const cls of def.styled ?? []) {
        if (!text.includes(`.${cls}`)) errors.push(`${n} 声明的样式类 .${cls} 未在 ${def.stylesheet} 中定义`);
      }
    }
  } catch (e) { errors.push(`kernel-appearance.json 解析失败：${e.message}`); }
}
/* 标准组件期望集＝A10 组件目录（单一事实源），不写死个数：新增组件不必改门禁，缺一即红 */
const stdNames = [...(A08.STANDARD_COMPONENT_NAMES ?? [])].sort();
if (JSON.stringify(stdNames) !== JSON.stringify(standardComponentNames)) {
  errors.push(`A08 标准组件统一运行时与 A10 组件目录不一致：缺 [${standardComponentNames.filter((n) => !stdNames.includes(n)).join('、')}] / 多 [${stdNames.filter((n) => !standardComponentNames.includes(n)).join('、')}]`);
} else {
  const stdSample = {
    button: { props: {}, content: '保存' }, table: { props: { columns: [{ field: 'name', headerName: '名称' }], rows: [{ id: 1, name: '甲' }] } },
    input: { props: { placeholder: '请输入' } }, select: { props: { options: [{ value: 'a', label: 'A' }] } },
    field: { props: { label: '名称' } }, dialog: { props: { title: '标题', open: true }, content: '正文' },
    tabs: { props: { tabs: [{ id: 'a', label: 'A', panel: '甲' }] } }, tag: { props: { tone: 'brand' }, content: '标签' },
    tooltip: { props: { text: '提示' } }, toast: { props: { title: '成功', open: true }, content: '已保存' },
    'counter-badge': { props: { value: 3 } },
    checkbox: { props: { checked: true, label: '启用' } },
    textarea: { props: { placeholder: '请输入' } },
    popover: { props: { id: 'pop-internalize', label: '筛选条件', open: true }, content: '内容' },
    menu: { props: { id: 'menu-internalize', label: '操作', items: [{ id: 'a', label: 'A' }] } },
  };
  for (const n of A08.STANDARD_COMPONENT_NAMES) {
    try {
      const v = A08.renderStandardVNode(n, stdSample[n]);
      if (!v || typeof v.tag !== 'string') errors.push(`标准组件 ${n} 统一运行时未返回 VNode`);
      const s = A08.renderStandardToString(n, stdSample[n]);
      if (!s.startsWith('<')) errors.push(`标准组件 ${n} 字符串直出异常`);
    } catch (e) { errors.push(`标准组件 ${n} 统一运行时异常：${e.message}`); }
  }
}

// ⑤ 运行时等价冒烟：A08 能装配全部组件且名称与契约一致
const a08Names = [...A08.HEADLESS_NAMES].sort();
if (JSON.stringify(a08Names) !== JSON.stringify(names)) errors.push('A08 运行时可用组件集与契约不一致');
const sample = {
  table: { columns: [{ key: 'name', title: '名称', sortable: true }], rows: [{ id: 1, name: '甲' }], rowKey: 'id', selectable: true },
  tabs: { items: [{ value: 'a', label: 'A' }], panels: { a: 'A' }, defaultValue: 'a' },
  pagination: { count: 20 }, tree: { nodes: [{ id: 'r', name: '根' }] }, select: { items: ['a'] },
  menu: { items: [{ id: 'a', label: 'A' }] }, dialog: { defaultOpen: true, title: 't' }, sheet: { defaultOpen: true, title: 't' },
};
for (const n of names) {
  try {
    const props = { ...(sample[n] ?? {}) };
    const ctrl = A08.createComponentController(n, props);
    const v = A08.renderHeadless(n, { props, state: ctrl.getState(), dispatch: (ev) => ctrl.dispatch(ev) });
    if (v === null && !(n === 'dialog' || n === 'sheet')) errors.push(`${n} 渲染返回空`);
    if (v && typeof v.tag !== 'string') errors.push(`${n} 渲染未返回 VNode`);
    ctrl.destroy();
  } catch (e) {
    errors.push(`${n} 装配/渲染异常：${e.message}`);
  }
}

if (warnings.length) for (const w of warnings) console.warn(`⚠ ${w}`);
if (errors.length) {
  console.error(`✗ 无头组件内化门禁未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
  process.exit(1);
}
console.log(`✓ 无头组件内化与多宿主绑定：${names.length} 组件 · 契约/渲染/控制器/外观/生成物一致（0 红）`);
