#!/usr/bin/env node
// placement-tree：由 归位判定.json 生成归位决策树（docs-as-code）。
//   node build.mjs          重建 归位决策树.md
//   node build.mjs --check  只比对：缺失/过期即退出 1
// 口径：归位权威＝层边界（层内结构/data/<码>.json boundary）；本生成器只投影 归位判定.json，不复制层边界正文。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../../J_governance/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..'); // skeleton/
const srcPath = path.join(root, 'J_governance/J02_docs/归位判定.json');
const outPath = path.join(root, 'J_governance/J02_docs/归位决策树.md');
const check = process.argv.includes('--check');

function fail(msg) { console.error(`✗ placement-tree：${msg}`); process.exit(2); }

const KIND_MEANING = {
  '原语': '规则机制本身（怎么校验/怎么迁移/怎么比版本），不含具体业务',
  '内容': '具体业务规则与跨对象动作（不能删自己/名称唯一/代码生成）',
  '策略': '可插拔的业务策略套（权限/定价/审批/数据范围）',
  '模型': '领域模型对象（聚合/实体/值对象/事件）',
  '编排': '用例与流程调度，不写业务规则',
  '装配': '入口/启动/依赖接线/生命周期',
  '边界': '业务边界与外部概念翻译',
  '端口': '接口声明（要什么/返回什么），不写实现',
  '适配器': '外部能力的具体实现（存储/认证/网关/模型）',
  '横切': '每层都用、不属于任何业务层的能力',
  '交付': '源码变线上服务的构建/测试/部署',
  '治理': '非运行时的文档/规则/技能/脚本',
};

let src;
try { src = JSON.parse(fs.readFileSync(srcPath, 'utf8')); } catch (e) { fail(`归位判定.json 读取/解析失败：${e.message}`); }
if (src.schema !== 'placement-rules/1') fail(`schema 必须是 placement-rules/1（实际 ${src.schema}）`);
const meta = loadLayerMeta(root, { fresh: true });
const kinds = src.kinds || [];
for (const r of src.rules || []) {
  if (!meta.byCode.has(r.layer)) fail(`规则落层 ${r.layer} 不在层表：${r.concept}`);
  if (!kinds.includes(r.kind)) fail(`kind 不在封闭词表：${r.kind}`);
}

const cell = (s) => String(s).replace(/\|/g, '\\|');
const layerLabel = (code) => { const m = meta.byCode.get(code); return m ? `${code} ${m.name}` : code; };

const b = [];
b.push('# 归位决策树（一个东西该落哪层）');
b.push('');
b.push('> 本文由生成器产出，勿手改；唯一事实源：`J_governance/J02_docs/归位判定.json`（placement-tree 生成器投影）。');
b.push(`> 归位权威＝${src.authority}。本表与层边界冲突时，以层边界为准。`);
b.push('');
b.push('## 一、怎么用（三步）');
b.push('');
b.push('1. 拿到一个东西，先判它是哪类（`kind`，见§二封闭词表）——是规则机制、业务内容、可插拔策略，还是模型/编排/适配器…');
b.push('2. 按类落层（见§四对照表）；同一概念若看似能落多层，用 `kind` 区分（如"守卫"：机制原语→D06，业务内容→D01/D09）。');
b.push('3. 落层后读该层 README 与层边界确认；与层边界冲突时以层边界为准，并回头修 `归位判定.json`。');
b.push('');
b.push('## 二、kind 词表（封闭，不得私增）');
b.push('');
b.push('| kind | 含义 |');
b.push('|---|---|');
for (const k of kinds) b.push(`| ${k} | ${cell(KIND_MEANING[k] || '')} |`);
b.push('');
b.push('## 三、D 域组合关系（"守卫到底落 D06 还是 D01"的正解）');
b.push('');
b.push('> 病根：把"守卫原语（机制）"与"守卫内容（业务规则）"混为一谈。正解＝机制与内容分家，内容用机制表达，装配根只接线。');
b.push('');
for (const c of src.composition || []) {
  b.push(`- **${layerLabel(c.from)}**（${c.role}）→ ${c.to.map(layerLabel).join('、')}：${c.relation}`);
}
b.push('');
b.push('## 四、归位对照表');
b.push('');
b.push('| 概念 | kind | 落层 | 依据 |');
b.push('|---|---|---|---|');
for (const r of src.rules || []) {
  b.push(`| ${cell(r.concept)} | ${r.kind} | ${cell(layerLabel(r.layer))} | ${cell(r.basis)} |`);
}
b.push('');
b.push('## 五、机器自检');
b.push('');
b.push('- 归位判定门禁：`node J_governance/J03_rules/门禁/检查归位判定.mjs`（层存在/kind 封闭/basis 非空/D06 只收原语/投影新鲜）。');
b.push('- 统一入口：`node J_governance/J06_scripts/脚本/检查全部.mjs`。');
b.push('');
const md = b.join('\n');

if (check) {
  if (!fs.existsSync(outPath)) { console.error('缺失: 归位决策树.md'); process.exit(1); }
  if (fs.readFileSync(outPath, 'utf8') !== md) { console.error('过期（手改或未重生成）: 归位决策树.md'); process.exit(1); }
  console.log(`归位决策树检查通过：与 归位判定.json 逐字节一致（${(src.rules || []).length} 条归位规则）。`);
} else {
  fs.writeFileSync(outPath, md);
  console.log(`已生成 归位决策树.md（源：J_governance/J02_docs/归位判定.json，${(src.rules || []).length} 条规则）。`);
}