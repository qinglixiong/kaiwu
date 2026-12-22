#!/usr/bin/env node
// 门禁 R-ARCH-07：平台软件目录（Software Catalog）
//   1) 结构：catalog.json 合法，System / Component / API 三类实体字段齐全，name 唯一
//   2) 引用：providesApis / consumesApis / dependsOn 都能解析到实体；owner 指向真实 System
//   3) 路径：每个实体 spec.path 真实存在
//   4) 归位：83 层目录与 Component 一一对应，一层一主、不重不漏
//   5) 项目：projects/<id>/project.json 的 systems 必须是已登记 System 数组（缺声明由检查系统装配拦）
//   6) 系统门面：catalog.json 的 metadata.annotations["kaiwu.dev/system-entry"] 必须指向已存在文件；
//      平台内存在 platform/<system>/index.mjs 时必须在 catalog 注解登记（防影子入口）
//   7) 生成物：目录.md 与 entries/ 必须与 catalog.json 一致（software-catalog 生成器 --check）
// 口径：governance/J02_docs/software-catalog/catalog.json
// 用法：node governance/J03_rules/门禁/检查软件目录.mjs
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const catalogDir = path.join(platformRoot, 'governance/J02_docs/software-catalog');
const catalogFile = path.join(catalogDir, 'catalog.json');
const generator = path.join(platformRoot, 'delivery/I01_build/generators/software-catalog/build.mjs');
const LIFECYCLES = new Set(['production', 'experimental', 'deprecated']);
const COMP_TYPES = new Set(['library', 'tooling', 'documentation', 'scaffold']);
const errors = [];

function readCatalog() {
  try {
    const c = JSON.parse(fs.readFileSync(catalogFile, 'utf8'));
    if (c.schema !== 'software-catalog/1') errors.push(`catalog.json schema 应为 software-catalog/1（现为 ${c.schema || '空'}）`);
    if (!Array.isArray(c.domains) || !c.domains.length) errors.push('catalog.json 缺 domains');
    if (!Array.isArray(c.entities) || !c.entities.length) errors.push('catalog.json 缺 entities');
    return c;
  } catch (e) {
    errors.push(`catalog.json 读取失败：${e.message}`);
    return { domains: [], entities: [] };
  }
}

function scanLayerDirs() {
  const map = new Map();
  for (const sys of fs.readdirSync(platformRoot)) {
    const sysPath = path.join(platformRoot, sys);
    if (!fs.statSync(sysPath).isDirectory()) continue;
    for (const ld of fs.readdirSync(sysPath)) {
      const m = ld.match(/^([A-J]\d\d)_/);
      if (!m) continue;
      const abs = path.join(sysPath, ld);
      if (fs.statSync(abs).isDirectory()) map.set(m[1], `platform/${sys}/${ld}`);
    }
  }
  return map;
}

function checkStructure(cat) {
  const domains = new Set((cat.domains || []).map((d) => d?.name).filter(Boolean));
  const seen = new Map();
  const systems = new Map();
  const apis = new Map();
  const comps = [];
  for (const e of cat.entities) {
    const tag = `${e?.kind || '?'} ${e?.metadata?.name || '(缺名)'}`;
    if (!['System', 'Component', 'API'].includes(e?.kind)) { errors.push(`${tag}：kind 只允许 System / Component / API`); continue; }
    const name = e.metadata?.name;
    if (!name || !/^[a-z0-9][a-z0-9-]*(\/[a-z0-9][a-z0-9-]*)?$/.test(name)) { errors.push(`${tag}：metadata.name 须为小写 kebab-case（API 允许 system/name 形式）`); continue; }
    const key = `${e.kind}:${name}`;
    if (seen.has(key)) errors.push(`${tag}：name 重复`);
    seen.set(key, true);
    const spec = e.spec || {};
    if (!LIFECYCLES.has(spec.lifecycle)) errors.push(`${tag}：spec.lifecycle 须为 production / experimental / deprecated`);
    if (e.kind === 'System') {
      if (!e.metadata.title || !e.metadata.description) errors.push(`${tag}：缺 title 或 description`);
      if (!domains.has(spec.domain)) errors.push(`${tag}：spec.domain 未登记（${spec.domain || '空'}）`);
      if (!String(spec.owner || '').startsWith('group:')) errors.push(`${tag}：spec.owner 须指向 group:`);
      for (const k of ['providesApis', 'dependsOn', 'consumesApis']) {
        if (!Array.isArray(spec[k])) errors.push(`${tag}：spec.${k} 必须是数组`);
      }
      const entry = e.metadata.annotations?.['kaiwu.dev/system-entry'];
      const expectedEntry = `platform/${name}/index.mjs`;
      if (entry !== undefined) {
        if (typeof entry !== 'string' || entry !== expectedEntry) errors.push(`${tag}：kaiwu.dev/system-entry 必须是 "${expectedEntry}"（现为 ${JSON.stringify(entry)}）`);
        else if (!fs.existsSync(path.join(repoRoot, entry))) errors.push(`${tag}：系统门面文件不存在 ${entry}`);
      } else if (fs.existsSync(path.join(repoRoot, expectedEntry))) {
        errors.push(`${tag}：存在 ${expectedEntry} 但 catalog.json 未登记 kaiwu.dev/system-entry（影子入口）`);
      }
      systems.set(name, e);
    } else if (e.kind === 'API') {
      if (!spec.path || !fs.existsSync(path.join(repoRoot, spec.path))) errors.push(`${tag}：spec.path 不存在（${spec.path || '空'}）`);
      if (!spec.owner || !String(spec.owner).startsWith('system:kaiwu/')) errors.push(`${tag}：spec.owner 须为 system:kaiwu/<name>`);
      apis.set(name, e);
    } else {
      comps.push(e);
    }
  }
  return { systems, apis, comps };
}

