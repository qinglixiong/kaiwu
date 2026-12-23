#!/usr/bin/env node
// 门禁 R-GOV-21：跑道闭环（交付后必须能支撑下一轮开发，防「完了就完了」）
//   1) 流程条款锚点：交付与复盘流程第 6 步「下一轮导航四行」＋执行卡模板交接段在位；
//   2) 需求锚可信：需求规格 RB 表状态封闭、已完成的验收现象非空且引用的脚本/文件真实存在；
//   3) 技术债可信：repaid 须有 repaid_note，accepted 须有 due/repair_trigger/interest_metric；
//   4) 产品一页纸的验收现象与成功度量锚在位（下一轮方向的根）。
// 说明：导航四行写在交付回复中（不另建文档），机器守的是条款在位与所依赖唯一源的可信度。
// 用法：node governance/J03_rules/门禁/检查跑道闭环.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.dirname(platformRoot);
const errors = [];
const read = (p) => fs.readFileSync(path.join(platformRoot, p), 'utf8');
const exists = (p) => fs.existsSync(p) && fs.statSync(p).isFile();

/* 条款锚点唯一真源＝门禁元数据.json（按 runway 分组派生） */
const ANCHORS = JSON.parse(read('governance/J03_rules/门禁元数据.json'))
  .anchors.filter((a) => a.groups.includes('runway')).map((a) => [a.file, a.needle]);
for (const [file, needle] of ANCHORS) {
  if (!fs.existsSync(path.join(platformRoot, file))) errors.push(`跑道闭环载体缺失：${file}`);
  else if (!read(file).includes(needle)) errors.push(`${file} 缺「${needle}」（R-GOV-21）`);
}

/* 需求规格：RB 表状态封闭 + 已完成条目的验收现象可证 */
const STATES = new Set(['待开发', '进行中', '已完成']);
const spec = read('governance/J01_product/需求规格.md');
let rbCount = 0;
for (const line of spec.split('\n')) {
  const m = line.match(/^\|\s*(RB-\d+)\s*\|([^|]*)\|([^|]*)\|\s*([^|]*?)\s*\|/);
  if (!m) continue;
  rbCount++;
  const [, id, , evidence, status] = m;
  if (!STATES.has(status)) errors.push(`${id} 状态「${status}」不在封闭词表（待开发/进行中/已完成）`);
  if (status === '已完成') {
    if (!evidence.trim() || /待补|TODO|TBD/i.test(evidence)) {
      errors.push(`${id} 标「已完成」但验收现象为空/占位（纸面完成会误导下一轮）`);
      continue;
    }
    // 验收现象里显式引用的脚本/文件必须真实存在
    for (const ref of evidence.matchAll(/`([^`]+\.(?:mjs|json|md|yaml))`/g)) {
      const raw = ref[1].split(/\s/)[0].replace(/^node\s+/, '');
      if (!raw.includes('/')) continue;
      const candidates = [path.join(repoRoot, raw), path.join(platformRoot, raw)];
      if (!candidates.some(exists)) errors.push(`${id} 验收现象引用的文件不存在：${raw}`);
    }
  }
}
if (rbCount === 0) errors.push('需求规格.md 未解析到任何 RB 条目（下一轮无锚）');

/* 技术债台账：状态与必填字段可信 */
let debt;
try { debt = JSON.parse(read('governance/J02_docs/技术债台账.json')); }
catch (e) { errors.push(`技术债台账.json 解析失败：${e.message}`); }
if (debt) {
  const ids = new Set();
  for (const e of debt.entries || []) {
    if (ids.has(e.id)) errors.push(`技术债编号重复：${e.id}`);
    ids.add(e.id);
    // 偿还证据可在 repaid_note，或历史条目写在 repair_trigger 的「已偿还」说明中
    const repaidEvidence = String(e.repaid_note || '').trim() || (/已偿还/.test(String(e.repair_trigger || '')) ? e.repair_trigger : '');
    if (e.status === 'repaid' && !repaidEvidence) {
      errors.push(`${e.id} 状态 repaid 但缺 repaid_note / 已偿还说明（偿还无证据）`);
    }
    if (e.status === 'accepted') {
      for (const k of ['due', 'repair_trigger', 'interest_metric', 'owner']) {
        if (!e[k]) errors.push(`${e.id} 状态 accepted 但缺 ${k}（下一轮无法判断何时还）`);
      }
    }
    if (!['accepted', 'repaid'].includes(e.status)) errors.push(`${e.id} 状态「${e.status}」未知`);
  }
}

/* 需求 ↔ 执行卡双向追溯（ISO/IEC/IEEE 29148 双向可追溯 + DoR 就绪判据）
   正向：每个 RB 须落到执行卡或可复跑门禁/测试脚本；
   就绪：编号 >= S68 的新执行卡开场须声明需求锚，缺 RB 即红（存量 S01–S67 豁免）。 */
const cardsDir = path.join(platformRoot, 'governance/J04_skills/流程/执行卡');
if (fs.existsSync(cardsDir)) {
  const rbIds = new Set();
  for (const line of spec.split('\n')) {
    const m = line.match(/^\|\s*(RB-\d+)\s*\|/);
    if (m) rbIds.add(m[1]);
  }
  const referenced = new Set();
  for (const f of fs.readdirSync(cardsDir).sort()) {
    const n = f.match(/^S(\d+)/);
    if (!n) continue;
    const text = fs.readFileSync(path.join(cardsDir, f), 'utf8');
    const refs = [...text.matchAll(/\bRB-\d+\b/g)].map((m) => m[0]);
    for (const r of refs) {
      if (!rbIds.has(r)) errors.push(`执行卡 ${f} 引用了不存在的需求锚 ${r}`);
      else referenced.add(r);
    }
    if (Number(n[1]) >= 68 && refs.length === 0) {
      errors.push(`执行卡 ${f} 缺需求锚（DoR：先立 RB 条目再开卡施工）`);
    }
  }
  for (const id of rbIds) {
    const hasScript = new RegExp(`^\\|\\s*${id}\\s*\\|[^|]*\\|[^|]*\\.mjs`, 'm').test(spec);
    if (!referenced.has(id) && !hasScript) {
      errors.push(`${id} 既无执行卡引用也无门禁/测试验收脚本（需求与施工断链）`);
    }
  }
}

if (errors.length) {
  console.error(`跑道闭环检查失败（${errors.length} 项）：`);
  for (const e of errors) console.error(`  ✗ ${e}`);
  process.exit(1);
}
console.log(`跑道闭环检查通过：导航条款在位、${rbCount} 条 RB 锚可证、${debt?.entries?.length ?? 0} 条技术债状态可信`);
