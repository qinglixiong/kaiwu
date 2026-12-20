#!/usr/bin/env node
// 统一检查入口：一条命令跑完全部门禁
// 用法：node J_governance/J06_scripts/脚本/检查全部.mjs
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');

const steps = [
  ['层卡生成物比对', ['J_governance/J06_scripts/脚本/生成层卡.mjs', '--check']],
  ['目录结构', ['J_governance/J03_rules/门禁/检查目录结构.mjs']],
  ['依赖方向与内核纯性', ['J_governance/J03_rules/门禁/检查依赖方向.mjs']],
  ['文档链接与白名单', ['J_governance/J03_rules/门禁/检查文档.mjs']],
  ['设计系统层内结构', ['J_governance/J03_rules/门禁/检查设计系统.mjs', '--strict']],
  ['令牌 DTCG 合规', ['J_governance/J03_rules/门禁/检查令牌格式.mjs', '--strict']],
  ['主题包契约与对比度', ['J_governance/J03_rules/门禁/检查主题.mjs', '--strict']],
  ['视图层结构与语义', ['J_governance/J03_rules/门禁/检查视图.mjs', '--strict']],
  ['预览门户生成物', ['I_delivery/I01_build/build-portal.mjs', '--check']],
  ['预览页引用完整', ['J_governance/J03_rules/门禁/检查预览引用.mjs', '--strict']],
  ['交互层内结构', ['J_governance/J03_rules/门禁/检查交互.mjs', '--strict']],
  ['交互契约生成物', ['I_delivery/I01_build/build-interaction.mjs', '--check']],
  ['交互行为测试', ['--test', 'A_client/A02_interaction/tests/behaviors.test.mjs', 'A_client/A02_interaction/tests/coverage.test.mjs', 'A_client/A02_interaction/tests/industry.test.mjs']],
  ['对比度（WCAG AA）', ['J_governance/J06_scripts/脚本/检查对比度.mjs']],
  ['图标生成物', ['I_delivery/I01_build/build-icon-set.mjs', '--check']],
  ['图标结构', ['J_governance/J03_rules/门禁/检查图标.mjs']],
  ['规范索引', ['I_delivery/I01_build/build-guidelines.mjs', '--check']],
  ['图标总览页', ['I_delivery/I01_build/build-icons.mjs', '--check']],
  ['组件文档与契约', ['I_delivery/I01_build/build-docs.mjs', '--check']],
  ['组件契约矩阵', ['I_delivery/I01_build/build-contract-matrix.mjs', '--check']],
  ['暗色预览页', ['I_delivery/I01_build/build-dark-preview.mjs', '--check']],
  ['节奏（间距/字号/行高）', ['J_governance/J06_scripts/脚本/检查节奏.mjs']],
  ['设计工具导出物', ['I_delivery/I01_build/build-figma.mjs', '--check']],
  ['视觉回归', ['J_governance/J06_scripts/脚本/检查视觉回归.mjs']],
];

let failed = 0;
for (const [name, args] of steps) {
  console.log(`\n== ${name} ==`);
  const r = spawnSync(process.execPath, args, { cwd: root, stdio: 'inherit' });
  if (r.status !== 0) {
    failed++;
    console.error(`✗ ${name} 未通过`);
  }
}
if (failed) {
  console.error(`\n统一检查失败：${failed}/${steps.length} 项未通过`);
  process.exit(1);
}
console.log(`\n统一检查通过：${steps.length}/${steps.length} 项`);
