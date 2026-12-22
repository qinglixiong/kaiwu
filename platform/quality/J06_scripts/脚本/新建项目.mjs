#!/usr/bin/env node
// 新建项目脚手架（J05 模板 + J06 CLI）：按平台标准生成一个项目独立、能力按需选用的最小项目。
// 用法：
//   node platform/quality/J06_scripts/脚本/新建项目.mjs --id <kebab-id> --title "<标题>" [--description "<一句话>"] [--systems app-shell,host] [--order 90] [--icon grid]
//   node platform/quality/J06_scripts/脚本/新建项目.mjs --id <kebab-id> --title "<标题>" --recipe <配方id> [--systems <配方可选系统>]
// 产物：projects/<id>/{project.json,server.mjs,README.md,modules/,tests/,docs/}（docs/generated 由 live-docs 生成）
// 口径（ADR-0047）：项目是主体；模板生成 runtime:"host" 的项目，故自动选用 app-shell（页面用 #platform/app-shell）与 host（通用宿主），其余系统按实际引用追加。
// 黄金路径（ADR-0048 / R-ARCH-13）：--recipe 按 governance/J05_assets/recipes/recipes.json 解析默认 systems=必选系统，
//   --systems 仅可追加配方 optionalSystems；manifest 写入 recipe 来源；非 host 配方明确报错不支持。
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const templateRoot = path.join(platformRoot, 'governance/J05_assets/模板/项目');
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');
const recipesFile = path.join(platformRoot, 'governance/J05_assets/recipes/recipes.json');
const ID_RE = /^[a-z][a-z0-9-]{1,30}$/;

function readCatalog() {
  return JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
}

function readRecipes() {
  return JSON.parse(fs.readFileSync(recipesFile, 'utf8'));
}

export function findRecipe(recipesData, id) {
  const recipes = recipesData?.recipes || [];
  const recipe = recipes.find((r) => r.id === id);
  if (!recipe) throw new Error(`未知配方：${id}（可用：${recipes.map((r) => r.id).join('、') || '无'}）`);
  return recipe;
}

/** 配方装配必须与当前模板能力一致：模板只生成 host 运行时、console 外壳、standard 主题。 */
export function assertRecipeScaffold(recipe) {
  const sc = recipe?.scaffold || {};
  if (sc.runtime !== 'host') {
    throw new Error(`配方 ${recipe?.id} 的 scaffold.runtime="${sc.runtime || '空'}" 暂不支持：新建项目模板仅生成 host 运行时项目，standalone 配方需先扩展模板与门禁`);
  }
  if (sc.shell !== 'console' || sc.appearance !== 'standard') {
    throw new Error(`配方 ${recipe?.id} 的默认装配为 ${sc.shell}/${sc.appearance}，当前模板仅支持 console/standard；请先扩展模板后再使用该配方`);
  }
}

function walkFiles(dir, base = dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walkFiles(abs, base, out);
    else out.push(path.relative(base, abs).split(path.sep).join('/'));
  }
  return out.sort();
}

function parseSystemList(raw) {
  if (raw === undefined || raw === null || raw === '') return [];
  return (Array.isArray(raw) ? raw : String(raw).split(',')).map((s) => String(s).trim()).filter(Boolean);
}

export function resolveSystems(raw, catalog) {
  const order = catalog.entities.filter((e) => e.kind === 'System').map((e) => e.metadata.name);
  const known = new Set(order);
  const requested = parseSystemList(raw);
  const unknown = requested.filter((s) => !known.has(s));
  if (unknown.length) throw new Error(`未登记的 System：${[...new Set(unknown)].join('、')}（可选：${order.join('、')}）`);
  const set = new Set(requested);
  let autoAdded = false;
  if (!set.has('app-shell')) { set.add('app-shell'); autoAdded = true; }
  if (!set.has('host')) { set.add('host'); autoAdded = true; }
  return { systems: order.filter((s) => set.has(s)), autoAdded };
}

