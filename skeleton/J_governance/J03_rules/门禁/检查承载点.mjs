#!/usr/bin/env node
// 门禁 R-DOC-07：单一承载登记
//   1) 登记表结构合法：schema、id 唯一、topic 非空、projections 为数组、gate 可空或指向真实脚本
//   2) 每条口径 owner 真实可定位（文件 / #锚点 / 一层一份的数据族通配），且 owner 不得是投影
//   3) 投影真实存在；生成器包（含 config.json）的 inputs 必须覆盖 owner（派生关系可追溯）
//   4) indexes 只存地址、真实存在，且不得与承载点混用
//   5) 旧称谓（按产出者分类）在全部 Markdown 中零残留
// 口径唯一源：J02_docs/分层标准.md §十二、J02_docs/承载点登记.json
// 用法：node J_governance/J03_rules/门禁/检查承载点.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // skeleton/
const registryPath = path.join(root, 'J_governance/J02_docs/承载点登记.json');
const errors = [];

const norm = (p) => p.replace(/^skeleton\//, '').replace(/^\.\//, '').replace(/\/+$/, '');
const isUnder = (p, base) => p === base || p.startsWith(base + '/');

/* 生成器包配置：用于判定投影与追溯派生关系 */
const genConfigs = [];
const genRoot = path.join(root, 'I_delivery/I01_build/generators');
if (fs.existsSync(genRoot)) {
  for (const d of fs.readdirSync(genRoot).sort()) {
    const cf = path.join(genRoot, d, 'config.json');
    if (!fs.existsSync(cf)) continue;
    try {
      const c = JSON.parse(fs.readFileSync(cf, 'utf8'));
      genConfigs.push({ name: c.name || d, inputs: (c.inputs || []).map(norm), outputs: (c.outputs || []).map(norm) });
    } catch {
      errors.push(`生成器配置不是合法 JSON：I_delivery/I01_build/generators/${d}/config.json`);
    }
  }
}

const GENERATED_HEAD = /本文由生成器产出|由生成器产出，勿手改|自动生成：|<!-- 自动生成/;
function isProjection(relRaw) {
  const rel = norm(relRaw);
  if (!rel) return false;
  if (path.basename(rel) === 'README.md') return true; // 层卡/目录说明是生成或豁免文档，不作为口径正本
  const abs = path.join(root, rel);
  if (rel.endsWith('.md') && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
    const head = fs.readFileSync(abs, 'utf8').split('\n').slice(0, 15).join('\n');
    if (GENERATED_HEAD.test(head)) return true;
  }
  const underOut = genConfigs.some((c) => c.outputs.some((o) => isUnder(rel, o)));
  const underIn = genConfigs.some((c) => c.inputs.some((i) => isUnder(rel, i)));
  return underOut && !underIn;
}

let reg;
try {
  reg = JSON.parse(fs.readFileSync(registryPath, 'utf8'));
} catch (e) {
  console.error(`✗ 单一承载登记未通过：读不到或解析失败 ${path.relative(root, registryPath)}（${e.message}）`);
  process.exit(1);
}
if (reg.schema !== 'carrier-registry/1') errors.push(`登记表 schema 必须是 carrier-registry/1（实际 ${reg.schema || '空'}）`);
const carriers = Array.isArray(reg.carriers) ? reg.carriers : [];
const indexes = Array.isArray(reg.indexes) ? reg.indexes : [];
if (!carriers.length) errors.push('登记表 carriers 为空：至少登记一条口径正本');
if (!Array.isArray(reg.indexes)) errors.push('登记表 indexes 必须是数组');

const ids = new Map();
const ownerFiles = new Set();
let projCount = 0;
let tracedCount = 0;

function ownerCovered(ownerBase, cfg) {
  const ownerDir = ownerBase.includes('*') ? ownerBase.slice(0, ownerBase.indexOf('*')).replace(/\/+$/, '') : ownerBase;
  return cfg.inputs.some((inp) => inp === ownerBase || inp === ownerDir || ownerBase.startsWith(inp + '/') || ownerDir.startsWith(inp + '/'));
}

for (const c of carriers) {
  const tag = `口径 ${c.id || '(缺 id)'}`;
  if (!c.id || typeof c.id !== 'string' || !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(c.id)) errors.push(`口径 id 不合规（小写点分，如 architecture.standards）：${c.id || '空'}`);
  else if (ids.has(c.id)) errors.push(`口径 id 重复：${c.id}`);
  else ids.set(c.id, c);
  if (!c.topic || typeof c.topic !== 'string' || !c.topic.trim()) errors.push(`${tag} 缺 topic（一句话主题）`);
  if (!c.owner || typeof c.owner !== 'string') {
    errors.push(`${tag} 缺 owner（唯一正本路径）`);
    continue;
  }
  const [ownerPathRaw, ...anchorParts] = c.owner.split('#');
  const ownerBase = norm(ownerPathRaw);
  const anchor = anchorParts.join('#').trim();
  const abs = path.join(root, ownerBase);

  if (isProjection(ownerBase)) errors.push(`${tag} 的 owner 是投影（${c.owner}）：投影不能当正本`);

  if (ownerBase.includes('*')) {
    if (anchor) errors.push(`${tag} 通配 owner 不支持 #锚点：${c.owner}`);
    const dir = path.dirname(abs);
    const pat = path.basename(abs);
    const re = new RegExp('^' + pat.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$');
    const matches = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => re.test(f)) : [];
    if (!matches.length) errors.push(`${tag} 通配 owner 未匹配到任何文件：${c.owner}`);
    for (const m of matches) ownerFiles.add(norm(path.relative(root, path.join(dir, m))));
  } else {
    if (!fs.existsSync(abs) || !fs.statSync(abs).isFile()) {
      errors.push(`${tag} 的 owner 不存在或不是文件：${ownerBase}`);
    } else {
      ownerFiles.add(ownerBase);
      if (anchor) {
        const text = fs.readFileSync(abs, 'utf8');
        const heads = [...text.matchAll(/^#{1,6}\s+(.+?)\s*$/gm)].map((m) => m[1].trim());
        if (!heads.includes(anchor)) errors.push(`${tag} 的锚点在 owner 中找不到：${c.owner}`);
      }
    }
  }

  if (!Array.isArray(c.projections)) {
    errors.push(`${tag} projections 必须是数组`);
  } else {
    for (const p of c.projections) {
      if (typeof p !== 'string' || !p.trim()) { errors.push(`${tag} projection 项为空`); continue; }
      const pRel = norm(p.split('#')[0]);
      const pAbs = path.join(root, pRel);
      projCount++;
      if (!fs.existsSync(pAbs)) { errors.push(`${tag} 的投影不存在：${p}`); continue; }
      const cfgPath = path.join(pAbs, 'config.json');
      if (fs.statSync(pAbs).isDirectory() && fs.existsSync(cfgPath)) {
        try {
          const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
          const ins = (cfg.inputs || []).map(norm);
          if (!ownerCovered(ownerBase, { inputs: ins })) errors.push(`${tag} 的投影生成器 ${p} 的 inputs 未覆盖 owner（${ownerBase}）：派生关系不可追溯`);
          else tracedCount++;
        } catch {
          errors.push(`${tag} 的投影生成器配置不合法：${p}/config.json`);
        }
      } else if (path.extname(pRel) === '.mjs') {
        tracedCount++;
      } else {
        errors.push(`${tag} 的投影须是生成器包（含 config.json）或 .mjs 脚本，才能验证派生来源：${p}`);
      }
    }
  }

  const gates = c.gate == null ? [] : Array.isArray(c.gate) ? c.gate : [c.gate];
  for (const g of gates) {
    if (typeof g !== 'string' || !g.endsWith('.mjs')) { errors.push(`${tag} 的 gate 须为 .mjs 路径或 null：${g}`); continue; }
    if (!fs.existsSync(path.join(root, norm(g)))) errors.push(`${tag} 的 gate 不存在：${g}`);
  }
}

for (const ix of indexes) {
  if (typeof ix !== 'string' || !ix.trim()) { errors.push('indexes 项须为非空路径字符串'); continue; }
  const rel = norm(ix);
  if (!fs.existsSync(path.join(root, rel))) errors.push(`索引不存在：${ix}`);
  if (ownerFiles.has(rel)) errors.push(`同一文件不能既是承载点又是索引：${ix}`);
  if (isProjection(rel)) errors.push(`索引不能是投影：${ix}`);
}

/* 旧称谓（按产出者分类）零残留：扫全部 Markdown（含生成物） */
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'output', 'out']);
const BANNED = [/人工维护/, /人工源/];
let mdChecked = 0;
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { walk(p); continue; }
    if (!e.name.endsWith('.md')) continue;
    mdChecked++;
    const rel = path.relative(root, p);
    const lines = fs.readFileSync(p, 'utf8').split('\n');
    lines.forEach((line, i) => {
      if (BANNED.some((re) => re.test(line))) errors.push(`旧称谓残留：${rel}:${i + 1}（改用 承载点/投影/索引/运行态）`);
    });
  }
})(root);

if (errors.length) {
  console.error(`✗ 单一承载登记未通过（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`单一承载登记通过：${carriers.length} 条口径 / ${ownerFiles.size} 个正本（含逐层数据族）/ ${projCount} 项投影（${tracedCount} 项派生可追溯）/ ${indexes.length} 个索引 / ${mdChecked} 篇 Markdown 旧称谓零残留`);
