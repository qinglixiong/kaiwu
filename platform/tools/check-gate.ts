#!/usr/bin/env node
/** 能力资产目录一致性手动诊断（秒级，按需运行）：目录不漂移、资产源问题清零。独立项目仓库的资产副本由各自 check.ts 校验，平台不反向读取项目。 */
import path from 'node:path';
import { checkCatalog, REPO_ROOT } from './asset-catalog.ts';

const errors = [];
const catalog = checkCatalog({ repoRoot: REPO_ROOT });
if (!catalog.ok) errors.push('能力资产目录已漂移：运行 node platform/tools/asset-catalog.ts 重新生成');
if (catalog.catalog.summary.issues.length) errors.push(`能力资产目录存在源问题：${JSON.stringify(catalog.catalog.summary.issues)}`);

if (errors.length) {
  console.error(`✗ 能力资产目录不一致（${errors.length} 项）：`);
  for (const error of errors) console.error(` - ${error}`);
  process.exit(1);
}
console.log(`能力资产目录一致：${catalog.catalog.summary.total} 条资产 / 问题 0 条（平台源 ${path.basename(REPO_ROOT)}）`);
