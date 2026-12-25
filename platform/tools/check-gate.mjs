#!/usr/bin/env node
/** 能力资产目录与项目副本一致性门禁（秒级）：目录不漂移、所有项目资产凭证与消费侧合规。 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkCatalog, REPO_ROOT } from './asset-catalog.mjs';
import { checkAssets, loadAssetManifest } from './copy-asset.mjs';

const manifest = loadAssetManifest(path.join(REPO_ROOT, 'platform/governance/standards/资产版本清单.json'));
const errors = [];
const catalog = checkCatalog({ repoRoot: REPO_ROOT });
if (!catalog.ok) errors.push('能力资产目录已漂移：运行 node platform/tools/asset-catalog.mjs 重新生成');
if (catalog.catalog.summary.issues.length) errors.push(`能力资产目录存在源问题：${JSON.stringify(catalog.catalog.summary.issues)}`);

const projectsDir = path.join(REPO_ROOT, 'projects');
const projects = fs.existsSync(projectsDir)
  ? fs.readdirSync(projectsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort()
  : [];
let copies = 0;
for (const project of projects) {
  const dir = path.join(projectsDir, project);
  if (!fs.existsSync(path.join(dir, 'assets'))) continue;
  const report = checkAssets(dir, { manifest });
  copies += report.entries.length;
  for (const violation of report.violations) errors.push(`${project} ${violation.path}：${violation.reason}`);
  for (const entry of report.entries) {
    if (entry.status !== '一致') errors.push(`${project} assets/${entry.asset}：${entry.status}（请走 --diff 审查后显式升级）`);
  }
}

if (errors.length) {
  console.error(`✗ 能力资产目录与项目副本不一致（${errors.length} 项）：`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}
console.log(`能力资产目录与项目副本一致：${catalog.catalog.summary.total} 条资产 / ${projects.length} 个项目 / ${copies} 个已安装副本`);