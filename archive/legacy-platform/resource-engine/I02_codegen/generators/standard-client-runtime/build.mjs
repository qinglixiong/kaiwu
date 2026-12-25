// resource-engine/I02_codegen · 标准组件零构建浏览器运行时生成器
// 用法：node resource-engine/I02_codegen/generators/standard-client-runtime/build.mjs [--check] [--out <dir>]
// 产物：design-system/A08_rendering/generated/client-runtime/**（浏览器可直接 <script type="module"> 导入，无 Node 内建模块）
// 落位口径：产物随仓库入库（可逐字节比对、可干净检出复跑）；不放 dist/ 等被 .gitignore 排除的目录，
//   否则干净检出的 CI 缺产物 → --check 必红，违反「产物入库＝可重建」的单一事实源。
// 来源单一事实源：A01 标准声明式 API + A02 标准控制器 + A03 状态 + A05 表格纯计算 + A08 多宿主薄绑定 + A10 外观 CSS。
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKELETON = path.resolve(HERE, '../../../..');
const OUT_DIR = path.join(SKELETON, 'design-system/A08_rendering/generated/client-runtime');
const SCHEMA_VERSION = 'standard-client-runtime/1';

const STANDARD_NAMES = [
  'button', 'table', 'input', 'textarea', 'checkbox', 'select', 'field', 'dialog', 'tabs', 'tag', 'tooltip', 'toast', 'counter-badge', 'popover', 'menu',
];
const A02_CONTROLLERS = [
  ['button', 'createButtonController'],
  ['table', 'createTableController'],
  ['input', 'createInputController'],
  ['select', 'createSelectController'],
  ['dialog', 'createDialogController'],
  ['tabs', 'createTabsController'],
  ['tooltip', 'createTooltipController'],
  ['toast', 'createToastController'],
  ['popover', 'createPopoverController'],
  ['menu', 'createMenuController'],
];
const A08_FILES = ['standard.mjs', 'standard-dom.mjs', 'standard-bindings.mjs', 'vnode-translators.mjs', 'string.mjs', 'table-dom.mjs', 'deploy.mjs', 'hydrate.mjs', 'hydrate-table.mjs', 'overlay.mjs', 'overlay-helpers.mjs'];

function read(rel, skeleton = SKELETON) {
  return fs.readFileSync(path.join(skeleton, rel), 'utf8');
}

