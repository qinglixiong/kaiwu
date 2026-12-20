#!/usr/bin/env node
// layer-standard：由 data/<层码>.json 生成层内结构标准（docs-as-code）。
//   node build.mjs          重建 42 份 md（删掉目录里不再对应数据的旧生成物）
//   node build.mjs --check  只比对：缺失 / 过期 / 多余 即退出 1
// 口径：通用部分（14 维名、三条线定义、AI 接入通用要求）住 层内结构通用范式.md，本生成器只读不复制。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../../J_governance/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..'); // skeleton/
const docsDir = path.join(root, 'J_governance/J02_docs/层内结构');
const dataDir = path.join(docsDir, 'data');
const paradigmPath = path.join(root, 'J_governance/J02_docs/层内结构通用范式.md');
const check = process.argv.includes('--check');
const CN = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
const LINK = '[`层内结构通用范式.md`](../层内结构通用范式.md)';

function fail(msg) { console.error(`✗ layer-standard：${msg}`); process.exit(2); }

/* 1) 14 维清单：从通用范式 §一 表解析，唯一来源 */
function readDimensions() {
  const text = fs.readFileSync(paradigmPath, 'utf8');
  const start = text.indexOf('## 一、14 维清单');
  const end = text.indexOf('\n## ', start + 1);
  if (start < 0) fail('层内结构通用范式.md 缺「## 一、14 维清单」');
  const sec = text.slice(start, end > 0 ? end : undefined);
  const dims = [...sec.matchAll(/^\| (\d+) \| ([^|]+?) \|/gm)].map((m) => ({ n: Number(m[1]), name: m[2].trim() }));
  if (dims.length !== 14 || dims.some((d, i) => d.n !== i + 1)) fail(`通用范式 14 维清单解析异常（得到 ${dims.length} 行）`);
  return dims;
}

const cell = (s) => String(s).replace(/\|/g, '\\|');
const bullets = (arr) => arr.map((b) => `- ${b}`).join('\n');

function headOf(code, meta, notes) {
  const lines = [
    `# ${code} ${meta.name} · 层内结构标准`,
    '',
    `> 层码 \`${code}\` · ${meta.ring} · 唯一事实源：\`J_governance/J02_docs/层内结构/data/${code}.json\`（本文由生成器产出，勿手改）；通用口径见 ${LINK}。`,
  ];
  for (const n of notes || []) lines.push(`> ${n}`);
  return lines.join('\n');
}

function validate(code, d) {
  const err = (m) => fail(`data/${code}.json：${m}`);
  if (d.code !== code) err(`code 字段（${d.code}）必须等于文件名 ${code}`);
  if (!['matrix', 'brief', 'spec'].includes(d.variant)) err(`variant 必须是 matrix/brief/spec`);
  if (d.variant === 'matrix') {
    if (!Array.isArray(d.boundary) || !d.boundary.length) err('缺 boundary');
    if (!Array.isArray(d.sources) || !d.sources.length) err('缺 sources（一手来源）');
    if (!Array.isArray(d.dims) || d.dims.length !== 14) err('dims 必须正好 14 行');
    d.dims.forEach((r, i) => {
      if (r.n !== i + 1) err(`dims 第 ${i + 1} 行编号应为 ${i + 1}`);
      for (const k of ['best', 'now', 'tier', 'gap', 'cost', 'act']) if (typeof r[k] !== 'string' || !r[k]) err(`dims[${i}].${k} 非空字符串必填`);
    });
    if (!d.tiers) err('缺 tiers（本层三条线具体化）');
    if (!d.structure || !d.structure.tree || !Array.isArray(d.structure.rules) || !d.structure.rules.length) err('缺 structure.tree/rules');
    if (!Array.isArray(d.completeness) || !d.completeness.length) err('缺 completeness');
    if (!Array.isArray(d.acceptance)) err('缺 acceptance');
    const isG = code.startsWith('G');
    if (isG && (!Array.isArray(d.development) || !d.development.length)) err('G 域必须有 development（对业务项目开发期的要求）');
    if (!isG && d.development) err('development 仅 G 域使用；通用要求住通用范式，不复制到本层');
  } else if (d.variant === 'brief') {
    if (!Array.isArray(d.boundary) || !d.boundary.length) err('缺 boundary');
    if (!Array.isArray(d.sources) || !d.sources.length) err('缺 sources');
    if (!Array.isArray(d.dims) || d.dims.length !== 14) err('dims 必须正好 14 行');
    if (!d.interface) err('缺 interface');
    if (!d.testMatrix) err('缺 testMatrix');
  } else if (!Array.isArray(d.sections) || !d.sections.length) err('spec 缺 sections');
}

