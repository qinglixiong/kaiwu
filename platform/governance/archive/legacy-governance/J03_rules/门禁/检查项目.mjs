#!/usr/bin/env node
// 门禁：项目层规范与统一装配（项目是主体、平台是可复用能力库；projects/ 目录即独立项目；平台只按目录发现，不硬编码项目名）
// 结构门禁随新口径同步改写（第 12 条），口径派生自 `准入定义.json`：
//   旧形态（存在 project.json）保留原有全部校验不降级；新形态（package.json + frontend/backend/contracts/，
//   无 project.json）将项目顶层与内部结构判定委托给 检查准入定义.mjs 的 checkProjectDir（单一事实源，不复制词表）。
// 用法：node governance/J03_rules/门禁/检查项目.mjs [--self-test]
//   --self-test：形态分轨与挂载校验正/负例自测
// 约束：① projects/<id> 按形态分轨：旧形态 project.json / modules/{business,manage}/<模块>/module.json / pages/<页>/{page.json,view.mjs} / server.mjs / tests；
//          新形态由 checkProjectDir 按 准入定义.json 判定顶层与内部结构
//       ② id 等于目录名、无嵌套 .git、各自顶层只允许对应形态约定条目
//       ③ 项目只经 #别名、项目内相对路径或 node: 内建引用（不逃出项目根、不互引、不写裸包名）
//       ④ skeleton 运行时不写死项目名（组合根零项目引用）
//       ⑤ shell.config.mjs 是本仓开发/交付的统一装配开关：design.theme 存在、apps.mount 项目/分区有效、dev 端口不与 example 冲突
//       ⑥ 根 package.json 的公开面 imports 映射指向 ./platform/<system>/<layer>/src/index.mjs 且真实存在
//       ⑦ 项目主体口径（ADR-0047）：现行文档/模板/系统总览不得写“长在平台/属于平台”，须写明项目为主体、平台系统按需选用
//       ⑧ project.json 可选键 recipe/experimentalAcknowledgements 的类型与格式；项目源码门面边界：已开门面系统只准 #platform/<system>，#platform/<system> 须为已登记门面（ADR-0048/R-ARCH-10）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { checkProjectDir, loadDefinition, loadManifest } from './检查准入定义.mjs';
import { legacyOutDirMatchesHead } from './lib/项目形态.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const skeletonRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(skeletonRoot, '..');
const errors = [];
const rel = (p) => path.relative(repoRoot, p).split(path.sep).join('/');
const readJson = (file, label) => {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { errors.push(`${label} 无法解析为 JSON：${e.message}`); return null; }
};
const walk = (dir, out = []) => {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.name === 'node_modules' || e.name === 'data' || e.name === '.git') continue;
    if (e.isDirectory()) walk(abs, out);
    else out.push(abs);
  }
  return out;
};