function rewriteAliases(code) {
  return code
    .replace(/(['"])#a01\1/g, "'../a01/index-browser.mjs'")
    .replace(/(['"])#a02\1/g, "'../a02/index-browser.mjs'")
    .replace(/(['"])#a03\1/g, "'../a03/index.mjs'")
    .replace(/(['"])#a05\1/g, "'../a05/index.mjs'");
}

function listMjs(dir) {
  const out = [];
  const walk = (cur, prefix = '') => {
    for (const ent of fs.readdirSync(path.join(dir, cur), { withFileTypes: true })) {
      const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(`${cur}/${ent.name}`, rel);
      else if (ent.name.endsWith('.mjs')) out.push(rel);
    }
  };
  walk('');
  return out.sort();
}

/* 相对依赖闭包：被复制的源文件可能引用同目录/子目录的辅助文件（如 A02 table 控制器引用的
   ./table-controller-helpers.mjs）。浏览器运行时是零构建产物，没有打包器解析依赖，
   漏拷一个相对依赖就会在浏览器里直接报「无法解析相对导入」。故按引用关系补齐闭包。 */
function collectRelativeDeps(content) {
  return [...String(content).matchAll(/from\s+['"](\.[^'"]+)['"]/g)].map((m) => m[1]);
}

function copyRelativeClosure(copied, put, skeleton) {
  const done = new Set(copied.map((c) => c.dest));
  const queue = [...copied];
  while (queue.length) {
    const item = queue.shift();
    const deps = collectRelativeDeps(item.content);
    for (const dep of deps) {
      if (!dep.endsWith('.mjs')) continue;
      const srcRel = path.posix.join(path.posix.dirname(item.src), dep);
      const dest = path.posix.join(path.posix.dirname(item.dest), path.posix.normalize(dep).replace(/^\.\//, ''));
      if (done.has(dest)) continue;
      let content;
      try { content = rewriteAliases(read(srcRel, skeleton)); } catch { continue; }
      done.add(dest);
      put(dest, content);
      queue.push({ src: srcRel, dest, content });
    }
  }
}

export function collectClientRuntimeFiles(skeleton = SKELETON) {
  const files = new Map();
  const copied = [];
  const put = (dest, content) => { files.set(dest, content); return content; };
  const copy = (srcRel, dest) => copied.push({ src: srcRel, dest, content: put(dest, rewriteAliases(read(srcRel, skeleton))) });

  // A01：VNode 协议 + 参数校验 + 15 个标准声明式组件（浏览器入口不碰 JSON 清单）
  put('a01/headless/vnode.mjs', read('app-shell/A01_view/src/headless/vnode.mjs', skeleton));
  put('a01/standard-props.mjs', read('app-shell/A01_view/src/standard-props.mjs', skeleton));
  for (const name of STANDARD_NAMES) {
    put(`a01/${name}.mjs`, rewriteAliases(read(`app-shell/A01_view/src/${name}.mjs`, skeleton)));
  }
  // 标准布局原语 Row 与标准组件同源，但不进入标准交互组件清单
  put('a01/row.mjs', rewriteAliases(read('app-shell/A01_view/src/row.mjs', skeleton)));
  put('a01/index-browser.mjs', [
    '// @generated 标准组件在浏览器侧的 A01 公开面（只导出结构声明，不含 Node/JSON 清单）',
    "export { h, fragment, portal, cls } from './headless/vnode.mjs';",
    ...STANDARD_NAMES.map((n) => {
      const id = n.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
      return `import { ${id} } from './${n}.mjs';`;
    }),
    ...STANDARD_NAMES.map((n) => {
      const id = n.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
      return `export { ${id} } from './${n}.mjs';`;
    }),
    "export { Row } from './row.mjs';",
    `export const STANDARD_COMPONENTS = Object.freeze({`,
    ...STANDARD_NAMES.map((n) => {
      const id = n.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
      return `  '${n}': ${id},`;
    }),
    '});',
    '',
  ].join('\n'));

  // A02：标准控制器（只复制标准控制器与无头控制器内核）
  put('a02/headless/core.mjs', read('design-system/A02_interaction/src/headless/core.mjs', skeleton));
  for (const [name] of A02_CONTROLLERS) {
    copy(`design-system/A02_interaction/src/${name}.mjs`, `a02/${name}.mjs`);
  }
  put('a02/index-browser.mjs', [
    '// @generated 标准控制器浏览器出口',
    ...A02_CONTROLLERS.map(([file, fn]) => `export { ${fn} } from './${file}.mjs';`),
    '',
  ].join('\n'));

  // A03：状态模型全量（纯 reducer/store，无 Node 依赖）
  for (const rel of listMjs(path.join(skeleton, 'client-runtime/A03_state/src'))) {
    put(`a03/${rel}`, rewriteAliases(read(`client-runtime/A03_state/src/${rel}`, skeleton)));
  }

  // A05：表格纯计算（A01/A02/A03 的表格逻辑依赖）
  put('a05/index.mjs', rewriteAliases(read('client-runtime/A05_compute/src/index.mjs', skeleton)));
  for (const rel of listMjs(path.join(skeleton, 'client-runtime/A05_compute/src/table'))) {
    put(`a05/table/${rel}`, rewriteAliases(read(`client-runtime/A05_compute/src/table/${rel}`, skeleton)));
  }

  // A08：标准运行时 + DOM/React/Vue/WebComponents 薄绑定 + 部署适配 + 纯翻译器
  for (const file of A08_FILES) {
    copy(`design-system/A08_rendering/src/${file}`, `a08/${file}`);
  }

  // 统一入口
  put('index.mjs', [
    '// @generated 标准组件浏览器运行时入口（零依赖 ESM；静态站/SSR/Serverless/Edge 共用同一份无头内核）',
    "export { STANDARD_COMPONENTS, h, fragment, portal, cls } from './a01/index-browser.mjs';",
    ...STANDARD_NAMES.map((n) => {
      const id = n.split('-').map((s) => s.charAt(0).toUpperCase() + s.slice(1)).join('');
      return `export { ${id} } from './a01/index-browser.mjs';`;
    }),
    "export { Row } from './a01/index-browser.mjs';",
    ...A02_CONTROLLERS.map(([, fn]) => `export { ${fn} } from './a02/index-browser.mjs';`),
    "export {",
    "  STANDARD_COMPONENT_NAMES, createStandardController, resolveStandardProps,",
    "  renderStandardVNode, renderStandardToString, isStandardComponent,",
    "} from './a08/standard.mjs';",
    "export { mountStandard, renderStandardToDom } from './a08/standard-dom.mjs';",
    "export {",
    "  createStandardReactBindings, createStandardVueBindings,",
    "  defineStandardElement, defineStandardElements,",
    "} from './a08/standard-bindings.mjs';",
    "export {",
    "  renderStaticDocument, renderStaticPage,",
    "  createFetchHandler, createCloudFunctionHandler, createEdgeHandler,",
    "} from './a08/deploy.mjs';",
    "export { hydrateStandard } from './a08/hydrate.mjs';",
    '',
  ].join('\n'));

  // 单文件样式：A10 令牌 + 主题 + 15 个标准组件 look.css（静态站/云函数直接内联或作为 CDN 资源）
  const lookCss = STANDARD_NAMES.map((name) => {
    const rel = `design-system/A10_design_system/components/${name}/default/look.css`;
    return `/* ---- A10 ${name}/default/look.css ---- */\n${read(rel, skeleton)}`;
  }).join('\n') + '\n/* ---- A10 layout/row/default/look.css ---- */\n' + read('design-system/A10_design_system/layout/row/default/look.css', skeleton);
  const tokensCss = read('design-system/A10_design_system/tokens/generated/tokens.css', skeleton);
  const themesCss = fs.existsSync(path.join(skeleton, 'design-system/A10_design_system/tokens/generated/themes.css'))
    ? read('design-system/A10_design_system/tokens/generated/themes.css', skeleton) : '';
  put('standard.css', `/* @generated 标准组件外观样式（A10 单一事实源） */\n${tokensCss}\n${themesCss}\n${lookCss}\n`);

  /* 补齐相对依赖闭包（浏览器零构建：无打包器解析 import） */
  copyRelativeClosure(copied, put, skeleton);

  /* 落位命名对齐平台层目录约定：运行时镜像目录用层目录名（A01_view…），
     免得在目录显示名词典里重复登记层码副本（层名真源＝§三 层表）。 */
  const DIR_RENAME = { a01: 'A01_view', a02: 'A02_interaction', a03: 'A03_state', a05: 'A05_compute', a08: 'A08_rendering' };
  const renamed = new Map();
  for (const [k, v] of files) {
    const nk = k.replace(/^(a01|a02|a03|a05|a08)\//, (m, d) => `${DIR_RENAME[d]}/`);
    const nv = v.replace(/(['"])(\.\.\/|\.\/)(a01|a02|a03|a05|a08)\//g, (m, q, pre, d) => `${q}${pre}${DIR_RENAME[d]}/`);
    renamed.set(nk, nv);
  }

  return renamed;
}

function hashFiles(files) {
  const h = crypto.createHash('sha256');
  for (const [rel, content] of [...files.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    h.update(`${SCHEMA_VERSION}\n${rel}\n${content}\n`);
  }
  return h.digest('hex').slice(0, 16);
}

function sweep(dir, expected) {
  if (!fs.existsSync(dir)) return;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, ent.name);
    const rel = path.relative(OUT_DIR, abs).split(path.sep).join('/');
    if (ent.isDirectory()) sweep(abs, expected);
    else if (!expected.has(rel)) fs.unlinkSync(abs);
  }
  if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}

function main() {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const outIdx = args.indexOf('--out');
  const outDir = outIdx >= 0 && args[outIdx + 1] ? path.resolve(args[outIdx + 1]) : OUT_DIR;
  const files = collectClientRuntimeFiles();
  const hash = hashFiles(files);
  if (check) {
    const mismatches = [];
    for (const [rel, content] of files) {
      const abs = path.join(outDir, rel);
      if (!fs.existsSync(abs) || fs.readFileSync(abs, 'utf8') !== content) mismatches.push(rel);
    }
    if (fs.existsSync(outDir)) {
      const actual = [];
      const walk = (dir, prefix = '') => {
        for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
          const rel = prefix ? `${prefix}/${ent.name}` : ent.name;
          if (ent.isDirectory()) walk(path.join(dir, ent.name), rel);
          else actual.push(rel);
        }
      };
      walk(outDir);
      for (const rel of actual) if (!files.has(rel)) mismatches.push(`多余文件:${rel}`);
    }
    if (mismatches.length) {
      console.error(`标准组件客户端运行时生成物不一致（hash ${hash}）：\n${mismatches.slice(0, 20).join('\n')}`);
      console.error('请运行：node platform/resource-engine/I02_codegen/generators/standard-client-runtime/build.mjs');
      process.exit(1);
    }
    console.log(`标准客户端运行时生成物一致（${files.size} 文件，hash ${hash}）`);
    return;
  }
  fs.rmSync(outDir, { recursive: true, force: true });
  for (const [rel, content] of files) {
    const abs = path.join(outDir, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, content);
  }
  sweep(outDir, files);
  console.log(`已生成标准客户端运行时：${files.size} 文件 → ${path.relative(SKELETON, outDir)}（hash ${hash}）`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
