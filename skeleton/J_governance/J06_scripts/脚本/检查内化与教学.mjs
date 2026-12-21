// 检查内化与教学.mjs — R-CN-19 内化登记与来源可控 / R-CN-20 教学义务结构在位
// 事实源：J02_docs/内化登记.json；技能 J04_skills/技能/governance-role/（§六/§九）；
// 教学方法唯一源 J02_docs/认知地图.md；汇报末段四行唯一源 流程/交付与复盘流程.md。
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)); // skeleton/
const errs = [];
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* R-CN-19 内化登记 */
const DEPTHS = new Set(['rehost', 'replatform', 'refactor', 'repurchase', 'retain', 'retire']);
const reg = JSON.parse(read('J_governance/J02_docs/内化登记.json'));
for (const e of reg.entries || []) {
  const tag = `内化/${e.name || '?'}`;
  if (!e.name) errs.push(`${tag}: 缺 name（R-CN-19）`);
  if (!DEPTHS.has(e.depth)) errs.push(`${tag}: depth 非 7R 封闭值（R-CN-19）`);
  if (e.status === 'active') {
    for (const k of ['license_spdx', 'owner', 'warranty_until', 'exit_condition']) {
      if (!e[k]) errs.push(`${tag}: active 缺 ${k}（R-CN-19）`);
    }
    const s = e.source || {};
    for (const k of ['url', 'commit', 'sha256']) {
      if (!s[k]) errs.push(`${tag}: source 缺 ${k}（provenance 可追溯，R-CN-19）`);
    }
    if (e.depth === 'rehost' && !existsSync(join(ROOT, 'vendor', e.name))) {
      errs.push(`${tag}: rehost 过渡期 vendor/${e.name} 快照不在位（R-CN-19）`);
    }
    if (e.depth !== 'rehost' && e.depth !== 'retain' && e.depth !== 'retire' && existsSync(join(ROOT, 'vendor', e.name))) {
      errs.push(`${tag}: 已重实现/换套仍留 vendor 取证快照（验收后删的是取证副本，非重实现资产；Git 留痕，R-CN-19）`);
    }
    if (e.passport) {
      const pp = JSON.parse(read(e.passport));
      const origin = JSON.stringify(pp.origin || {});
      for (const v of [s.url, s.commit, e.license_spdx]) {
        if (v && !origin.includes(v)) errs.push(`${tag}: passport.origin 与登记不一致（${v}，R-CN-19）`);
      }
    }
    // 架构隔离契约（R-CN-19）：来源可控 ≠ 架构不绑死。refactor/replatform 须声明 isolation。
    if (e.depth === 'refactor' || e.depth === 'replatform') {
      const iso = e.isolation || {};
      for (const k of ['kernel_layers', 'port_contract', 'adapters', 'forbidden_imports', 'verify_command']) {
        if (!iso[k]) errs.push(`${tag}: 缺 isolation.${k}（架构隔离契约，R-CN-19）`);
      }
      if (Array.isArray(iso.kernel_layers) && iso.kernel_layers.length) {
        for (const c of iso.kernel_layers) {
          if (!/^(?:[DC]\d{2}|A05)$/.test(c)) errs.push(`${tag}: isolation.kernel_layers 含非内核层码 ${c}（须 Dxx/Cxx，或端侧纯计算内核 A05 且经 ADR 说明，R-CN-19）`);
        }
      }
      if (Array.isArray(iso.forbidden_imports)) {
        if (!iso.forbidden_imports.length) errs.push(`${tag}: isolation.forbidden_imports 空（禁入内核符号清单须非空，R-CN-19）`);
      }
      if (iso.port_contract && !existsSync(join(ROOT, iso.port_contract))) {
        errs.push(`${tag}: isolation.port_contract 路径不存在（${iso.port_contract}，R-CN-19）`);
      }
      if (iso.verify_command && !iso.verify_command.includes('检查依赖方向.mjs')) {
        errs.push(`${tag}: isolation.verify_command 未指向架构实证脚本（默认 检查依赖方向.mjs，R-CN-19）`);
      }
    }
  }
  if (e.status === 'retired' && existsSync(join(ROOT, 'vendor', e.name))) {
    errs.push(`${tag}: retired 仍留 vendor 快照（R-CN-19）`);
  }
}

/* R-CN-20 教学义务结构在位（"讲没讲懂"靠 teach-back 人工兜，结构机器兜） */
const must = [
  ['J_governance/J04_skills/技能/governance-role/SKILL.md', '## 九、教学与说人话'],
  ['J_governance/J02_docs/认知地图.md', '说人话三件套'],
  ['J_governance/J02_docs/认知地图.md', 'teach-back'],
  ['J_governance/J04_skills/流程/交付与复盘流程.md', 'teach-back'],
  ['J_governance/J04_skills/流程/并行施工流程.md', '教学'],
  ['J_governance/J04_skills/技能/governance-role/references/执行卡模板.md', '教学栏'],
  ['J_governance/J04_skills/技能/governance-role/references/执行卡模板.md', '加载协议'],
  ['J_governance/J04_skills/技能/governance-role/references/执行卡模板.md', '归口回执'],
  ['J_governance/J04_skills/技能/governance-role/references/执行卡模板.md', '第一回合'],
  ['J_governance/J04_skills/技能/governance-role/SKILL.md', '归口回执'],
  ['J_governance/J04_skills/技能/governance-role/SKILL.md', '第一回合'],
  ['J_governance/J09_control_plane/加载协议.md', '第一回合'],
  ['J_governance/J04_skills/流程/并行施工流程.md', '归口回执'],
  ['J_governance/J04_skills/流程/并行施工流程.md', '第一回合'],
];
for (const [p, needle] of must) {
  if (!existsSync(join(ROOT, p))) { errs.push(`教学义务载体缺失：${p}（R-CN-20）`); continue; }
  if (!read(p).includes(needle)) errs.push(`${p} 缺「${needle}」（R-CN-20）`);
}