/** 配方路径：默认 systems=requiredSystems；--systems 仅可追加 optionalSystems（必选重复传入幂等放行）。 */
export function resolveRecipeSystems(recipe, rawSystems, catalog) {
  const order = catalog.entities.filter((e) => e.kind === 'System').map((e) => e.metadata.name);
  const known = new Set(order);
  const required = recipe.requiredSystems || [];
  const optional = recipe.optionalSystems || [];
  for (const s of required) {
    if (!known.has(s)) throw new Error(`配方 ${recipe.id} 引用了未登记 System：${s}`);
  }
  const requested = parseSystemList(rawSystems);
  const allowed = new Set([...required, ...optional]);
  const rejected = requested.filter((s) => !allowed.has(s));
  if (rejected.length) {
    throw new Error(`配方 ${recipe.id} 不允许追加系统：${[...new Set(rejected)].join('、')}；仅可追加配方可选系统：${optional.join('、') || '（无）'}`);
  }
  const set = new Set([...required, ...requested]);
  return order.filter((s) => set.has(s));
}

export function buildProjectFiles({ id, title, description = '', systems, recipe = undefined, recipesData = null, order = 90, icon = 'grid', templateDir = templateRoot, catalog = readCatalog() }) {
  if (!ID_RE.test(String(id || ''))) throw new Error(`项目 id 不合规：${JSON.stringify(id)}（小写英文开头，2-31 位，允许数字和连字符）`);
  const cleanTitle = String(title ?? '').trim();
  if (!cleanTitle) throw new Error('缺少 --title（项目中文名）');
  const cleanDesc = String(description ?? '').trim() || `${cleanTitle}（脚手架起步项目）`;
  const numOrder = Number(order);
  if (!Number.isFinite(numOrder) || numOrder < 0) throw new Error(`--order 必须是非负数字：${JSON.stringify(order)}`);
  let resolved;
  let autoAdded = false;
  let recipeId = null;
  let recipeObj = null;
  if (recipe) {
    const recipeData = recipesData || readRecipes();
    recipeObj = findRecipe(recipeData, recipe);
    assertRecipeScaffold(recipeObj);
    resolved = resolveRecipeSystems(recipeObj, systems, catalog);
    recipeId = recipeObj.id;
  } else {
    const r = resolveSystems(systems, catalog);
    resolved = r.systems;
    autoAdded = r.autoAdded;
  }
  const manifest = {
    id,
    title: cleanTitle,
    icon: String(icon || 'grid'),
    order: Math.floor(numOrder),
    description: cleanDesc,
    runtime: 'host',
    defaultRoute: `/${id}/business/main/home`,
    systems: resolved,
  };
  if (recipeId) manifest.recipe = recipeId;
  if (recipeObj) {
    // 模板当前只会用到 app-shell（页面导入）与 host（runtime）；配方里的其他系统（尤其是 --systems 追加的可选系统）
    // 属于项目预选但源码尚未引用，按 R-ARCH-08 写入 systemReservations 说明，避免生成即触发“声明未使用”门禁。
    const TEMPLATE_USED = new Set(['app-shell', 'host']);
    const reserved = resolved.filter((s) => !TEMPLATE_USED.has(s));
    if (reserved.length) {
      manifest.systemReservations = Object.fromEntries(reserved.map((s) => [s, `配方 ${recipeId} 预选能力，脚手架模板当前未直接引用；项目接入该能力后请同步引用或删除本说明`]));
    }
  }
  const files = new Map();
  files.set('project.json', JSON.stringify(manifest, null, 2) + '\n');
  const ctx = {
    projectId: id,
    projectTitle: cleanTitle,
    projectTitleJson: JSON.stringify(cleanTitle).slice(1, -1),
    projectDescription: cleanDesc,
    projectDescriptionJson: JSON.stringify(cleanDesc).slice(1, -1),
    homeHeadingJs: JSON.stringify(`${cleanTitle} · 首页`),
  };
  const rename = (rel) => {
    let out = rel.replace(/\.tpl$/, '');
    if (out === 'tests/project.test.mjs') out = `tests/${id}.test.mjs`;
    if (out === 'docs/contracts/project.openapi.json') out = `docs/contracts/${id}.openapi.json`;
    return out;
  };
  for (const rel of walkFiles(templateDir)) {
    let text = fs.readFileSync(path.join(templateDir, rel), 'utf8');
    for (const [k, v] of Object.entries(ctx)) text = text.replaceAll(`{{${k}}}`, v);
    const leftover = text.match(/\{\{[a-zA-Z]+\}\}/);
    if (leftover) throw new Error(`模板 ${rel} 存在未替换占位符 ${leftover[0]}`);
    const outRel = rename(rel);
    if (files.has(outRel)) throw new Error(`模板输出路径冲突：${outRel}`);
    files.set(outRel, text);
  }
  return { manifest, files, autoAdded };
}