/* project.json 允许键白名单：新增可选键须同步此处与错误提示；语义校验分别归 检查系统装配.mjs（systems/ack）与 检查配方.mjs（recipe 存在性/一致性） */
const PROJECT_JSON_ALLOWED_KEYS = new Set([
  'id', 'title', 'icon', 'order', 'description', 'runtime', 'entry', 'defaultRoute',
  'shell', 'theme', 'derived', 'extraLayers', 'systems', 'systemReservations',
  'recipe', 'experimentalAcknowledgements',
]);
const RECIPE_ID_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SYSTEM_NAME_RE = /^[a-z0-9][a-z0-9-]*$/;
const SPEC_RE = /(?:from\s+|import\s*\(\s*|import\s+)['"]([^'"]+)['"]/g;
function validateProjectManifest(id, manifest) {
  const out = [];
  for (const key of Object.keys(manifest)) {
    if (!PROJECT_JSON_ALLOWED_KEYS.has(key)) {
      out.push(`projects/${id}/project.json 含未允许键 "${key}"（允许键：${[...PROJECT_JSON_ALLOWED_KEYS].join('、')}）`);
    }
  }
  if (manifest.recipe !== undefined && (typeof manifest.recipe !== 'string' || !RECIPE_ID_RE.test(manifest.recipe))) {
    out.push(`projects/${id}/project.json recipe 必须是 kebab-case 字符串（小写字母/数字/连字符，如 admin-crud；配方是否存在与一致性由 检查配方.mjs 校验）`);
  }
  const ack = manifest.experimentalAcknowledgements;
  if (ack !== undefined) {
    if (typeof ack !== 'object' || ack === null || Array.isArray(ack)) {
      out.push(`projects/${id}/project.json experimentalAcknowledgements 必须是对象：键为系统名、值为非空字符串理由`);
    } else {
      for (const [sys, reason] of Object.entries(ack)) {
        if (!SYSTEM_NAME_RE.test(sys)) out.push(`projects/${id}/project.json experimentalAcknowledgements 键 "${sys}" 必须是合法系统名（kebab-case）`);
        if (typeof reason !== 'string' || !reason.trim()) out.push(`projects/${id}/project.json experimentalAcknowledgements.${sys} 必须是非空字符串理由`);
      }
    }
  }
  return out;
}

/* ① 根装配件与目录 */
for (const f of ['shell.config.mjs', '启动.mjs', 'package.json']) {
  if (!fs.existsSync(path.join(repoRoot, f))) errors.push(`缺少根装配件：${f}`);
}
const projectsRoot = path.join(repoRoot, 'projects');
if (!fs.existsSync(projectsRoot)) errors.push('缺少 projects/ 独立项目区（一项目一目录）');
const projectDirs = fs.existsSync(projectsRoot)
  ? fs.readdirSync(projectsRoot, { withFileTypes: true }).filter((e) => e.isDirectory() && !e.name.startsWith('.') && e.name !== 'node_modules').map((e) => e.name).sort()
  : [];
if (!projectDirs.length) errors.push('projects/ 下没有任何项目目录');

/* ⑥ 公开面 imports（唯一根 package.json，由 imports-map 生成器投影） */
const rootPkg = readJson(path.join(repoRoot, 'package.json'), 'package.json');
const rootImports = rootPkg?.imports ?? {};
if (rootImports['#shell-config'] !== './shell.config.mjs') errors.push('根 package.json imports 应包含 "#shell-config": "./shell.config.mjs"（供项目测试读取唯一装配开关）');
for (const [alias, target] of Object.entries(rootImports)) {
  if (alias === '#shell-config') continue;
  if (alias.startsWith('#platform/')) {
    const sys = alias.slice('#platform/'.length);
    if (!/^[a-z0-9][a-z0-9-]*$/.test(sys)) { errors.push(`根 package.json imports 出现非法系统门面别名：${alias}`); continue; }
    const expected = `./platform/${sys}/index.mjs`;
    if (String(target) !== expected) errors.push(`系统门面别名 ${alias} 应指向 ${expected}，实际 ${target}`);
    if (!fs.existsSync(path.resolve(repoRoot, String(target)))) errors.push(`imports ${alias} 指向不存在的文件：${target}`);
    continue;
  }
  if (!/^#[a-j]\d{2}$/.test(alias)) { errors.push(`根 package.json imports 出现非层码别名：${alias}`); continue; }
  if (!String(target).startsWith('./platform/')) errors.push(`根 package.json imports ${alias} 应指向 ./platform/<system>/<layer>/src/index.mjs，实际 ${target}`);
  if (!fs.existsSync(path.resolve(repoRoot, String(target)))) errors.push(`imports ${alias} 指向不存在的文件：${target}`);
}

/* 系统门面索引：catalog.json 中带 kaiwu.dev/system-entry 注解的系统才算已登记门面（ADR-0048/R-ARCH-10） */
const catalog = readJson(path.join(skeletonRoot, 'governance/J02_docs/software-catalog/catalog.json'), 'software-catalog/catalog.json');
const facadeSystems = new Set();
const layerToFacadeSystem = new Map();
if (catalog) {
  for (const e of catalog.entities ?? []) {
    if (e.kind === 'System' && e.metadata?.annotations?.['kaiwu.dev/system-entry']) facadeSystems.add(e.metadata.name);
  }
  for (const e of catalog.entities ?? []) {
    if (e.kind === 'Component' && facadeSystems.has(e.spec?.system)) layerToFacadeSystem.set(String(e.spec.layer).toUpperCase(), e.spec.system);
  }
}

/* 项目收集与基础结构（形态分轨：旧形态保留原校验，新形态委托 checkProjectDir） */
const projects = new Map();
const ALLOWED_TOP = new Set(['project.json', 'server.mjs', 'style.css', 'README.md', 'modules', 'shared', 'assets', 'tests', 'data', 'out', 'docs', 'semantic-exceptions.json']);
const ALLOWED_SECTIONS = ['business', 'manage'];
const NEW_FORM_REQUIRED_DIRS = ['frontend', 'backend', 'contracts'];
const admissionDef = loadDefinition();
const admissionManifest = loadManifest();
function projectForm(dir) {
  if (fs.existsSync(path.join(dir, 'project.json'))) return 'legacy';
  if (fs.existsSync(path.join(dir, 'package.json'))
    && NEW_FORM_REQUIRED_DIRS.every((d) => {
      const p = path.join(dir, d);
      return fs.existsSync(p) && fs.statSync(p).isDirectory();
    })) return 'new';
  return 'unknown';
}

function validateMount(projectsMap, entry, m) {
  const out = [];
  if (!projectsMap.has(m.project)) {
    out.push(`shell.config.mjs apps.${entry}.mount 引用了不存在的项目：${m.project}`);
    return out;
  }
  const info = projectsMap.get(m.project);
  if (info.form === 'legacy') {
    if (!fs.existsSync(path.join(info.dir, 'project.json'))) {
      out.push(`shell.config.mjs apps.${entry}.mount 挂载旧形态项目 ${m.project} 但缺少 project.json`);
      return out;
    }
  } else if (info.form === 'new') {
    if (!fs.existsSync(info.dir)) {
      out.push(`shell.config.mjs apps.${entry}.mount 挂载新形态项目 ${m.project} 但项目目录不存在：${rel(info.dir)}`);
      return out;
    }
  } else {
    out.push(`shell.config.mjs apps.${entry}.mount 挂载形态不明的项目：${m.project}`);
    return out;
  }
  for (const s of m.sections ?? []) {
    if (!ALLOWED_SECTIONS.includes(s)) out.push(`shell.config.mjs apps.${entry} 挂载 ${m.project} 的未知分区：${s}`);
    else if (info.form === 'legacy' && !info.routes.size) out.push(`项目 ${m.project} 无页面`);
  }
  if (m.sections && info.form === 'legacy') {
    const hasSection = [...info.routes].some((r) => r.startsWith(`/${m.project}/${m.sections[0]}/`));
    if (!hasSection) out.push(`shell.config.mjs apps.${entry} 挂载 ${m.project} 的分区 ${m.sections.join('/')} 下没有任何页面`);
  }
  return out;
}

if (process.argv.includes('--self-test')) {
  const cases = [];
  const test = (name, ok) => { cases.push({ name, ok }); console.log(`  ${ok ? '✓' : '✗'} ${name}`); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kaiwu-project-gate-'));
  try {
    const projRoot = path.join(tmp, 'projects');
    const make = (id, files, dirs) => {
      const dir = path.join(projRoot, id);
      fs.mkdirSync(dir, { recursive: true });
      for (const d of dirs) fs.mkdirSync(path.join(dir, d), { recursive: true });
      for (const [f, content] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), content);
      return dir;
    };
    const newDir = make('new-demo', { 'package.json': '{"name":"new-demo"}' }, NEW_FORM_REQUIRED_DIRS);
    const legacyDir = make('legacy-demo', { 'project.json': '{"id":"legacy-demo"}' }, ['modules']);
    const unknownDir = make('unknown-demo', {}, ['frontend']);
    test('正例：新形态判定（package.json + frontend/backend/contracts/，无 project.json）', projectForm(newDir) === 'new');
    test('正例：旧形态判定（存在 project.json，保留原有全部校验）', projectForm(legacyDir) === 'legacy');
    test('反例：缺入口或缺必需目录判形态不明', projectForm(unknownDir) === 'unknown');
    test('正例：新形态顶层与内部结构委托 checkProjectDir 通过', checkProjectDir(newDir, admissionManifest, { def: admissionDef }).ok);
    fs.mkdirSync(path.join(newDir, 'shared'), { recursive: true });
    const badAdmission = checkProjectDir(newDir, admissionManifest, { def: admissionDef });
    test('反例：新形态顶层出现禁用目录时 checkProjectDir 判红（不放宽）', !badAdmission.ok && badAdmission.errors.some(e => e.includes('禁止顶层目录：shared/')));
    fs.rmSync(path.join(newDir, 'shared'), { recursive: true, force: true });
    const refFile = path.join(newDir, 'server.mjs');
    fs.writeFileSync(refFile, "import x from 'lodash';\nimport y from '../../platform/governance/J03_rules/门禁/检查准入定义.mjs';\n");
    const refErrs = [];
    checkRefSpecs(refFile, { dir: newDir }, refErrs);
    test('反例：项目引用边界（裸包名/逃出项目根）仍判红',
      refErrs.some(e => e.includes('未封装的外部依赖')) && refErrs.some(e => e.includes('相对引用逃出项目根')));
    fs.rmSync(refFile, { force: true });
    const fake = new Map([
      ['new-demo', { id: 'new-demo', dir: newDir, form: 'new', routes: new Set(), pageCount: 0 }],
      ['legacy-demo', { id: 'legacy-demo', dir: legacyDir, form: 'legacy', routes: new Set(), pageCount: 0 }],
      ['ghost-legacy', { id: 'ghost-legacy', dir: path.join(projRoot, 'ghost-legacy'), form: 'legacy', routes: new Set(), pageCount: 0 }],
      ['ghost-new', { id: 'ghost-new', dir: path.join(projRoot, 'ghost-new'), form: 'new', routes: new Set(), pageCount: 0 }],
    ]);
    test('正例：新形态挂载核验项目目录存在', validateMount(fake, 'demo', { project: 'new-demo' }).length === 0);
    test('正例：旧形态挂载核验 project.json 存在', validateMount(fake, 'demo', { project: 'legacy-demo' }).length === 0);
    test('反例：挂载指向完全不存在的项目仍报红', validateMount(fake, 'demo', { project: 'not-exist' }).some(e => e.includes('引用了不存在的项目')));
    test('反例：旧形态挂载缺 project.json 报红', validateMount(fake, 'demo', { project: 'ghost-legacy' }).some(e => e.includes('缺少 project.json')));
    test('反例：新形态挂载项目目录不存在报红', validateMount(fake, 'demo', { project: 'ghost-new' }).some(e => e.includes('项目目录不存在')));
    test('反例：未知分区仍报红', validateMount(fake, 'demo', { project: 'new-demo', sections: ['rogue'] }).some(e => e.includes('未知分区')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  if (cases.every(c => c.ok)) { console.log(`项目层门禁自测通过：${cases.length}/${cases.length}`); process.exit(0); }
  console.error(`项目层门禁自测失败：${cases.filter(c => !c.ok).length}/${cases.length}`);
  process.exit(1);
}

for (const id of projectDirs) {
  const dir = path.join(projectsRoot, id);
  if (!/^[a-z][a-z0-9-]{1,30}$/.test(id)) { errors.push(`projects/${id}/ 目录名不合规（小写英文、数字、连字符，2-31 位）`); continue; }
  if (fs.existsSync(path.join(dir, '.git'))) errors.push(`projects/${id}/.git 不允许存在（Git 单仓单历史；项目目录可复制出去独立跟踪）`);
  for (const f of walk(dir)) {
    if (path.basename(f) === '.git') errors.push(`${rel(f)} 不允许嵌套 .git（单仓单历史）`);
  }
  const form = projectForm(dir);
  if (form === 'new') {
    /* 并行施工 §五：旧形态派生产物 out/ 与 HEAD 一致才保留至治理合并时统一重生成 */
    const admission = checkProjectDir(dir, admissionManifest, { def: admissionDef, allowLegacyOutDir: legacyOutDirMatchesHead(dir, repoRoot) });
    for (const e of admission.errors) errors.push(`projects/${id}/：${e}`);
    projects.set(id, { id, dir, manifest: null, routes: new Set(), pageCount: 0, form });
    continue;
  }
  if (form === 'unknown') {
    errors.push(`projects/${id}/ 形态不明：既非旧形态（project.json）亦非新形态（package.json + frontend/、backend/、contracts/）`);
    projects.set(id, { id, dir, manifest: null, routes: new Set(), pageCount: 0, form });
    continue;
  }
  /* 旧形态：以下全部校验原样保留，不降级 */
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!ALLOWED_TOP.has(entry.name)) errors.push(`projects/${id}/${entry.name} 是未约定条目（项目顶层只允许：${[...ALLOWED_TOP].join('、')}）`);
  }
  const manifestPath = path.join(dir, 'project.json');
  const manifest = readJson(manifestPath, `projects/${id}/project.json`);
  if (!manifest) continue;
  for (const e of validateProjectManifest(id, manifest)) errors.push(e);
  if (manifest.id !== id) errors.push(`projects/${id}/project.json 的 id="${manifest.id}" 必须等于目录名`);
  if (!String(manifest.title ?? '').trim()) errors.push(`projects/${id}/project.json 缺少 title`);
  if (!fs.existsSync(path.join(dir, 'server.mjs'))) errors.push(`projects/${id}/ 缺少 server.mjs（项目动作/种子）`);
  const runtime = manifest.runtime ?? 'host';
  if (!['host', 'standalone'].includes(runtime)) errors.push(`projects/${id}/project.json runtime 只允许 host 或 standalone（收到 ${runtime}）`);
  if (runtime === 'standalone') {
    if (manifest.entry !== `/${id}/`) errors.push(`projects/${id}/project.json 独立界面项目 entry 应为 "/${id}/"（收到 ${String(manifest.entry)}）`);
  }
  if (manifest.extraLayers !== undefined && !Array.isArray(manifest.extraLayers)) errors.push(`projects/${id}/project.json extraLayers 应为数组`);
  /* 壳声明与默认套：缺省 console/standard；显式声明必须是 A10 已登记壳体套/主题 */
  const shellName = manifest.shell ?? 'console';
  const themeName = manifest.theme ?? 'standard';
  if (typeof shellName !== 'string' || !fs.existsSync(path.join(skeletonRoot, 'design-system/A10_design_system/shells', shellName, 'passport.json'))) {
    errors.push(`projects/${id}/project.json shell="${String(shellName)}" 未在 A10 shells/ 登记（默认 console）`);
  }
  if (typeof themeName !== 'string' || !fs.existsSync(path.join(skeletonRoot, 'design-system/A10_design_system/themes', themeName, 'theme.json'))) {
    errors.push(`projects/${id}/project.json theme="${String(themeName)}" 未在 A10 themes/ 登记（默认 standard）`);
  }
  if (runtime === 'standalone') {
    const serverSrc = fs.readFileSync(path.join(dir, 'server.mjs'), 'utf8');
    if (/createServer\s*\(|\.listen\s*\(/.test(serverSrc)) errors.push(`projects/${id}/server.mjs 是 standalone 项目，本仓开发期不另占端口（由统一开发服务按 /<id>/ 前缀托管，导出 handler；独立部署走交付构建）`);
    if (!/handler/.test(serverSrc)) errors.push(`projects/${id}/server.mjs 是 standalone 项目，必须导出 handler(req,res,ctx)`);
  }
  const modulesDir = path.join(dir, 'modules');
  const routes = new Set();
  let pageCount = 0;
  let derivedModuleCount = 0;
  if (!fs.existsSync(modulesDir)) errors.push(`projects/${id}/ 缺少 modules/`);
  else {
    for (const section of fs.readdirSync(modulesDir, { withFileTypes: true })) {
      if (!section.isDirectory()) { errors.push(`projects/${id}/modules/${section.name} 应为分区目录`); continue; }
      if (section.name === 'derived') {
        /* 派生站点内部模块：项目自己声明 modules/derived/<module>/module.json，不参与宿主页面路由 */
        if (!manifest.derived) { errors.push(`projects/${id}/modules/derived 只允许派生站点项目（project.json 声明 derived）使用`); continue; }
        const secDir = path.join(modulesDir, section.name);
        const modDirs = fs.readdirSync(secDir, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
        if (!modDirs.length) errors.push(`projects/${id}/modules/derived 下没有派生模块`);
        const seenOrder = new Map();
        for (const mod of modDirs) {
          const mf = path.join(secDir, mod.name, 'module.json');
          if (!fs.existsSync(mf)) { errors.push(`projects/${id}/modules/derived/${mod.name}/ 缺少 module.json`); continue; }
          const mm = readJson(mf, `projects/${id}/modules/derived/${mod.name}/module.json`);
          if (!mm) continue;
          if (mm.id !== mod.name) errors.push(`projects/${id}/modules/derived/${mod.name}/module.json 的 id="${mm.id}" 必须等于目录名`);
          for (const k of ['title', 'hint', 'provider']) if (!String(mm[k] ?? '').trim()) errors.push(`projects/${id}/modules/derived/${mod.name}/module.json 缺少 ${k}`);
          if (typeof mm.order !== 'number' || !Number.isFinite(mm.order)) errors.push(`projects/${id}/modules/derived/${mod.name}/module.json 缺少数字 order`);
          else if (seenOrder.has(mm.order)) errors.push(`projects/${id}/modules/derived 的模块 order 重复：${seenOrder.get(mm.order)} / ${mod.name}`);
          else seenOrder.set(mm.order, mod.name);
          derivedModuleCount += 1;
        }
        continue;
      }
      if (!ALLOWED_SECTIONS.includes(section.name)) { errors.push(`projects/${id}/modules/${section.name}/ 分区未登记（只允许 business、manage，派生站点可另用 derived）`); continue; }
      const secDir = path.join(modulesDir, section.name);
      const modDirs = fs.readdirSync(secDir, { withFileTypes: true }).filter((e) => e.isDirectory());
      if (!modDirs.length) errors.push(`projects/${id}/modules/${section.name}/ 下没有模块`);
      for (const mod of modDirs) {
        const modDir = path.join(secDir, mod.name);
        const modJson = path.join(modDir, 'module.json');
        if (!fs.existsSync(modJson)) { errors.push(`projects/${id}/modules/${section.name}/${mod.name}/ 缺少 module.json`); continue; }
        const mm = readJson(modJson, `projects/${id}/modules/${section.name}/${mod.name}/module.json`);
        if (mm && mm.id !== mod.name) errors.push(`projects/${id}/modules/${section.name}/${mod.name}/module.json 的 id="${mm.id}" 必须等于目录名`);
        if (mm && !String(mm.title ?? '').trim()) errors.push(`projects/${id}/modules/${section.name}/${mod.name}/module.json 缺少 title`);
        const pagesDir = path.join(modDir, 'pages');
        if (!fs.existsSync(pagesDir)) { errors.push(`projects/${id}/modules/${section.name}/${mod.name}/ 缺少 pages/`); continue; }
        const pageDirs = fs.readdirSync(pagesDir, { withFileTypes: true }).filter((e) => e.isDirectory());
        if (!pageDirs.length) errors.push(`projects/${id}/modules/${section.name}/${mod.name}/pages/ 下没有页面`);
        for (const pg of pageDirs) {
          const pgDir = path.join(pagesDir, pg.name);
          const pj = path.join(pgDir, 'page.json');
          if (!fs.existsSync(pj)) { errors.push(`projects/${id}/modules/${section.name}/${mod.name}/pages/${pg.name}/ 缺少 page.json`); continue; }
          const meta = readJson(pj, `projects/${id}/modules/${section.name}/${mod.name}/pages/${pg.name}/page.json`);
          if (meta && !String(meta.title ?? '').trim()) errors.push(`projects/${id}/modules/${section.name}/${mod.name}/pages/${pg.name}/page.json 缺少 title`);
          if (!fs.existsSync(path.join(pgDir, 'view.mjs'))) errors.push(`projects/${id}/modules/${section.name}/${mod.name}/pages/${pg.name}/ 缺少 view.mjs`);
          pageCount += 1;
          routes.add(`/${id}/${section.name}/${mod.name}/${pg.name}`);
        }
      }
    }
  }
  if (!pageCount) errors.push(`projects/${id}/ 没有任何页面`);
  if (manifest.derived !== undefined) {
    if (typeof manifest.derived !== 'object' || manifest.derived === null || Array.isArray(manifest.derived)) errors.push(`projects/${id}/project.json derived 必须是对象`);
    else {
      if (!String(manifest.derived.entry ?? '').trim()) errors.push(`projects/${id}/project.json derived.entry 必须是非空字符串`);
      if ('primary' in manifest.derived) errors.push(`projects/${id}/project.json derived.primary 已废弃：派生站点只有一个，不再做 primary 选择`);
      if ('slices' in manifest.derived) errors.push(`projects/${id}/project.json derived.slices 已废弃：导航模块改放在 modules/derived/<module>/module.json`);
      if (!derivedModuleCount) errors.push(`projects/${id}/modules/derived 至少需要一个派生模块声明`);
    }
  }
  if (manifest.defaultRoute && !routes.has(manifest.defaultRoute)) errors.push(`projects/${id}/project.json defaultRoute=${manifest.defaultRoute} 未对应到真实页面`);
  const testsDir = path.join(dir, 'tests');
  const testFiles = fs.existsSync(testsDir) ? fs.readdirSync(testsDir).filter((f) => f.endsWith('.test.mjs')) : [];
  if (!testFiles.length) errors.push(`projects/${id}/tests/ 至少需要一个 *.test.mjs（项目端到端闭环）`);
  projects.set(id, { id, dir, manifest, routes, pageCount, form });
}
const projectIds = [...projects.keys()];
const derivedIds = [...projects.values()].filter((p) => p.manifest?.derived).map((p) => p.id);
if (derivedIds.length > 1) errors.push(`派生站点只允许一个：发现多个声明 derived 的项目 → ${derivedIds.join('、')}`);
const exampleRoot = path.join(repoRoot, 'example');
if (fs.existsSync(exampleRoot)) {
  for (const f of walk(exampleRoot)) {
    if (path.basename(f) === 'server.mjs') errors.push(`${rel(f)}：example/ 只留不可运行的证据与映射文档，可运行项目一律迁入 projects/`);
  }
}

/* ③ 项目引用边界（含 ADR-0048/R-ARCH-10 系统门面边界）
   与 check.mjs 的源码扫描同口径跳过编译产物 dist/；check.mjs 是项目级开发检查工具，
   显式复用同仓准入定义检查器，非项目运行时源码（见各项目 check.mjs 头注）。 */
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function checkRefSpecs(file, info, errors) {
  const src = fs.readFileSync(file, 'utf8');
  const specs = [...src.matchAll(SPEC_RE)].map((m) => m[1]);
  for (const spec of specs) {
    if (spec.startsWith('#platform/')) {
      const sys = spec.slice('#platform/'.length).split('/')[0];
      if (!facadeSystems.has(sys)) {
        errors.push(`${rel(file)} 引用了未登记系统门面 ${spec}：已开门面系统为 ${[...facadeSystems].join('、')}；稳定系统只能经 #platform/<system> 引用（ADR-0048/R-ARCH-10），实验性系统仍可用 #层码`);
      } else if (!(spec in rootImports)) {
        errors.push(`${rel(file)} 引用了未在根 package.json 登记的别名：${spec}`);
      }
      continue;
    }
    if (spec.startsWith('#')) {
      if (!(spec in rootImports)) errors.push(`${rel(file)} 引用了未在根 package.json 登记的别名：${spec}`);
      const layerM = spec.match(/^#([a-j]\d{2})(?:\/|$)/i);
      const facadeSys = layerM ? layerToFacadeSystem.get(layerM[1].toUpperCase()) : null;
      if (facadeSys) {
        errors.push(`${rel(file)} 经层别名 ${spec} 引用了已开门面的稳定系统 ${facadeSys}：项目只能经系统门面 #platform/${facadeSys} 引用稳定系统（ADR-0048/R-ARCH-10），实验性系统仍可用 #层码；请改为从 '#platform/${facadeSys}' 导入（按层命名空间取用，见 platform/${facadeSys}/index.mjs）`);
      }
      continue;
    }
    if (spec.startsWith('node:')) continue; // node: 标准内建库不算外部依赖（仅服务端/测试使用）
    if (spec.startsWith('.')) {
      const abs = path.resolve(path.dirname(file), spec);
      const inside = abs === info.dir || abs.startsWith(info.dir + path.sep);
      if (!inside) errors.push(`${rel(file)} 相对引用逃出项目根：${spec}（项目只能引 #别名 或项目内相对路径）`);
      else if (/(^|[\\/])(dist|out)([\\/]|$)/.test(spec)) continue; // 指向本项目构建产物的引用：干净检出下尚未 build，由各项目 build.mjs 生成
      else if (!fs.existsSync(abs)) errors.push(`${rel(file)} 相对引用目标不存在：${spec}`);
      continue;
    }
    errors.push(`${rel(file)} 使用了未封装的外部依赖：${spec}（项目只允许 #别名、项目内相对引用与 node: 内建）`);
  }
}
for (const [id, info] of projects) {
  for (const file of walk(info.dir)) {
    if (!file.endsWith('.mjs')) continue;
    const segs = file.split(path.sep);
    if (segs.includes('out') || segs.includes('dist')) continue; // 构建产物不参与源码边界扫描（data/node_modules 已由 walk 排除）
    if (path.basename(file) === 'check.mjs' && path.dirname(file) === info.dir) continue; // 项目级开发检查工具复用同仓准入定义检查器
    checkRefSpecs(file, info, errors);
  }
}

/* ④ platform 运行时不写死项目名（只按目录发现，组合根零项目引用） */
const RUNTIME_SYSTEM_DIRS = ['design-system', 'app-shell', 'client-runtime', 'iam', 'contracts', 'resource-engine', 'data', 'integration', 'host', 'cross-cutting', 'ai-platform'];
for (const sysDir of RUNTIME_SYSTEM_DIRS) for (const f of walk(path.join(skeletonRoot, sysDir))) {
  if (!f.endsWith('.mjs')) continue;
  if (f.includes(`${path.sep}absorbed${path.sep}`) || f.includes(`${path.sep}tests${path.sep}`) || f.endsWith('.test.mjs')) continue;
  const src = fs.readFileSync(f, 'utf8');
  for (const id of projectIds) {
    const patterns = [
      new RegExp(`projects/${escapeRe(id)}\\b`),
      new RegExp(`project\\s*:\\s*['"]${escapeRe(id)}['"]`),
      new RegExp(`projectId\\s*:\\s*['"]${escapeRe(id)}['"]`),
    ];
    if (patterns.some((re) => re.test(src))) errors.push(`${rel(f)} 写死了项目名 ${id}（平台只按目录发现，组合根零项目引用）`);
  }
}

/* ⑤ 唯一装配开关 */
const cfgPath = path.join(repoRoot, 'shell.config.mjs');
let config = null;
if (fs.existsSync(cfgPath)) {
  try { config = (await import(pathToFileURL(cfgPath).href)).default ?? {}; }
  catch (e) { errors.push(`shell.config.mjs 无法加载：${e.message}`); }
}
if (config) {
  const theme = config.design?.theme;
  if (!theme) errors.push('shell.config.mjs 缺少 design.theme');
  else if (!fs.existsSync(path.join(skeletonRoot, 'design-system/A10_design_system/themes', theme))) errors.push(`shell.config.mjs design.theme="${theme}" 在 A10 themes/ 下不存在`);
  const defaultShell = config.design?.shell;
  if (!defaultShell) errors.push('shell.config.mjs 缺少 design.shell（默认外壳套，基线 console）');
  else if (!fs.existsSync(path.join(skeletonRoot, 'design-system/A10_design_system/shells', defaultShell, 'passport.json'))) errors.push(`shell.config.mjs design.shell="${defaultShell}" 在 A10 shells/ 下不存在`);
  const port = Number(config.dev?.port);
  if (!Number.isInteger(port) || port < 1024 || port > 65535) errors.push(`shell.config.mjs dev.port 无效：${config.dev?.port}`);
  if (config.dev?.host !== '0.0.0.0') errors.push('shell.config.mjs dev.host 应为 0.0.0.0（局域网/手机可访问）');
  if (!config.apps || typeof config.apps !== 'object' || !Object.keys(config.apps).length) errors.push('shell.config.mjs 缺少 apps 剖面声明');
  for (const [entry, app] of Object.entries(config.apps ?? {})) {
    if (!Array.isArray(app.mount) || !app.mount.length) { errors.push(`shell.config.mjs apps.${entry}.mount 必须是非空数组`); continue; }
    for (const m of app.mount) {
      errors.push(...validateMount(projects, entry, m));
    }
  }
  /* 示例入口端口不冲突、也不占产品端口 */
  const reserved = new Map([[port, '统一入口 dev.port']]);
  if (config.apps && fs.existsSync(path.join(repoRoot, 'example'))) {
    for (const ex of fs.readdirSync(path.join(repoRoot, 'example'), { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name)) {
      for (const cand of [path.join(repoRoot, 'example', ex, 'server.mjs'), path.join(repoRoot, 'example', ex, 'run', 'server.mjs')]) {
        if (!fs.existsSync(cand)) continue;
        const m = fs.readFileSync(cand, 'utf8').match(/process\.env\.PORT\s*\|\|\s*(\d{4,5})/);
        if (!m) continue;
        const p = Number(m[1]);
        if (reserved.has(p)) errors.push(`端口冲突：example/${rel(cand).split('/').slice(2).join('/')} 默认端口 ${p} 与 ${reserved.get(p)} 相同`);
        else reserved.set(p, `example/${ex}`);
      }
    }
  }
}
if (!fs.existsSync(path.join(repoRoot, '.gitignore'))) errors.push('缺少根 .gitignore');
else {
  const gi = fs.readFileSync(path.join(repoRoot, '.gitignore'), 'utf8');
  for (const rule of ['output/', 'projects/*/data/']) {
    if (!gi.includes(rule)) errors.push(`根 .gitignore 缺少忽略项：${rule}`);
  }
}

/* ⑦ 项目自治口径（R-PROJ-02，ADR-0071）：产品拥有独立生命周期，平台能力按需消费；防止归属措辞回潮 */
const BAD_RELATION_RE = /长在平台|项目属于平台|平台属于项目|平台内项目|资产永远只长在平台|只长在平台里/;
const relationDocs = [
  ['README.md', path.join(repoRoot, 'README.md')],
  ['platform/governance/J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md', path.join(skeletonRoot, 'governance/J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md')],
  ['platform/governance/J05_assets/模板/项目/README.md.tpl', path.join(skeletonRoot, 'governance/J05_assets/模板/项目/README.md.tpl')],
  ['projects/console/frontend/render.ts', path.join(repoRoot, 'projects/console/frontend/render.ts')],
];
for (const [label, abs] of relationDocs) {
  if (!fs.existsSync(abs)) { errors.push(`项目主体口径检查缺文件：${label}`); continue; }
  const hit = fs.readFileSync(abs, 'utf8').match(BAD_RELATION_RE);
  if (hit) errors.push(`${label} 出现平台归属类措辞「${hit[0]}」：产品自治、平台能力按需消费（ADR-0071）`);
}
const readmeAbs = path.join(repoRoot, 'README.md');
if (fs.existsSync(readmeAbs)) {
  const src = fs.readFileSync(readmeAbs, 'utf8');
  for (const word of ['独立项目', '按需', 'AI-Native 软件生产底座']) if (!src.includes(word)) errors.push(`README.md 缺少当前定位关键词「${word}」（ADR-0071）`);
}
const architectureAbs = path.join(skeletonRoot, 'governance/J02_docs/adr/ADR-0071-Kaiwu项目自治能力资产化与AI-Native目标架构.md');
if (fs.existsSync(architectureAbs)) {
  const src = fs.readFileSync(architectureAbs, 'utf8');
  for (const word of ['项目自治', '能力资产化', '独立产品']) if (!src.includes(word)) errors.push(`ADR-0071 缺少目标架构关键词「${word}」`);
}
const tplAbs = path.join(skeletonRoot, 'governance/J05_assets/模板/项目/README.md.tpl');
if (fs.existsSync(tplAbs)) {
  const src = fs.readFileSync(tplAbs, 'utf8');
  for (const word of ['独立项目', '按需选用']) if (!src.includes(word)) errors.push(`脚手架项目模板 README 缺少项目主体口径关键词「${word}」（ADR-0047）`);
}

if (errors.length) {
  console.error('项目层与统一装配门禁未通过：');
  for (const e of errors) console.error(' ✗ ' + e);
  process.exit(1);
}
console.log(`✓ 项目层与统一装配：${projects.size} 个项目 / ${[...projects.values()].reduce((s, p) => s + p.pageCount, 0)} 个页面 / ${Object.keys(config?.apps ?? {}).length} 个交付剖面；引用不越界、装配开关有效、项目主体口径一致、端口无冲突`);
