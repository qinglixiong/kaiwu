#!/usr/bin/env node
/** 项目自有质量门汇总：逐项目执行 node check.mjs，确认项目级门禁可由项目自己拥有并脱离平台运行。 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const projectsDir = path.join(repoRoot, 'projects');
const projects = fs.existsSync(projectsDir)
  ? fs.readdirSync(projectsDir, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(projectsDir, e.name, 'check.mjs')))
    .map((e) => e.name)
    .sort()
  : [];
const failures = [];
for (const project of projects) {
  const dir = path.join(projectsDir, project);
  const result = spawnSync(process.execPath, ['check.mjs'], { cwd: dir, encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) {
    const tail = `${result.stdout ?? ''}${result.stderr ?? ''}`.trim().split('\n').slice(-8).join('\n');
    failures.push(`[${project}] 退出码 ${result.status}\n${tail}`);
  } else {
    const pass = /通过 (\d+)\/(\d+)/.exec(result.stdout ?? '')?.[0] ?? '通过';
    console.log(`  ✓ ${project}：${pass}`);
  }
}
if (failures.length) {
  console.error(`✗ 项目自有质量门失败（${failures.length}/${projects.length}）：\n${failures.join('\n')}`);
  process.exit(1);
}
console.log(`项目自有质量门全部通过：${projects.length}/${projects.length} 个项目`);