/** 程序化入口（供 启动.mjs new 等外层入口调用）：校验 → 拒绝覆盖 → 写入 → 真实仓库根自动重建 live-docs。
 *  返回 { id, dir, manifest, files, autoAdded }；不在这里做 CLI 打印，便于外层统一埋点与提示。 */
export function createProject({ rootDir = repoRoot, id, title, description, systems, recipe, order = 90, icon = 'grid' } = {}) {
  const outRoot = path.resolve(rootDir);
  const built = buildProjectFiles({ id, title, description, systems, recipe, order, icon });
  const target = path.join(outRoot, 'projects', id);
  if (fs.existsSync(target)) throw new Error(`项目目录已存在，拒绝覆盖：${target}`);
  fs.mkdirSync(target, { recursive: true });
  for (const [rel, text] of built.files) {
    const abs = path.join(target, rel);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, text);
  }
  if (outRoot === repoRoot) {
    const r = spawnSync(process.execPath, [path.join(platformRoot, 'delivery/I01_build/generators/live-docs/build.mjs')], { cwd: repoRoot, encoding: 'utf8' });
    if (r.status !== 0) throw new Error(`脚手架已写入，但 live-docs 生成失败：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  }
  return { id, dir: target, manifest: built.manifest, files: [...built.files.keys()], autoAdded: built.autoAdded };
}

/** 统一入口 new 子命令：node 启动.mjs new <id> [标题] [--template landing|workbench] [选项]
 *  - 带 --template：走 A10 templates 起手模板（landing/workbench，唯一源 templates/index.json + scaffold.mjs）
 *  - 不带 --template：走本脚本标准项目模板（默认 runtime:host，自动 app-shell+host）
 *  - 新项目写入后若落在真实仓库根，自动重建 live-docs，保证生成即通过活文档门禁。 */
export function runNewCommand({ args, defaultRoot, scaffoldProjectFromTemplate, listTemplates, spawnSync, nodeBin, path: pathMod, platformDir }) {
  const argv = args || [];
  const positional = [];
  const flags = {};
  const valueFlags = new Set(['template', 'description', 'systems', 'order', 'icon', 'root', 'recipe']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { flags.help = true; continue; }
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (!valueFlags.has(key)) throw new Error(`未知选项 --${key}（可用：--template landing|workbench）`);
      const val = argv[++i];
      if (val === undefined || val.startsWith('--')) throw new Error(`选项 --${key} 缺少值`);
      flags[key] = val;
      continue;
    }
    positional.push(a);
  }
  const templates = listTemplates().map((t) => t.id);
  if (flags.help) {
    console.log(['用法：node 启动.mjs new <id> [标题] --template landing|workbench [选项]', '', '  --template <t>  起手模板：' + templates.join(' | ') + '（不传则走标准项目模板）', '  --description  项目描述', '  --systems      追加选用 System（逗号分隔）', '  --order        切换器排序', '  --icon         图标名', '  --root         输出根目录（测试/演练用，默认仓库根）'].join('\n'));
    return;
  }
  const id = positional[0];
  const title = positional.slice(1).join(' ').trim();
  if (!id) throw new Error(`缺少项目 id。用法：node 启动.mjs new <id> [标题] --template ${templates.join('|')}`);
  const rootDir = flags.root ? pathMod.resolve(flags.root) : defaultRoot;
  const repoRoot = pathMod.resolve(defaultRoot);
  const template = flags.template;
  if (template && flags.recipe) throw new Error('--template 与 --recipe 不能同时使用');
  if (template) {
    if (!templates.includes(template)) throw new Error(`未知模板：${template}（可选：${templates.join(' / ')}）`);
    const out = scaffoldProjectFromTemplate({ rootDir, id, title: title || undefined, template });
    if (rootDir === repoRoot) {
      const r = spawnSync(nodeBin, [pathMod.join(platformDir, 'delivery/I01_build/generators/live-docs/build.mjs')], { cwd: repoRoot, encoding: 'utf8' });
      if (r.status !== 0) throw new Error(`模板已写入，但 live-docs 生成失败：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
    }
    console.log(`✓ 已按模板 ${out.template} 创建项目 projects/${id}（${title || template}），共 ${out.files.length} 个文件`);
    console.log(`  目录：${pathMod.relative(repoRoot, out.dir) || out.dir}`);
    console.log('下一步：');
    console.log('  1. 跑模板与项目测试：node --test projects/' + id + '/tests/' + id + '.test.mjs');
    console.log('  2. 跑门禁：node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet');
    console.log('  3. 启动：node 启动.mjs（浏览器打开项目入口）');
    return { id, template: out.template, dir: out.dir, files: out.files };
  }
  const built = createProject({
    rootDir, id, title: title || id, description: flags.description, systems: flags.systems, recipe: flags.recipe,
    order: flags.order === undefined ? 90 : Number(flags.order), icon: flags.icon || 'grid',
  });
  console.log(`✓ 已创建项目 projects/${id}（${built.manifest.title}），systems=${built.manifest.systems.join(', ')}`);
  console.log('下一步：node platform/quality/J06_scripts/脚本/检查全部.mjs --quiet；node 启动.mjs');
  return built;
}

