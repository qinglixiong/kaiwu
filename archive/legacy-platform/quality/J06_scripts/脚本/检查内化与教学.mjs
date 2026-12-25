#!/usr/bin/env node
// R-CN-19 内化来源与架构隔离 + R-CN-23 ADR/技术债留痕。
// 旧 AC01–AC10 / 83-Layer 资产类目已退役，不再作为新架构准入条件。
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const platformRoot = fileURLToPath(new URL('../../../', import.meta.url));
const repoRoot = path.resolve(platformRoot, '..');
const errors = [];
const read = (relative) => readFileSync(path.join(platformRoot, relative), 'utf8');
const existsPlatform = (relative) => existsSync(path.join(platformRoot, relative));
const existsRepo = (relative) => existsSync(path.join(repoRoot, relative));
const DEPTHS = new Set(['rehost', 'replatform', 'refactor', 'repurchase', 'retain', 'retire']);

const registryPath = 'governance/J02_docs/内化登记.json';
let registry;
try { registry = JSON.parse(read(registryPath)); }
catch (error) {
  console.error(`内化登记无法读取：${error.message}`);
  process.exit(1);
}
if (registry.schema !== 'kaiwu.internalized-assets/2') errors.push('内化登记 schema 须为 kaiwu.internalized-assets/2');

for (const entry of registry.entries ?? []) {
  const tag = `内化/${entry.name || '?'}`;
  if (!entry.name) errors.push(`${tag}: 缺 name`);
  if (!DEPTHS.has(entry.depth)) errors.push(`${tag}: depth 不在六类内化深度词表`);
  if (!['active', 'retired'].includes(entry.status)) errors.push(`${tag}: status 须为 active 或 retired`);

  if (entry.status === 'active') {
    for (const key of ['license_spdx', 'owner', 'warranty_until', 'exit_condition']) {
      if (!entry[key]) errors.push(`${tag}: active 缺 ${key}`);
    }
    if (entry.warranty_until && !/^\d{4}-\d{2}-\d{2}$/.test(entry.warranty_until)) errors.push(`${tag}: warranty_until 须为 YYYY-MM-DD`);

    const source = entry.source ?? {};
    for (const key of ['url', 'commit', 'sha256']) if (!source[key]) errors.push(`${tag}: source 缺 ${key}`);
    if (source.sha256 && !/^[a-f0-9]{64}$/i.test(source.sha256)) errors.push(`${tag}: source.sha256 须为 64 位十六进制摘要`);

    if (entry.depth === 'rehost' && !existsPlatform(`vendor/${entry.name}`)) {
      errors.push(`${tag}: rehost 过渡期 vendor/${entry.name} 快照不在位`);
    }
    if (!['rehost', 'retain', 'retire'].includes(entry.depth) && existsPlatform(`vendor/${entry.name}`)) {
      errors.push(`${tag}: 已重实现/换套仍留 vendor 取证快照`);
    }

    if (entry.passport) {
      try {
        const passport = JSON.parse(read(entry.passport));
        const origin = JSON.stringify(passport.origin ?? {});
        for (const value of [source.url, source.commit, entry.license_spdx]) {
          if (value && !origin.includes(value)) errors.push(`${tag}: passport.origin 与登记不一致（${value}）`);
        }
      } catch (error) { errors.push(`${tag}: passport 无法读取（${error.message}）`); }
    }

    if (['refactor', 'replatform'].includes(entry.depth)) {
      const isolation = entry.isolation ?? {};
      for (const key of ['core_boundaries', 'port_contract', 'adapters', 'forbidden_imports', 'verify_command']) {
        if (!isolation[key]) errors.push(`${tag}: 缺 isolation.${key}`);
      }
      if (!Array.isArray(entry.capabilities) || !entry.capabilities.length
        || entry.capabilities.some((id) => !/^kaiwu\.[a-z0-9.-]+$/.test(id))) {
        errors.push(`${tag}: capabilities 须为非空稳定 kaiwu.* ID 数组`);
      }
      if (!Array.isArray(isolation.core_boundaries) || !isolation.core_boundaries.length) {
        errors.push(`${tag}: isolation.core_boundaries 须为非空边界 ID 数组`);
      }
      if (!Array.isArray(isolation.adapters) || !isolation.adapters.length) {
        errors.push(`${tag}: isolation.adapters 须为非空路径数组`);
      } else {
        for (const adapter of isolation.adapters) if (!existsRepo(adapter)) errors.push(`${tag}: adapter 路径不存在（${adapter}）`);
      }
      if (!Array.isArray(isolation.forbidden_imports) || !isolation.forbidden_imports.length) {
        errors.push(`${tag}: isolation.forbidden_imports 须为非空禁入符号数组`);
      }
      if (isolation.port_contract && !existsPlatform(isolation.port_contract)) {
        errors.push(`${tag}: isolation.port_contract 路径不存在（${isolation.port_contract}）`);
      }
      if (typeof isolation.verify_command === 'string' && !isolation.verify_command.startsWith('manual:')) {
        const commandPath = isolation.verify_command.replace(/^node\s+/, '').split(/\s+/)[0];
        if (!existsRepo(commandPath)) errors.push(`${tag}: verify_command 指向不存在的脚本（${commandPath}）`);
      }
    }
  }

  if (entry.status === 'retired' && existsPlatform(`vendor/${entry.name}`)) {
    errors.push(`${tag}: retired 仍留 vendor 快照`);
  }
}