function renderMatrix(d, meta, dims) {
  const b = [`## 一、对象与边界`, '', bullets(d.boundary.map((x) => `${x.label}：${x.text}`))];
  b.push('', '## 二、权威来源（一手）', '', bullets(d.sources));
  b.push('', '## 三、14 维覆盖', '');
  if (d.dimsNote) for (const n of d.dimsNote) b.push(`> ${n}`, '');
  b.push('| # | 维度 | 行业最优形态 | 本项目现状 | 线位（目标） | 差距 | 代价 | 本轮做不做 |', '|---|---|---|---|---|---|---|---|');
  d.dims.forEach((r) => {
    const name = dims[r.n - 1].name;
    b.push(`| ${r.n} | ${name} | ${cell(r.best)} | ${cell(r.now)} | ${cell(r.tier)} | ${cell(r.gap)} | ${cell(r.cost)} | ${cell(r.act)} |`);
  });
  b.push('', d.tiers);
  b.push('', '## 四、层内结构（目录约定）', '', '```', d.structure.tree, '```', '', '规则：', bullets(d.structure.rules));
  let idx = 4; // 已用 一~四
  if (d.development) {
    b.push('', `## ${CN[idx++]}、对业务项目开发期的要求（将来好接 AI）`, '');
    b.push(`> 通用口径（十条）统一住 ${LINK} §四，本节只写本层特有要求。`, '', bullets(d.development));
  }
  b.push('', `## ${CN[idx++]}、检查与验收`, '', bullets(d.acceptance));
  b.push(`- 依赖方向与内核纯性：\`node J_governance/J03_rules/门禁/检查依赖方向.mjs\`（统一入口自动覆盖本层）`);
  b.push('', `## ${CN[idx++]}、完整性声明`, '', bullets(d.completeness));
  return `${headOf(d.code, meta, d.notes)}\n\n${b.join('\n')}\n`;
}

function renderBrief(d, meta) {
  const b = [`## 一、对象与边界`, '', bullets(d.boundary.map((x) => `${x.label}：${x.text}`))];
  b.push('', '## 二、权威来源（一手）', '', bullets(d.sources));
  b.push('', '## 三、14 维覆盖', '', '| 维 | 口径 |', '|---|---|');
  d.dims.forEach((r) => b.push(`| ${cell(r.name)} | ${cell(r.note)} |`));
  b.push('', '## 四、公开接口', '', d.interface);
  b.push('', '## 五、测试矩阵', '', d.testMatrix);
  return `${headOf(d.code, meta, d.notes)}\n\n${b.join('\n')}\n`;
}

function renderSpec(d, meta) {
  const parts = d.sections.map((s) => `## ${s.title}\n\n${s.body}`).join('\n\n');
  return `${headOf(d.code, meta, d.notes)}\n\n${parts}\n`;
}

/* 2) 读数据、校验、生成 */
const meta = loadLayerMeta(root, { fresh: true });
const dims = readDimensions();
const files = fs.readdirSync(dataDir).filter((f) => f.endsWith('.json')).sort();
if (!files.length) fail('data/ 下没有任何层数据');

const expected = new Map();
for (const f of files) {
  const code = f.replace(/\.json$/, '');
  const m = meta.byCode.get(code);
  if (!m) fail(`data/${f}：层表里没有 ${code}`);
  let d;
  try { d = JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')); } catch (e) { fail(`data/${f} 不是合法 JSON：${e.message}`); }
  validate(code, d);
  const md = d.variant === 'matrix' ? renderMatrix(d, m, dims) : d.variant === 'brief' ? renderBrief(d, m) : renderSpec(d, m);
  expected.set(`${code}_${m.name}层内结构标准.md`, md);
}

/* 3) 写盘 / 比对；旧生成物（如改名遗留）一并清理/报错 */
const existing = fs.existsSync(docsDir) ? fs.readdirSync(docsDir).filter((f) => /^[A-J]\d{2}_.*\.md$/.test(f)) : [];
let stale = 0, missing = 0, extra = 0;

if (check) {
  for (const [name, md] of expected) {
    const abs = path.join(docsDir, name);
    if (!fs.existsSync(abs)) { missing++; console.error(`缺失: ${name}`); }
    else if (fs.readFileSync(abs, 'utf8') !== md) { stale++; console.error(`过期（手改或未重生成）: ${name}`); }
  }
  for (const name of existing) if (!expected.has(name)) { extra++; console.error(`多余（不对应任何 data 源）: ${name}`); }
  if (missing || stale || extra) {
    console.error(`层内标准检查失败：${stale} 过期 / ${missing} 缺失 / ${extra} 多余。运行 node J_governance/J06_scripts/脚本/检查全部.mjs --fix 重建。`);
    process.exit(1);
  }
  const byVariant = { matrix: 0, brief: 0, spec: 0 };
  for (const f of files) byVariant[JSON.parse(fs.readFileSync(path.join(dataDir, f), 'utf8')).variant]++;
  console.log(`层内标准检查通过：${expected.size} 份与 data 源逐字节一致（矩阵 ${byVariant.matrix} / 速览 ${byVariant.brief} / 专述 ${byVariant.spec}）。`);
} else {
  for (const name of existing) {
    if (!expected.has(name)) { fs.unlinkSync(path.join(docsDir, name)); console.log(`已删除旧生成物: ${name}`); }
  }
  for (const [name, md] of expected) fs.writeFileSync(path.join(docsDir, name), md);
  console.log(`已生成 ${expected.size} 份层内结构标准（源：J_governance/J02_docs/层内结构/data/*.json）。`);
}