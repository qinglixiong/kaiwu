#!/usr/bin/env node
// R-GOV-05 流水线单一：发布只走一条主通道（GitHub Actions），且流水线与部署清单同源
//   1) 根 .github/workflows/deploy.yml 必须存在，且与 I08_pipeline 模板逐字节一致
//   2) 工作流必须引用 secrets.RTH_API_KEY、站点与 outdir 必须与部署清单一致
//   3) 工作流必须先跑质量门（检查全部.mjs），再构建，再上传
//   4) 本机 post-commit 只允许"按需"发布（LOCAL_PUBLISH=1），不得默认自动发布
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const repo = path.resolve(root, '..');
const errors = [];

const manifestFile = path.join(root, 'I_delivery/I05_deploy/部署清单.yaml');
if (!fs.existsSync(manifestFile)) {
  console.error('✗ 缺少 I_delivery/I05_deploy/部署清单.yaml：部署形态必须有一份可审阅的声明');
  process.exit(1);
}
const manifest = Object.fromEntries(
  fs.readFileSync(manifestFile, 'utf8').split('\n')
    .filter((l) => /^[a-z_]+:\s/.test(l))
    .map((l) => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()]; }),
);

/* 只校验 base 的公有键；url/access/rollback 等形态差异归 targets/<形态>/，由 检查部署清单.mjs 管 */
for (const k of ['site', 'outdir', 'build', 'quality_gate', 'channel', 'workflow', 'workflow_template']) {
  if (!manifest[k]) errors.push(`部署清单(base)缺少必填键：${k}`);
}

const wfRel = manifest.workflow || '.github/workflows/deploy.yml';
const tplRel = manifest.workflow_template || 'skeleton/I_delivery/I08_pipeline/deploy.workflow.yml';
const wfFile = path.join(repo, wfRel);
const tplFile = path.join(repo, tplRel);
if (!fs.existsSync(wfFile)) errors.push(`缺少工作流：${wfRel}（平台强制路径，不允许挪走）`);
if (!fs.existsSync(tplFile)) errors.push(`缺少流水线模板：${tplRel}`);

if (!errors.length) {
  const wf = fs.readFileSync(wfFile, 'utf8');
  const tpl = fs.readFileSync(tplFile, 'utf8');
  if (wf !== tpl) errors.push(`${wfRel} 与模板 ${tplRel} 不一致：改一处忘另一处，线上行为会与声明脱节`);

  if (!/secrets\.RTH_API_KEY/.test(wf)) errors.push('工作流没有引用 secrets.RTH_API_KEY（CI 里没有密钥就发不出去）');
  if (manifest.site && !wf.includes(`--site ${manifest.site}`)) errors.push(`工作流 --site 与部署清单不一致（清单：${manifest.site}）`);
  if (manifest.outdir && !wf.includes(`--outdir ${manifest.outdir}`)) errors.push(`工作流 --outdir 与部署清单不一致（清单：${manifest.outdir}）`);

  const iGate = wf.indexOf('检查全部.mjs');
  const iBuild = wf.indexOf('build.mjs');
  const iDeploy = wf.indexOf('retiehe.com/cli');
  if (iGate < 0) errors.push('工作流没有跑质量门（检查全部.mjs）');
  if (iBuild < 0) errors.push('工作流没有重建产物（build.mjs）');
  if (iDeploy < 0) errors.push('工作流没有调用热铁盒 CLI 上传');
  if (iGate >= 0 && iBuild >= 0 && iDeploy >= 0 && !(iGate < iBuild && iBuild < iDeploy)) {
    errors.push('工作流顺序必须是 质量门 → 构建 → 上传');
  }
  /* R-GOV-09 S36 发布预检：上传之前必须核对壳/分片/版本清单整目录一致（在构建之后、上传之前） */
  const iPre = wf.indexOf('发布预检.mjs');
  if (iPre < 0) errors.push('工作流没有发布预检（壳/分片/版本清单未在上传前核对）');
  else if (iBuild >= 0 && iPre < iBuild) errors.push('发布预检必须在重建验收台之后');
  else if (iDeploy >= 0 && iPre > iDeploy) errors.push('发布预检必须在离线上传之前');
  /* R-GOV-10 交付证据链：上传成功 ≠ 发布成功，上传之后必须验证站点，且验证通过才写发布戳再上传 */
  const iVerify = wf.indexOf('发布后验证.mjs');
  if (iVerify < 0) errors.push('工作流没有发布后验证（上传成功≠发布成功，站点说成功才算）');
  else if (iDeploy >= 0 && iVerify < iDeploy) errors.push('发布后验证必须在离线上传之后（先发才能验线上）');
  if (!/发布戳/.test(wf)) errors.push('工作流没有上传发布戳：验收台上的"最近发布"会永远指向未知');
}

/* 通道唯一：本机钩子默认不得自动发布，必须由 LOCAL_PUBLISH=1 显式开启 */
const post = path.join(repo, '.githooks/post-commit');
if (!fs.existsSync(post)) errors.push('缺少 .githooks/post-commit（无钩子也应显式说明"发布只走 CI"）');
else {
  const src = fs.readFileSync(post, 'utf8');
  if (!/LOCAL_PUBLISH/.test(src)) errors.push('.githooks/post-commit 缺少 LOCAL_PUBLISH 开关：本地与 CI 两个通道会互相覆盖');
}

if (errors.length) {
  console.error('✗ 流水线单一 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log(`流水线单一：主通道 CI（${wfRel}）与模板一致；站点 ${manifest.site} · 产物 ${manifest.outdir}；本地钩子按需发布`);
