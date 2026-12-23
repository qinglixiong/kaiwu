#!/usr/bin/env node
// 门禁 R-GOV-27：度量标准元口径（承载 governance.metric-standards / governance.metric-data）
//   单一真源＝governance/J03_rules/门禁元数据.json；本脚本从它派生所有锚点、预算与出处校验，
//   不再把条款字符串硬编码在守门脚本里（改口径只改元数据一处）。
//   1) 元数据 schema/条目完整、每条 L2 规则有出处引用；
//   2) anchors 指向的条款在位；规则清单正文无「当前 N」静态读数；
//   3) 调度器保留超时/取消/精准单跑/遥测/预算/异步非阻塞不变量，且预算常量与元数据一致；
//   4) 观察型读数：治理域门禁脚本「头部标出处率」「含负例自测率」（L3 不阻断，目标与可验证信号见元数据 observations）。
// 用法：node governance/J03_rules/门禁/检查度量口径.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const errors = [];
const read = (p) => fs.readFileSync(path.join(platformRoot, p), 'utf8');
const has = (file, needle) => fs.existsSync(path.join(platformRoot, file)) && read(file).includes(needle);

const META = 'governance/J03_rules/门禁元数据.json';
const RULES = 'governance/J03_rules/规则清单.md';
const REG = 'governance/J02_docs/承载点登记.json';
const SCHEDULER = 'quality/J06_scripts/脚本/检查全部.mjs';
const WRITING = 'governance/J03_rules/门禁/检查书写规范.mjs';

let meta;
try { meta = JSON.parse(read(META)); }
catch (e) { console.error(`✗ 元数据解析失败：${META}：${e.message}`); process.exit(1); }
if (meta.schema !== 'gate-metadata/1') errors.push(`元数据 schema 须为 gate-metadata/1（实际 ${meta.schema}）`);

/* 从元数据派生锚点校验（只守 governance 分组；其它分组由各自守门脚本派生守） */
for (const a of meta.anchors || []) {
  if (!a.groups?.includes('governance')) continue;
  if (!has(a.file, a.needle)) errors.push(`${a.file} 缺「${a.needle}」（R-GOV-27）`);
}
/* 阈值出处与预算字段完整性 */
for (const [id, t] of Object.entries(meta.thresholds || {})) {
  if (!t.source || !t.date || !t.reviewWhen) errors.push(`阈值 ${id} 缺 source/date/reviewWhen（不得裸阈值）`);
}
for (const k of ['softStepMs', 'hardTimeoutMs', 'softTotalFastMs', 'softTotalFullMs', 'brokerErrorAlert']) {
  if (!Number.isFinite(meta.budgets?.[k])) errors.push(`预算缺 ${k}`);
}
for (const [id, r] of Object.entries(meta.rules || {})) {
  if (!['L1', 'L2', 'L3'].includes(r.level)) errors.push(`规则 ${id} 等级非法`);
  if (r.level === 'L2' && !(r.thresholdRefs || []).every((ref) => meta.thresholds?.[ref])) {
    errors.push(`L2 规则 ${id} 引用了不存在的阈值出处`);
  }
}

try {
  const reg = JSON.parse(read(REG));
  for (const [id, owner] of [['governance.metric-standards', 'governance/J02_docs/度量标准与门禁设计.md'], ['governance.metric-data', META]]) {
    const c = (reg.carriers || []).find((x) => x.id === id);
    if (!c || c.owner !== owner) errors.push(`承载点登记缺 ${id} 或 owner 不符`);
  }
} catch (e) { errors.push(`承载点登记解析失败：${e.message}`); }

const rulesText = read(RULES);
const METRIC_DOC = 'governance/J02_docs/度量标准与门禁设计.md';
for (const [label, text] of [['规则清单正文', rulesText], ['度量标准与门禁设计正文', read(METRIC_DOC)]]) {
  const stale = [...text.matchAll(/当前\s*\d+\s*项?/g)].map((m) => m[0]);
  if (stale.length) errors.push(`${label}仍有 ${stale.length} 处静态读数（${stale.slice(0, 5).join('、')}）`);
}