/* R-CN-20 开工入口结构：每张执行卡（S*.md）必须带加载协议与归口回执指针，新会话不漏加载 */
const cardDir = 'J_governance/J04_skills/流程/执行卡';
let cardCount = 0;
for (const f of readdirSync(join(ROOT, cardDir)).filter((n) => /^S.*\.md$/.test(n))) {
  cardCount++;
  const p = `${cardDir}/${f}`;
  const txt = existsSync(join(ROOT, p)) ? read(p) : '';
  for (const needle of ['加载协议', '归口回执', '第一回合']) {
    if (!txt.includes(needle)) errs.push(`${p} 缺「${needle}」（R-CN-20 开工入口）`);
  }
}

/* R-CN-23 决策与债务留痕：ADR 必填字段与状态机；技术债台账六字段与到期复审 */
const ADR_DIR = 'J_governance/J02_docs/adr';
const ADR_STATES = new Set(['proposed', 'accepted', 'deprecated', 'superseded']);
const ADR_FIELDS = ['状态', '日期', 'deciders', 'next_review_due', '背景', '决策', '考虑过的选项', '后果'];
let adrCount = 0;
if (existsSync(join(ROOT, ADR_DIR))) {
  const adrFiles = readdirSync(join(ROOT, ADR_DIR)).filter((n) => /^ADR-.*\.md$/.test(n));
  const seenIds = new Set();
  for (const f of adrFiles) {
    adrCount++;
    const p = `${ADR_DIR}/${f}`;
    const txt = read(p);
    const m = f.match(/^ADR-(\d+)/);
    if (!m) errs.push(`${p}: 文件名须以 ADR-<编号> 开头（R-CN-23）`);
    else if (seenIds.has(m[1])) errs.push(`${p}: ADR 编号 ${m[1]} 重复（R-CN-23）`);
    else seenIds.add(m[1]);
    for (const field of ADR_FIELDS) {
      if (!txt.includes(field)) errs.push(`${p}: 缺 ADR 必填字段「${field}」（R-CN-23）`);
    }
    const stateMatch = txt.match(/状态[：:]\s*(\w+)/);
    if (stateMatch && !ADR_STATES.has(stateMatch[1])) {
      errs.push(`${p}: ADR 状态非法「${stateMatch[1]}」，须 proposed/accepted/deprecated/superseded（R-CN-23）`);
    }
    const dueMatch = txt.match(/next_review_due[：:]\s*([0-9]{4}-[0-9]{2}-[0-9]{2})/);
    if (dueMatch && dueMatch[1] < new Date().toISOString().slice(0, 10)) {
      errs.push(`${p}: ADR 到期未复审（next_review_due ${dueMatch[1]}，R-CN-23）`);
    }
  }
}

const DEBT_FILE = 'J_governance/J02_docs/技术债台账.json';
const DEBT_FIELDS = ['id', 'title', 'principal', 'interest_metric', 'repair_trigger', 'owner', 'risk_acceptor', 'due', 'status'];
let debtCount = 0;
if (existsSync(join(ROOT, DEBT_FILE))) {
  try {
    const ledger = JSON.parse(read(DEBT_FILE));
    if (ledger.schema !== 'tech-debt-ledger/1') errs.push(`${DEBT_FILE}: schema 须为 tech-debt-ledger/1（R-CN-23）`);
    const ids = new Set();
    const today = new Date().toISOString().slice(0, 10);
    for (const e of ledger.entries || []) {
      debtCount++;
      const tag = `技术债/${e.id || '?'}`;
      for (const k of DEBT_FIELDS) {
        if (!e[k]) errs.push(`${tag}: 缺必填字段 ${k}（R-CN-23）`);
      }
      if (e.id) {
        if (ids.has(e.id)) errs.push(`${tag}: id 重复（R-CN-23）`);
        ids.add(e.id);
      }
      if (e.due && !/^\d{4}-\d{2}-\d{2}$/.test(e.due)) errs.push(`${tag}: due 须为 YYYY-MM-DD（R-CN-23）`);
      if (e.due && e.status === 'accepted' && e.due < today) {
        errs.push(`${tag}: 技术债到期未偿还（due ${e.due}，须复审或关闭，R-CN-23）`);
      }
    }
  } catch (err) {
    errs.push(`${DEBT_FILE}: JSON 解析失败（${err.message}，R-CN-23）`);
  }
}

if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
console.log(`内化与教学门禁绿：${(reg.entries || []).length} 条内化登记，${adrCount} 条 ADR，${debtCount} 条技术债，教学义务与开工入口结构在位（${cardCount} 张执行卡）`);