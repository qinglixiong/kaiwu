#!/usr/bin/env node
// 门禁 R-ARCH-13：黄金路径配方（recipes.json，schema kaiwu.recipes/1）
//   1) 配方字段：schema、id kebab 唯一、version semver、title/description 非空、whenToUse≥1、
//      scaffold{runtime∈host|standalone,shell,theme} 且 shell/theme 目录真实存在
//   2) 系统：requiredSystems 非空且均为 catalog 中 production + consumption=runtime；
//      optionalSystems 同理且与 required 不交
//   3) 版本：versions 键集合 == required∪optional；范围 ^x.y.z 且满足 catalog 当前 spec.version
//   4) 示例：examples 非空且路径存在，至少一个是项目目录；旧形态按 project.json runtime/systems 校验，
//      新形态（准入定义.json 派生判定）按 checkProjectDir 的定义式准入校验（R-ARCH-13 存量过渡分轨）
//   5) 项目一致性：旧形态 project.json 带 recipe 的项目，recipe 存在、runtime 一致、
//      systems ⊇ requiredSystems 且 ⊆ required∪optionalSystems
//   6) 生成物：governance/J05_assets/recipes/README.md 与 recipes.json 投影一致（recipes 生成器 --check）
// 用法：node governance/J03_rules/门禁/检查配方.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { projectForm, loadAdmissionDef } from './lib/项目形态.mjs';
import { checkProjectDir, loadDefinition, loadManifest } from './检查准入定义.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../../../..');
const repoRoot = path.resolve(platformRoot, '..');
const recipesFile = path.join(platformRoot, 'governance/J05_assets/recipes/recipes.json');
const catalogFile = path.join(platformRoot, 'governance/J02_docs/software-catalog/catalog.json');
const generator = path.join(platformRoot, 'delivery/I01_build/generators/recipes/build.mjs');
const SHELLS_DIR = 'platform/design-system/A10_design_system/shells';
const THEMES_DIR = 'platform/design-system/A10_design_system/themes';
const ID_RE = /^[a-z][a-z0-9-]*$/;
const SEMVER_RE = /^(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const CARET_RE = /^\^(\d+)\.(\d+)\.(\d+)$/;

const defaultIsDirectory = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const defaultReadJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

function cmpTuple(a, b) {
  for (let i = 0; i < 3; i++) { if (a[i] !== b[i]) return a[i] < b[i] ? -1 : 1; }
  return 0;
}

/** 校验 caret 范围（^x.y.z）是否满足给定 semver；^1.0.0 即 >=1.0.0 <2.0.0。 */
export function satisfiesCaret(range, version) {
  const rm = CARET_RE.exec(String(range));
  const vm = SEMVER_RE.exec(String(version));
  if (!rm || !vm) return false;
  const lo = rm.slice(1, 4).map(Number);
  const cur = vm.slice(1, 4).map(Number);
  if (lo[0] > 0) return cur[0] === lo[0] && cmpTuple(cur, lo) >= 0;
  if (lo[1] > 0) return cur[0] === 0 && cur[1] === lo[1] && cmpTuple(cur, lo) >= 0;
  return cur[0] === 0 && cur[1] === 0 && cur[2] === lo[2];
}

function validateSystemList(list, field, tag, ctx, errors) {
  if (!Array.isArray(list) || list.length === 0) { errors.push(`${tag}：${field} 必须是非空数组`); return []; }
  const out = [];
  for (const name of list) {
    if (typeof name !== 'string' || !name.trim()) { errors.push(`${tag}：${field} 含空系统名`); continue; }
    const sys = ctx.catalogSystems.get(name);
    if (!sys) { errors.push(`${tag}：${field} 引用未登记 System：${name}`); continue; }
    const spec = sys.spec || {};
    if (spec.lifecycle !== 'production' || spec.consumption !== 'runtime') {
      errors.push(`${tag}：${field} 只允许 catalog 中 production 且 consumption=runtime 的系统：${name}（当前 ${spec.lifecycle}/${spec.consumption}）`);
    }
    out.push(name);
  }
  return out;
}

function validateVersions(recipe, required, optional, tag, ctx, errors) {
  const versions = recipe.versions;
  if (!versions || typeof versions !== 'object' || Array.isArray(versions)) { errors.push(`${tag}：versions 必须是对象`); return; }
  const want = new Set([...required, ...optional]);
  const got = new Set(Object.keys(versions));
  for (const k of want) if (!got.has(k)) errors.push(`${tag}：versions 缺系统 ${k}`);
  for (const k of got) if (!want.has(k)) errors.push(`${tag}：versions 含不在 required∪optional 的系统 ${k}`);
  for (const [k, range] of Object.entries(versions)) {
    if (!CARET_RE.test(String(range))) { errors.push(`${tag}：versions.${k} 须为 ^x.y.z 范围（收到 ${JSON.stringify(range)}）`); continue; }
    const sys = ctx.catalogSystems.get(k);
    if (sys && !satisfiesCaret(range, sys.spec.version)) {
      errors.push(`${tag}：versions.${k}=${range} 不满足 catalog 当前 spec.version=${sys.spec.version}`);
    }
  }
}

function validateExamples(recipe, tag, ctx, errors) {
  const examples = recipe.examples;
  if (!Array.isArray(examples) || examples.length === 0) { errors.push(`${tag}：examples 必须是非空数组`); return; }
  let projectCount = 0;
  for (const ex of examples) {
    if (typeof ex !== 'string' || !ex.trim()) { errors.push(`${tag}：examples 含空路径`); continue; }
    const abs = path.join(ctx.repoRoot, ex);
    if (!ctx.exists(abs)) { errors.push(`${tag}：示例路径不存在：${ex}`); continue; }
    if (!ctx.isDirectory(abs)) continue;
    const pj = path.join(abs, 'project.json');
    if (!ctx.exists(pj)) {
      if (ctx.projectForm(abs) !== 'new') continue;
      projectCount += 1;
      const admitted = ctx.checkNewForm(abs);
      for (const err of admitted.errors ?? []) errors.push(`${tag}：示例项目 ${ex} 新形态准入不通过：${err}`);
      continue;
    }
    let manifest;
    try { manifest = ctx.readJson(pj); } catch (e) { errors.push(`${tag}：示例项目 ${ex}/project.json 解析失败：${e.message}`); continue; }
    projectCount += 1;
    const runtime = manifest.runtime ?? 'host';
    if (runtime !== recipe.scaffold?.runtime) {
      errors.push(`${tag}：示例项目 ${ex} runtime=${runtime} 与配方 scaffold.runtime=${recipe.scaffold?.runtime} 不一致`);
    }
    if (!Array.isArray(manifest.systems) || !recipe.requiredSystems.every((s) => manifest.systems.includes(s))) {
      errors.push(`${tag}：示例项目 ${ex} systems 未覆盖必选系统 ${(recipe.requiredSystems || []).join('、')}`);
    }
  }
  if (!projectCount) errors.push(`${tag}：examples 至少一个是含 project.json 的项目目录（新形态按 准入定义.json 判定）`);
}

/** 校验单条配方（纯函数；ctx 可注入文件系统与 catalog 索引供测试）。 */
export function validateRecipe(recipe, ctx) {
  const errors = [];
  const tag = `配方 ${recipe?.id || '(缺 id)'}`;
  if (!recipe || typeof recipe !== 'object') return [`${tag}：必须是对象`];
  const def = ctx.def ?? loadAdmissionDef();
  const admissionManifest = ctx.admissionManifest ?? loadManifest();
  const formCtx = {
    ...ctx,
    projectForm: ctx.projectForm ?? ((abs) => projectForm(abs, def)),
    checkNewForm: ctx.checkNewForm ?? ((abs) => cachedNewFormCheck(abs, def, admissionManifest)),
  };
  if (!ID_RE.test(recipe.id || '')) errors.push(`${tag}：id 须为 kebab-case（小写字母开头，字母/数字/连字符）`);
  if (!SEMVER_RE.test(recipe.version || '')) errors.push(`${tag}：version 须为 SemVer（如 1.0.0）`);
  for (const k of ['title', 'description']) {
    if (!String(recipe[k] ?? '').trim()) errors.push(`${tag}：${k} 不能为空`);
  }
  if (!Array.isArray(recipe.whenToUse) || recipe.whenToUse.length < 1 || recipe.whenToUse.some((x) => !String(x ?? '').trim())) {
    errors.push(`${tag}：whenToUse 至少一条非空适用场景`);
  }
  const sc = recipe.scaffold;
  if (!sc || typeof sc !== 'object') errors.push(`${tag}：缺 scaffold 对象`);
  else {
    if (!['host', 'standalone'].includes(sc.runtime)) errors.push(`${tag}：scaffold.runtime 只允许 host / standalone`);
    for (const k of ['shell', 'theme']) {
      const name = String(sc[k] ?? '').trim();
      if (!name) { errors.push(`${tag}：scaffold.${k} 不能为空`); continue; }
      const base = k === 'shell' ? SHELLS_DIR : THEMES_DIR;
      if (!ctx.isDirectory(path.join(ctx.repoRoot, base, name))) errors.push(`${tag}：scaffold.${k}="${name}" 目录不存在（${base}/${name}）`);
    }
  }
  const required = validateSystemList(recipe.requiredSystems, 'requiredSystems', tag, ctx, errors);
  const optional = validateSystemList(recipe.optionalSystems, 'optionalSystems', tag, ctx, errors);
  if (required.length && optional.length && required.some((s) => optional.includes(s))) {
    errors.push(`${tag}：optionalSystems 与 requiredSystems 不得相交`);
  }
  validateVersions(recipe, required, optional, tag, ctx, errors);
  validateExamples(recipe, tag, formCtx, errors);
  return errors;
}

/** 校验单个声明 recipe 的项目（纯函数）。recipe 为 undefined 表示配方不存在。 */
export function validateProjectRecipe(project, recipe) {
  const id = project?.id || '(缺 id)';
  const manifest = project?.manifest || {};
  const tag = `projects/${id}`;
  if (!recipe) return [`${tag}：project.json.recipe="${manifest.recipe}" 不存在于 recipes.json`];
  const errors = [];
  const runtime = manifest.runtime ?? 'host';
  if (runtime !== recipe.scaffold.runtime) {
    errors.push(`${tag}：runtime=${runtime} 与配方 ${recipe.id} scaffold.runtime=${recipe.scaffold.runtime} 不一致`);
  }
  if (!Array.isArray(manifest.systems)) { errors.push(`${tag}：声明 recipe 的项目必须有 systems 数组`); return errors; }
  for (const s of recipe.requiredSystems) {
    if (!manifest.systems.includes(s)) errors.push(`${tag}：systems 缺配方 ${recipe.id} 必选系统 ${s}`);
  }
  const allowed = new Set([...recipe.requiredSystems, ...recipe.optionalSystems]);
  for (const s of manifest.systems) {
    if (!allowed.has(s)) errors.push(`${tag}：systems 含配方 ${recipe.id} 必选＋可选之外的系统：${s}`);
  }
  return errors;
}

/** 扫描 projects/<id>：旧形态读 project.json，新形态读 package.json（manifest 仅供 recipe 一致性校验）。
 *  坏 JSON 以 manifest=null 表示；形态不明目录跳过。 */
export function scanProjects(root, def = loadAdmissionDef()) {
  const projectsDir = path.join(root, 'projects');
  if (!fs.existsSync(projectsDir)) return [];
  const out = [];
  for (const e of fs.readdirSync(projectsDir, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const dir = path.join(projectsDir, e.name);
    const form = projectForm(dir, def);
    const f = path.join(dir, form === 'legacy' ? 'project.json' : 'package.json');
    if (form === 'unknown' || !fs.existsSync(f)) continue;
    try { out.push({ id: e.name, form, manifest: JSON.parse(fs.readFileSync(f, 'utf8')) }); }
    catch { out.push({ id: e.name, form, manifest: null }); }
  }
  return out;
}

const admissionCache = new Map();
function cachedNewFormCheck(abs, def, manifest) {
  const key = `${abs}\0${def.invariants?.directoryCount ?? ''}`;
  if (!admissionCache.has(key)) admissionCache.set(key, checkProjectDir(abs, manifest, { def }));
  return admissionCache.get(key);
}

/** 配方门禁总校验（纯函数；projects 可注入，缺省不扫盘）。 */
export function validateRecipes({ recipesData, catalogData, repoRoot, exists = fs.existsSync, isDirectory = defaultIsDirectory, readJson = defaultReadJson, projects = [] }) {
  const errors = [];
  if (!recipesData || recipesData.schema !== 'kaiwu.recipes/1') {
    errors.push(`recipes.json schema 应为 kaiwu.recipes/1（现为 ${recipesData?.schema || '空'}）`);
  }
  const recipes = Array.isArray(recipesData?.recipes) ? recipesData.recipes : [];
  if (!recipes.length) errors.push('recipes.json 缺 recipes 数组或为空');
  const catalogSystems = new Map();
  for (const e of catalogData?.entities || []) {
    if (e?.kind === 'System') catalogSystems.set(e.metadata.name, e);
  }
  const ctx = { repoRoot, catalogSystems, exists, isDirectory, readJson };
  const seen = new Set();
  const byId = new Map();
  for (const r of recipes) {
    if (r?.id) {
      if (seen.has(r.id)) errors.push(`配方 id 重复：${r.id}`);
      seen.add(r.id);
      byId.set(r.id, r);
    }
    errors.push(...validateRecipe(r, ctx));
  }
  for (const p of projects) {
    if (!p?.manifest || p.manifest.recipe === undefined || p.manifest.recipe === null) continue;
    errors.push(...validateProjectRecipe(p, byId.get(p.manifest.recipe)));
  }
  return errors;
}

function readJsonFile(file, label) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { console.error(`✗ ${label} 读取失败：${e.message}`); process.exit(1); }
}

function main() {
  const recipesData = readJsonFile(recipesFile, 'recipes.json');
  const catalogData = readJsonFile(catalogFile, 'catalog.json');
  const projects = scanProjects(repoRoot);
  const errors = validateRecipes({ recipesData, catalogData, repoRoot, projects });
  const r = spawnSync(process.execPath, [generator, '--check'], { encoding: 'utf8' });
  if (r.status !== 0) {
    errors.push(`recipes README 与生成器输出不一致：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  }
  if (errors.length) {
    console.error(`✗ 配方检查未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`配方检查通过：${recipesData.recipes.length} 条配方字段/系统/版本/示例/项目一致性全部合规，README 投影一致。`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
