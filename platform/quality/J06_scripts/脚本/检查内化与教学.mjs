// 检查内化与教学.mjs — R-CN-19 内化登记与来源可控 / R-CN-20 教学义务结构在位
// 事实源：J02_docs/内化登记.json；技能 J04_skills/技能/governance-role/（§六/§九）；
// 教学方法唯一源 J02_docs/认知地图.md；汇报末段四行唯一源 流程/交付与复盘流程.md。
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../../../', import.meta.url)); // platform/
const errs = [];
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/* R-CN-19 内化登记 */
const DEPTHS = new Set(['rehost', 'replatform', 'refactor', 'repurchase', 'retain', 'retire']);
const reg = JSON.parse(read('governance/J02_docs/内化登记.json'));
for (const e of reg.entries || []) {
  const tag = `内化/${e.name || '?'}`;
  if (!e.name) errs.push(`${tag}: 缺 name（R-CN-19）`);
  if (!DEPTHS.has(e.depth)) errs.push(`${tag}: depth 不在 6 类内化深度封闭词表（DEPTHS）（R-CN-19）`);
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


/* R-CN-30 内化资产类目（AC01–AC10）、设计层领域边界与项目配置口径
   真源＝governance/J02_docs/内化资产类目.json；只守治理口径与登记，不重复 A10 实现门禁。 */
const REPO_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));
const existsRel = (p) => existsSync(p.startsWith('platform/') ? join(REPO_ROOT, p) : join(ROOT, p))
  || existsSync(join(ROOT, p)) || existsSync(join(REPO_ROOT, p));