// R-CN-30 旧层类目/83 层映射已降为历史取证，不再约束 capability 登记。

// R-CN-23 ADR 必填字段与状态机
const adrDirectory = path.join(platformRoot, 'governance/J02_docs/adr');
const validStates = new Set(['proposed', 'accepted', 'deprecated', 'superseded']);
const requiredFields = ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果'];
let adrCount = 0;
if (existsSync(adrDirectory)) {
  const files = readdirSync(adrDirectory).filter((name) => /^ADR-.*\.md$/.test(name));
  const seen = new Set();
  for (const file of files) {
    adrCount++;
    const relative = `governance/J02_docs/adr/${file}`;
    const source = read(relative);
    const id = file.match(/^ADR-(\d+)/)?.[1];
    if (!id) errors.push(`${relative}: 文件名须以 ADR-<编号> 开头`);
    else if (seen.has(id)) errors.push(`${relative}: ADR 编号 ${id} 重复`);
    else seen.add(id);

    for (const field of requiredFields) if (!source.includes(field)) errors.push(`${relative}: 缺 ADR 必填字段「${field}」`);
    const state = source.match(/状态[：:]\s*(\w+)/)?.[1];
    if (state && !validStates.has(state)) errors.push(`${relative}: ADR 状态非法「${state}」`);
    const due = source.match(/next_review_due[：:]\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/)?.[1];
    if (due && due < new Date().toISOString().slice(0, 10)) errors.push(`${relative}: ADR 到期未复审（next_review_due ${due}）`);
  }
}

// 技术债台账：只有被接受的债务到期才阻断；关闭/已偿还记录保留历史。
const debtPath = 'governance/J02_docs/技术债台账.json';
let debtCount = 0;
if (existsPlatform(debtPath)) {
  try {
    const ledger = JSON.parse(read(debtPath));
    if (ledger.schema !== 'tech-debt-ledger/1') errors.push(`${debtPath}: schema 须为 tech-debt-ledger/1`);
    const required = ['id', 'title', 'principal', 'interest_metric', 'repair_trigger', 'owner', 'risk_acceptor', 'due', 'status'];
    const ids = new Set();
    const today = new Date().toISOString().slice(0, 10);
    for (const item of ledger.entries ?? []) {
      debtCount++;
      const tag = `技术债/${item.id || '?'}`;
      for (const key of required) if (!item[key]) errors.push(`${tag}: 缺必填字段 ${key}`);
      if (item.id && ids.has(item.id)) errors.push(`${tag}: id 重复`);
      if (item.id) ids.add(item.id);
      if (item.due && !/^\d{4}-\d{2}-\d{2}$/.test(item.due)) errors.push(`${tag}: due 须为 YYYY-MM-DD`);
      if (item.due && item.status === 'accepted' && item.due < today) errors.push(`${tag}: 技术债到期未偿还（due ${item.due}）`);
    }
  } catch (error) { errors.push(`${debtPath}: JSON 解析失败（${error.message}）`); }
}

if (errors.length) {
  console.error(`内化登记与 ADR 治理检查失败（${errors.length} 项）：\n- ` + errors.join('\n- '));
  process.exit(1);
}
console.log(`内化登记与 ADR 治理检查通过：${registry.entries?.length ?? 0} 条内化资产，${adrCount} 条 ADR，${debtCount} 条技术债；旧层类目仅作历史记录。`);
