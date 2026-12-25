#!/usr/bin/env node
// R-GOV-05 流水线单一（发布退役版，ADR-0066）：
//   1) 根 .github/workflows/deploy.yml 必须存在，且与 I08_pipeline 模板逐字节一致（防两处漂移）
//   2) 工作流只做「构建 → 质量门」，不得再向热铁盒上传、不得引用发布密钥
//   3) 部署清单必须显式登记 publish_status=retired / superseded_by=ADR-0066（退役状态可审计，不靠口口相传）
//   4) 本机 post-commit 不得自动发布（发布已无通道）
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..');
const repo = path.resolve(root, '..');
const errors = [];

const manifestFile = path.join(root, 'delivery/I05_deploy/部署清单.yaml');
if (!fs.existsSync(manifestFile)) {
  console.error('✗ 缺少 delivery/I05_deploy/部署清单.yaml：部署形态必须有一份可审阅的声明');
  process.exit(1);
}
const manifest = Object.fromEntries(
  fs.readFileSync(manifestFile, 'utf8').split('\n')
    .filter((l) => /^[a-z_]+:\s/.test(l))
    .map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);

for (const k of ['site', 'outdir', 'build', 'quality_gate', 'channel', 'workflow', 'workflow_template']) {
  if (!manifest[k]) errors.push(`部署清单(base)缺少必填键：${k}`);
}
if (manifest.publish_status !== 'retired') errors.push('部署清单(base) 须声明 publish_status: retired：发布链路已退役，不能靠读者猜');
if (manifest.superseded_by !== 'ADR-0066') errors.push('部署清单(base) 须声明 superseded_by: ADR-0066：退役依据必须可追溯');
if (/derived-project/.test(manifest.build || '')) errors.push('部署清单 build 仍在调用已退役的派生生成器（ADR-0066）');

const wfRel = manifest.workflow || '.github/workflows/deploy.yml';
const tplRel = manifest.workflow_template || 'platform/delivery/I08_pipeline/deploy.workflow.yml';
const wfFile = path.join(repo, wfRel);
const tplFile = path.join(repo, tplRel);
if (!fs.existsSync(wfFile)) errors.push(`缺少工作流：${wfRel}（平台强制路径，不允许挪走）`);
if (!fs.existsSync(tplFile)) errors.push(`缺少流水线模板：${tplRel}`);

if (!errors.length) {
  const wf = fs.readFileSync(wfFile, 'utf8');
  const tpl = fs.readFileSync(tplFile, 'utf8');
  if (wf !== tpl) errors.push(`${wfRel} 与模板 ${tplRel} 不一致：改一处忘另一处，线上行为会与声明脱节`);

  /* 退役红线：不得悄悄恢复上传通道 */
  if (/retiehe\.com\/cli/.test(wf)) errors.push('工作流仍在调用热铁盒 CLI：发布已退役，恢复发布须先改 ADR-0066 与部署清单');
  if (/secrets\.RTH_API_KEY/.test(wf)) errors.push('工作流仍引用 RTH_API_KEY：发布退役后 CI 不应持有上传凭据');
  if (/--site\s|--outdir\s/.test(wf)) errors.push('工作流仍带 --site/--outdir 上传参数：CI 只跑构建与质量门');
  if (/发布预检\.mjs|发布后验证\.mjs|发布验收台\.mjs/.test(wf)) errors.push('工作流仍调用已退役的发布脚本');

  const iGate = wf.indexOf('检查全部.mjs');
  const iBuild = wf.indexOf('build-all.mjs');
  if (iGate < 0) errors.push('工作流没有跑质量门（检查全部.mjs）');
  if (iBuild < 0) errors.push('工作流没有重建派生产物（build-all.mjs）');
  if (iGate >= 0 && iBuild >= 0 && !(iBuild < iGate)) errors.push('工作流顺序必须是 构建 → 质量门（质量门要验重建后的产物）');
}

/* 本机钩子：发布已无通道，钩子不得再触发发布 */
const post = path.join(repo, '.githooks/post-commit');
if (!fs.existsSync(post)) errors.push('缺少 .githooks/post-commit（无钩子也应显式说明"发布只走 CI"）');
else {
  const src = fs.readFileSync(post, 'utf8');
  if (/发布验收台\.mjs|发布预检\.mjs|LOCAL_PUBLISH/.test(src)) errors.push('.githooks/post-commit 仍在触发已退役的本地发布（ADR-0066）');
}

if (errors.length) {
  console.error('✗ 流水线单一 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`流水线单一：CI（${wfRel}）与模板一致，只做构建→质量门，无上传通道；部署清单登记 retired/ADR-0066`);