const CLASS_FILE = 'governance/J02_docs/内化资产类目.json';
let classReg = null;
try { classReg = JSON.parse(read(CLASS_FILE)); } catch (err) { errs.push(`${CLASS_FILE}: 读取或解析失败（${err.message}，R-CN-30）`); }
const classIds = new Set();
const layerOwners = new Map();
let classCount = 0;
if (classReg) {
  if (classReg.schema !== 'absorb-asset-classes/1') errs.push(`${CLASS_FILE}: schema 须为 absorb-asset-classes/1（R-CN-30）`);
  const classes = Array.isArray(classReg.classes) ? classReg.classes : [];
  classCount = classes.length;
  const sections = Array.isArray(classReg.shared?.card_sections) ? classReg.shared.card_sections : [];
  if (!sections.length) errs.push(`${CLASS_FILE}: shared.card_sections 为空（操作卡九节统一口径，R-CN-30）`);
  const required = ['id', 'name', 'summary', 'layers', 'default_depth', 'depth_rules', 'variant_axes', 'planning_fields', 'inputs', 'placement', 'contract', 'evidence', 'anti_patterns', 'registration', 'compat_matrix', 'gates', 'card', 'example_paths', 'checklist'];
  for (const c of classes) {
    const tag = `类目/${c.id || '?'}`;
    for (const k of required) {
      const v = c[k];
      const empty = v === undefined || v === null || v === '' || (Array.isArray(v) && v.length === 0);
      if (empty && !(c.id === 'AC01' && (k === 'variant_axes' || k === 'layers'))) errs.push(`${tag}: 缺必填字段或为空 ${k}（R-CN-30）`);
    }
    if (!/^AC\d{2}$/.test(c.id || '')) errs.push(`${tag}: id 须为 AC<两位数字>（R-CN-30）`);
    else if (classIds.has(c.id)) errs.push(`${tag}: id 重复（R-CN-30）`);
    else classIds.add(c.id);
    if (!DEPTHS.has(c.default_depth)) errs.push(`${tag}: default_depth 不在 DEPTHS（R-CN-30）`);
    if (!Array.isArray(c.anti_patterns) || !c.anti_patterns.length) errs.push(`${tag}: anti_patterns 须非空数组（R-CN-30）`);
    if (!Array.isArray(c.planning_fields) || c.planning_fields.length < 7) errs.push(`${tag}: planning_fields 须至少 7 列（⓪ 套规划七列，R-CN-30）`);
    for (const layer of c.layers || []) {
      if (layerOwners.has(layer)) errs.push(`${tag}: 层码 ${layer} 同时归 ${layerOwners.get(layer)}（83 层不重不漏，R-CN-30）`);
      else layerOwners.set(layer, c.id);
    }
    for (const g of c.gates || []) { const gp = String(g).replace(/^node\s+/, '').split(/\s+/)[0]; if (!existsRel(gp)) errs.push(`${tag}: 门禁脚本不存在 ${g}（R-CN-30）`); }
    for (const t of c.tests || []) if (!existsRel(t)) errs.push(`${tag}: 测试路径不存在 ${t}（R-CN-30）`);
    for (const ex of c.example_paths || []) if (!existsRel(ex)) errs.push(`${tag}: 示例路径不存在 ${ex}（R-CN-30）`);
    if (c.card && !existsRel(c.card)) errs.push(`${tag}: 操作卡不存在 ${c.card}（R-CN-30）`);
    else if (c.card) {
      const cardTxt = read(c.card.startsWith('platform/') ? c.card.slice('platform/'.length) : c.card);
      for (const h of sections) if (!cardTxt.includes(h)) errs.push(`${tag}: 操作卡缺统一章节「${h}」（${c.card}，R-CN-30）`);
    }
  }
  /* 83 层分区不重不漏：以 复用类别.json 的 83 层码集合为准 */
  try {
    const reuse = JSON.parse(read('governance/J02_docs/复用类别.json'));
    const allLayers = Object.keys(reuse.cats || {});
    const missing = allLayers.filter((l) => !layerOwners.has(l));
    const extra = [...layerOwners.keys()].filter((l) => !allLayers.includes(l));
    if (missing.length) errs.push(`${CLASS_FILE}: 83 层有层码未归任何资产类目：${missing.join('、')}（R-CN-30）`);
    if (extra.length) errs.push(`${CLASS_FILE}: 归位层码不在 83 层表：${extra.join('、')}（R-CN-30）`);
  } catch (err) { errs.push(`复用类别.json 读取失败（${err.message}，R-CN-30）`); }

  /* 设计层领域互斥·全域唯一源 + 项目配置规则（治理口径与登记；实现由 A10 门禁守） */
  const ac02 = (classReg.classes || []).find((c) => c.id === 'AC02');
  if (!ac02) errs.push(`${CLASS_FILE}: 缺 AC02 外观设计类目（R-CN-30）`);
  else {
    const b = ac02.design_domain_boundary;
    if (!b || typeof b !== 'object') errs.push(`AC02: 缺 design_domain_boundary（设计层领域边界口径，R-CN-30）`);
    else {
      const domains = b.domains || {};
      const needDomains = ['base_tokens', 'theme', 'shell', 'contract', 'component', 'motion', 'page_project'];
      for (const d of needDomains) {
        if (!domains[d] || !Array.isArray(domains[d].owns) || !domains[d].owns.length || !Array.isArray(domains[d].forbids) || !domains[d].forbids.length) {
          errs.push(`AC02: design_domain_boundary.domains.${d} 须含非空 owns/forbids（R-CN-30）`);
        }
      }
      const hasAll = (arr, words) => words.every((w) => (arr || []).join('|').includes(w));
      if (!hasAll(domains.theme?.owns, ['色', '字体', '字号', '行高', '圆角', '阴影'])) errs.push('AC02: 主题只拥有色/字体/字号/行高/圆角/阴影（语义令牌值，R-CN-30）');
      if (!hasAll(domains.theme?.forbids, ['布局', '槽位', '组件结构'])) errs.push('AC02: 主题禁写布局/槽位/组件结构（R-CN-30）');
      if (!hasAll(domains.shell?.owns, ['区域结构', '槽位', '壳几何', '交互能力', '响应式', '壳级动效行为', '能力声明'])) errs.push('AC02: 壳只拥有区域结构/槽位/壳几何/交互能力/响应式/壳级动效行为/能力声明（R-CN-30）');
      if (!hasAll(domains.shell?.forbids, ['硬编码色值', '按主题名分支', '自带默认主题'])) errs.push('AC02: 壳禁写死色值/按主题名分支/自带默认主题（R-CN-30）');
      if (!hasAll(domains.contract?.owns, ['槽位词汇', '能力状态', '策略', '版本', '报错'])) errs.push('AC02: 契约只拥有槽位词汇/能力状态/策略/版本/报错（R-CN-30）');
      if (!hasAll(domains.component?.owns, ['结构', '状态', '尺寸', '变体', '行为', '组件级配方'])) errs.push('AC02: 组件只拥有结构/状态/尺寸/变体/行为/组件级配方（R-CN-30）');
      if (!hasAll(domains.motion?.owns, ['动效令牌', '减少动效规范'])) errs.push('AC02: 动效令牌与减少动效规范须独立成域（R-CN-30）');
      if (!hasAll(domains.page_project?.forbids, ['appearance 字段'])) errs.push('AC02: 页面/项目域须禁用 appearance 字段（R-CN-30）');
      const pc = b.project_config || {};
      if (JSON.stringify(pc.allowed_fields || []) !== JSON.stringify(['shell', 'theme'])) errs.push('AC02: 项目配置只留 shell 与 theme（allowed_fields 须为 ["shell","theme"]，R-CN-30）');
      if (!(pc.removed_fields || []).includes('appearance')) errs.push('AC02: 须登记取消项目 appearance 字段（removed_fields 含 appearance，R-CN-30）');
      const fromTxt = (pc.defaults_from || []).join('|');
      if (!fromTxt.includes('shell.config.mjs design.shell') || !fromTxt.includes('shell.config.mjs design.theme')) errs.push('AC02: 项目缺省须取 shell.config.mjs 的 design.shell/design.theme（R-CN-30）');
      const rulesTxt = (pc.rules || []).join('|');
      for (const kw of ['只声明 shell 与 theme', '取消项目 appearance 字段', '不设壳×主题兼容矩阵', '任意壳×任意主题', '验收台默认壳保留原样', '驾驶舱五区']) {
        if (!rulesTxt.includes(kw)) errs.push(`AC02: project_config.rules 缺口径「${kw}」（R-CN-30）`);
      }
    }
    const ac02Txt = ac02.card && existsRel(ac02.card) ? read(ac02.card.startsWith('platform/') ? ac02.card.slice('platform/'.length) : ac02.card) : '';
    for (const kw of ['领域互斥', '唯一源', '取消项目', 'appearance', '不设壳×主题兼容矩阵', '自带默认主题', '任意壳×任意主题', '驾驶舱五区', '验收台默认壳保留原样']) {
      if (!ac02Txt.includes(kw)) errs.push(`AC02 操作卡缺口径关键词「${kw}」（R-CN-30）`);
    }
    if (!String(classReg.shared?.design_domain_rule || '').includes('领域互斥')) errs.push(`${CLASS_FILE}: shared.design_domain_rule 缺设计层领域互斥总口径（R-CN-30）`);
    /* 缺省来源必须真实存在于 shell.config.mjs 的 design 轴 */
    try {
      const cfgTxt = readFileSync(join(REPO_ROOT, 'shell.config.mjs'), 'utf8');
      if (!/design\s*:\s*\{[\s\S]*?\bshell\s*:/.test(cfgTxt) || !/design\s*:\s*\{[\s\S]*?\btheme\s*:/.test(cfgTxt)) {
        errs.push('shell.config.mjs 缺 design.shell / design.theme 缺省声明（R-CN-30）');
      }
    } catch (err) { errs.push(`shell.config.mjs 读取失败（${err.message}，R-CN-30）`); }
  }

  /* 内化登记与类目联动：active 条目须声明合法 asset_classes；isolation.kernel_layers 须属所声明类目层码 */
  for (const e of reg.entries || []) {
    if (e.status !== 'active') continue;
    const tag = `内化/${e.name || '?'}`;
    const acs = Array.isArray(e.asset_classes) ? e.asset_classes : [];
    if (!acs.length) { errs.push(`${tag}: active 缺 asset_classes（R-CN-30）`); continue; }
    for (const a of acs) if (!classIds.has(a)) errs.push(`${tag}: asset_classes 含未登记类目 ${a}（R-CN-30）`);
    const allowedLayers = new Set();
    for (const c of classReg.classes || []) if (acs.includes(c.id)) for (const l of c.layers || []) allowedLayers.add(l);
    for (const l of e.isolation?.kernel_layers || []) {
      if (classReg.classes && classReg.classes.length && !allowedLayers.has(l)) {
        errs.push(`${tag}: isolation.kernel_layers ${l} 不在 asset_classes ${acs.join('/')} 的归位层码内（R-CN-30）`);
      }
    }
  }
}

/* R-CN-20 教学义务结构在位（"讲没讲懂"靠 teach-back 人工兜，结构机器兜） */
/* 条款锚点唯一真源＝governance/J03_rules/门禁元数据.json 的 anchors（按 teaching 分组派生） */
const must = JSON.parse(read('governance/J03_rules/门禁元数据.json'))
  .anchors.filter((a) => a.groups.includes('teaching')).map((a) => [a.file, a.needle]);
for (const [p, needle] of must) {
  if (!existsSync(join(ROOT, p))) { errs.push(`教学义务载体缺失：${p}（R-CN-20）`); continue; }
  if (!read(p).includes(needle)) errs.push(`${p} 缺「${needle}」（R-CN-20）`);
}

/* R-CN-20 开工入口结构：每张执行卡（S*.md）必须带加载协议与归口回执指针，新会话不漏加载 */
const cardDir = 'governance/J04_skills/流程/执行卡';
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
const ADR_DIR = 'governance/J02_docs/adr';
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

const DEBT_FILE = 'governance/J02_docs/技术债台账.json';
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