/* 执行架构不变量（§七/§八）：调度器不得退化成无超时挂死、强制跑两遍全量或阻塞主流程 */
const scheduler = read(SCHEDULER);
for (const [needle, why] of [
  ['KAIWU_STEP_TIMEOUT_MS', '单步硬超时常量'],
  ["c.kill('SIGTERM')", '超时终止信号'],
  ['--only=', '精准单跑能力'],
  ['--timing', '慢项计时可观测'],
  ['timeout: STEP_TIMEOUT', 'spawnSync 超时保护'],
  ['已同步重建派生产物', '--status 后同步重建、消除跑两遍全量'],
  ['gate-runs.jsonl', '结构化运行遥测落盘'],
  ['[预算]', '超预算提示摘要'],
  ['BROKER_RE', 'broker 环境噪声计数'],
  ["process.argv.includes('--async')", '非阻塞投递通道'],
  ["process.argv.includes('--drain')", '异步消费通道'],
  ["process.argv.includes('--status-report')", '秒级结论回报'],
  ['防抖合并', '同工作树指纹在途合并'],
]) {
  if (!scheduler.includes(needle)) errors.push(`调度器缺「${why}」（${needle}，见度量标准与门禁设计.md §七/§八）`);
}
/* 调度器默认预算与元数据一致 */
for (const [constName, key] of [['STEP_TIMEOUT', 'hardTimeoutMs'], ['SOFT_STEP_MS', 'softStepMs']]) {
  const m = scheduler.match(new RegExp(`const ${constName} = Math\\.max\\(\\d+, Number\\(process\\.env\\.[A-Z_]+ \\|\\| (\\d+)\\)\\)`));
  if (!m) errors.push(`调度器常量 ${constName} 未找到默认值`);
  else if (Number(m[1]) !== meta.budgets[key]) errors.push(`调度器 ${constName}=${m[1]} 与元数据 budgets.${key}=${meta.budgets[key]} 不一致`);
}
const totalMatch = scheduler.match(/const SOFT_TOTAL_MS = Math\.max\(\d+, Number\(process\.env\.[A-Z_]+ \|\| \(fastMode \? (\d+) : (\d+)\)\)\)/);
if (!totalMatch) errors.push('调度器常量 SOFT_TOTAL_MS 未找到默认值');
else {
  if (Number(totalMatch[1]) !== meta.budgets.softTotalFastMs) errors.push(`调度器 fast 预算与元数据 softTotalFastMs 不一致`);
  if (Number(totalMatch[2]) !== meta.budgets.softTotalFullMs) errors.push(`调度器 full 预算与元数据 softTotalFullMs 不一致`);
}

/* 单一源防回退：四个守门脚本都必须从元数据派生条款锚点，不得再硬编码 */
for (const [file, why] of [
  ['quality/J06_scripts/脚本/检查内化与教学.mjs', '教学锚点'],
  ['governance/J03_rules/门禁/检查并行开工.mjs', '并行开工锚点'],
  ['governance/J03_rules/门禁/检查跑道闭环.mjs', '跑道闭环锚点'],
]) {
  const t = read(file);
  if (!t.includes('门禁元数据.json') || !t.includes("groups.includes('")) {
    errors.push(`${file} 的${why}未从门禁元数据.json 派生（单一源回退）`);
  }
}

/* 观察型读数（L3，不阻断）：治理域门禁脚本「头部标出处率」「含负例自测率」
   目标方向与可验证信号由元数据 observations 登记，此处派生校验并只打印读数。 */
const observations = meta.observations || [];
for (const id of ['OBS-GOV-SOURCE', 'OBS-GOV-SELFTEST']) {
  const o = observations.find((x) => x.id === id);
  if (!o) { errors.push(`元数据 observations 缺 ${id}`); continue; }
  if (o.level !== 'L3' || o.blocking !== false) errors.push(`观察项 ${id} 须 level=L3、blocking=false`);
  for (const k of ['metric', 'scope', 'targetDirection', 'verifiableSignal', 'source', 'date']) {
    if (!o[k]) errors.push(`观察项 ${id} 缺 ${k}（目标方向与可验证信号须可核对）`);
  }
}
if (!read(WRITING).includes('门禁元数据.json')) errors.push(`${WRITING} 未从门禁元数据.json 派生治理域体量预算`);
const gateDir = path.join(platformRoot, 'governance/J03_rules/门禁');
let total = 0, sourced = 0, selfTested = 0;
for (const f of fs.readdirSync(gateDir).filter((n) => n.endsWith('.mjs'))) {
  total++;
  const text = fs.readFileSync(path.join(gateDir, f), 'utf8');
  if (/出处|来源|对标|依据|度量卡|McCabe|WCAG|门禁元数据/.test(text.split('\n').slice(0, 32).join('\n'))) sourced++;
  if (/--self-test|负例/.test(text)) selfTested++;
}
const pct = (n) => total ? `${((n / total) * 100).toFixed(1)}%` : '0.0%';

if (errors.length) {
  console.error(`度量口径检查失败（${errors.length} 项）：`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
const govAnchors = (meta.anchors || []).filter((a) => a.groups?.includes('governance')).length;
console.log(`度量口径检查通过：${(meta.anchors || []).length} 唯一条款锚点（本脚本守 governance ${govAnchors} 条）、${Object.keys(meta.thresholds || {}).length} 出处、${Object.keys(meta.rules || {}).length} 规则等级均由元数据派生`);
console.log(`  · 观察：治理域门禁脚本 ${total} 个，头部标出处率 ${sourced}/${total}（${pct(sourced)}）、含负例自测率 ${selfTested}/${total}（${pct(selfTested)}）（L3 报告，不阻断）`);
for (const o of observations) console.log(`  · ${o.id} 目标方向：${o.targetDirection}`);