function parseArgs(argv) {
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') { opts.help = true; continue; }
    if (!a.startsWith('--')) throw new Error(`无法识别的参数：${a}`);
    const key = a.slice(2);
    const val = argv[++i];
    if (val === undefined || val.startsWith('--')) throw new Error(`参数 ${a} 缺少值`);
    opts[key] = val;
  }
  return opts;
}

function usage() {
  return [
    '用法：node platform/quality/J06_scripts/脚本/新建项目.mjs --id <kebab-id> --title "<中文名>" [选项]',
    '',
    '必填：',
    '  --id <kebab-id>       项目目录名（等于 project.json.id，小写英文/数字/连字符，2-31 位）',
    '  --title "<中文名>"    项目显示名',
    '选填：',
    '  --recipe <配方id>        按黄金路径配方生成（如 admin-crud/storefront/landing-site）；默认 systems=配方必选，',
    '                           --systems 仅可追加配方 optionalSystems，manifest 写入 recipe 来源',
    '  --description "<一句话>"  项目一页纸与清单里的描述',
    '  --systems a,b            追加选用的 System（逗号分隔，必须已登记；不带 --recipe 时模板自动选用 app-shell 与 host）',
    '  --order <数字>           项目切换器排序（默认 90，越大越靠后）',
    '  --icon <图标名>          项目图标（默认 grid）',
    '  --root <目录>            输出根（默认仓库根；用于测试/演练）',
    '',
    '例：node platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-shop --title "示例小店" --systems app-shell,host',
    '例：node platform/quality/J06_scripts/脚本/新建项目.mjs --id demo-crud --title "示例后台" --recipe admin-crud --systems data',
  ].join('\n');
}

function main() {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) { console.error(`✗ ${e.message}\n${usage()}`); process.exit(2); }
  if (opts.help) { console.log(usage()); return; }
  if (!opts.id || !opts.title) { console.error(`✗ 缺少必填参数 --id 与 --title\n${usage()}`); process.exit(2); }
  let built;
  try {
    built = createProject({
      rootDir: opts.root || repoRoot,
      id: opts.id,
      title: opts.title,
      description: opts.description,
      systems: opts.systems,
      recipe: opts.recipe,
      order: opts.order === undefined ? 90 : opts.order,
      icon: opts.icon || 'grid',
    });
  } catch (e) { console.error(`✗ ${e.message}`); process.exit(1); }
  console.log(`✓ 已创建项目 projects/${opts.id}（${built.manifest.title}），systems=${built.manifest.systems.join(', ')}`);
  if (built.manifest.recipe) console.log(`  配方来源：${built.manifest.recipe}（project.json.recipe 已记录；追加系统仅限配方可选集）`);
  if (built.autoAdded) console.log('! 模板生成 runtime:host 项目，已自动选用 app-shell（页面 #platform/app-shell）与 host（通用宿主）；如改动 runtime/页面依赖请同步调整 project.json.systems');
  console.log('下一步：');
  console.log('  1. 编辑 docs/一页纸.md 与 docs/需求清单.md，写清范围与验收现象');
  console.log('  2. 先改 docs/contracts/*.openapi.json 再改 server.mjs 与页面（检查活文档会校验契约↔动作一致）');
  console.log('  3. 跑全量门禁：node platform/quality/J06_scripts/脚本/检查全部.mjs --fix --quiet');
  console.log('  4. 启动：node 启动.mjs（浏览器打开项目默认页）');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
