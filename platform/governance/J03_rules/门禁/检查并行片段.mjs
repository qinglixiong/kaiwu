#!/usr/bin/env node
// R-GOV-24 并行子代理 MapReduce 片段隔离与汇总 schema 校验
//   - 片段路径：仓库根 `.local/parallel/runs/<batch-id>/agents/<agent-id>/fragment.json`（不入库）
//   - schema：parallel-fragment/1（agent_id/claim_id/status/summary/files，可选 checks/evidence/report_path）
//   - 校验：schema 合法；目录名 <agent-id> 必须等于 fragment.agent_id；无片段时跳过。
// 用法：node governance/J03_rules/门禁/检查并行片段.mjs [--self-test]
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { validateFragment, readJsonSafe, FRAGMENT_SCHEMA } from './lib/parallel.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const platformRoot = path.resolve(here, '../../..');
const repoRoot = path.resolve(platformRoot, '..');
const runsDir = path.join(repoRoot, '.local/parallel/runs');

export function inspectFragments(dir) {
  const errs = [];
  let count = 0;
  if (!fs.existsSync(dir)) return { errs, count };
  for (const batch of fs.readdirSync(dir).sort()) {
    const agentsDir = path.join(dir, batch, 'agents');
    if (!fs.existsSync(agentsDir)) continue;
    for (const agent of fs.readdirSync(agentsDir).sort()) {
      const f = path.join(agentsDir, agent, 'fragment.json');
      if (!fs.existsSync(f)) { errs.push(`${batch}/agents/${agent}: 缺 fragment.json（worker 必须先落盘片段）`); continue; }
      count++;
      const r = readJsonSafe(f);
      if (!r.ok) { errs.push(`${batch}/agents/${agent}/fragment.json: JSON 解析失败（${r.error}）`); continue; }
      const e = validateFragment(r.value, `${batch}/${agent}/fragment.json`);
      if (e.length) errs.push(...e);
      if (r.value && r.value.agent_id && r.value.agent_id !== agent) {
        errs.push(`${batch}/agents/${agent}: 目录名与 fragment.agent_id（${r.value.agent_id}）不一致`);
      }
    }
  }
  return { errs, count };
}

function selfTest() {
  const errs = [];
  const ok = (cond, msg) => { if (!cond) errs.push(msg); };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kw-frag-'));
  try {
    const good = { schema: FRAGMENT_SCHEMA, agent_id: 'w1', claim_id: 'c1', status: 'done', summary: 'ok', files: ['a.mjs'], checks: ['node --test'] };
    fs.mkdirSync(path.join(tmp, 'b1/agents/w1'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'b1/agents/w1/fragment.json'), JSON.stringify(good));
    ok(inspectFragments(tmp).errs.length === 0, '合法片段应通过');
    fs.mkdirSync(path.join(tmp, 'b1/agents/w2'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'b1/agents/w2/fragment.json'), JSON.stringify({ ...good, schema: 'bad', status: 'weird', files: 'no' }));
    const r = inspectFragments(tmp);
    ok(r.errs.some((e) => e.includes('schema')), '非法 schema 应报错');
    ok(r.errs.some((e) => e.includes('status')), '非法 status 应报错');
    ok(r.errs.some((e) => e.includes('agent_id')), '目录名不一致应报错');
    fs.mkdirSync(path.join(tmp, 'b1/agents/w3'), { recursive: true });
    ok(inspectFragments(tmp).errs.some((e) => e.includes('缺 fragment.json')), '空 worker 目录应报缺片段');
    ok(validateFragment({}, 'x').length >= 6, '缺字段 fragment 应报错');
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  if (errs.length) { console.error('✗ 检查并行片段 --self-test 失败：'); for (const e of errs) console.error(' - ' + e); process.exit(1); }
  console.log('✓ 检查并行片段 --self-test 通过（合法/非法 schema/非法 status/目录名不一致/缺片段 5 类）');
}

if (process.argv.includes('--self-test')) { selfTest(); process.exit(0); }

const r = inspectFragments(runsDir);
if (r.errs.length) {
  console.error('✗ R-GOV-24 并行片段校验未通过：');
  for (const e of r.errs) console.error(' - ' + e);
  process.exit(1);
}
if (!r.count) {
  console.log('✓ R-GOV-24 并行片段：无运行片段（.local/parallel/runs 为空），跳过');
  process.exit(0);
}
console.log(`✓ R-GOV-24 并行片段：${r.count} 份片段均符合 parallel-fragment/1`);