function checkRefs(cat, idx) {
  for (const s of idx.systems.values()) {
    const tag = `System ${s.metadata.name}`;
    for (const ref of s.spec.providesApis || []) {
      if (!ref.startsWith('api:') || !idx.apis.has(ref.slice(4))) errors.push(`${tag}：providesApis 引用不存在（${ref}）`);
    }
    for (const ref of s.spec.consumesApis || []) {
      if (!ref.startsWith('api:') || !idx.apis.has(ref.slice(4))) errors.push(`${tag}：consumesApis 引用不存在（${ref}）`);
    }
    for (const ref of s.spec.dependsOn || []) {
      if (!ref.startsWith('system:kaiwu/') || !idx.systems.has(ref.slice('system:kaiwu/'.length))) errors.push(`${tag}：dependsOn 引用不存在（${ref}）`);
    }
  }
  for (const a of idx.apis.values()) {
    const owner = String(a.spec.owner || '').replace(/^system:kaiwu\//, '');
    if (!idx.systems.has(owner)) errors.push(`API ${a.metadata.name}：owner 指向不存在的 System（${a.spec.owner}）`);
  }
}

function checkComponents(idx, layers) {
  const owners = new Map();
  for (const c of idx.comps) {
    const tag = `Component ${c.metadata.name}`;
    const spec = c.spec || {};
    if (!idx.systems.has(spec.system)) errors.push(`${tag}：spec.system 不存在（${spec.system || '空'}）`);
    if (!COMP_TYPES.has(spec.type)) errors.push(`${tag}：spec.type 只允许 library / tooling / documentation / scaffold`);
    if (!spec.layer) errors.push(`${tag}：缺 spec.layer`);
    if (!spec.path || !fs.existsSync(path.join(repoRoot, spec.path))) errors.push(`${tag}：spec.path 不存在（${spec.path || '空'}）`);
    if (owners.has(spec.layer)) errors.push(`层 ${spec.layer} 重复归位：${owners.get(spec.layer)} 与 ${c.metadata.name}`);
    owners.set(spec.layer, c.metadata.name);
    const real = layers.get(spec.layer);
    if (!real) errors.push(`${tag}：层 ${spec.layer} 在仓库中不存在`);
    else if (real !== spec.path) errors.push(`${tag}：path 与真实目录不一致（catalog ${spec.path} vs 实际 ${real}）`);
  }
  for (const code of layers.keys()) {
    if (!owners.has(code)) errors.push(`层 ${code} 未归位（${layers.get(code)} 没有对应 Component）`);
  }
  for (const s of idx.systems.values()) {
    if (!idx.comps.some((c) => c.spec.system === s.metadata.name)) errors.push(`System ${s.metadata.name}：名下没有任何 Component`);
  }
}

function checkProjects(idx) {
  const projectsRoot = path.join(repoRoot, 'projects');
  if (!fs.existsSync(projectsRoot)) return 0;
  let checked = 0;
  for (const id of fs.readdirSync(projectsRoot)) {
    const f = path.join(projectsRoot, id, 'project.json');
    if (!fs.existsSync(f)) continue;
    let m;
    try { m = JSON.parse(fs.readFileSync(f, 'utf8')); } catch { errors.push(`projects/${id}/project.json 不是合法 JSON`); continue; }
    if (m.systems === undefined) continue;
    if (!Array.isArray(m.systems)) { errors.push(`projects/${id}/project.json systems 必须是数组`); continue; }
    for (const name of m.systems) {
      if (!idx.systems.has(name)) errors.push(`projects/${id}/project.json systems 引用了未登记 System：${name}`);
    }
    checked++;
  }
  return checked;
}

function main() {
  const cat = readCatalog();
  const idx = checkStructure(cat);
  checkRefs(cat, idx);
  const layers = scanLayerDirs();
  checkComponents(idx, layers);
  const projectCount = checkProjects(idx);
  const r = spawnSync(process.execPath, [generator, '--check'], { cwd: platformRoot, encoding: 'utf8' });
  if (r.status !== 0) errors.push(`software-catalog 生成物不一致：${(r.stderr || r.stdout || '').trim().split('\n')[0]}`);
  if (errors.length) {
    console.error(`✗ 软件目录检查未通过（${errors.length} 项）：\n- ${errors.join('\n- ')}`);
    process.exit(1);
  }
  console.log(`软件目录检查通过：${idx.systems.size} 个 System / ${idx.comps.length} 个 Component（${layers.size} 层全部归位）/ ${idx.apis.size} 个 API / ${projectCount} 个项目清单已验。`);
}

main();
