#!/usr/bin/env node
// 派生站点退役登记（ADR-0066 采纳 A 方向后由原「派生验收项目门禁」改写）
//   1) 生成器已退役：derived-project 生成器与 release 脚本不得回流（回流即红，须先改 ADR-0066）
//   2) 归档在位：退役前的产物快照必须留在归档目录，且带 sha256 清单（历史可核对，随时可恢复）
//   3) 无活跃引用：门禁、脚本、CI、本地入口不得再调用退役生成器
//   4) 部署清单口径：base 必须显式登记 publish_status=retired 与 superseded_by，不得静默指回旧站点
//   5) 恢复说明在位：仓库必须有可执行的恢复操作说明，防止「退役即失传」
// 用法：node 检查验收台.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../../..'); // platform/
const repo = path.resolve(root, '..');
const errors = [];

const REL_GENERATOR = 'platform/delivery/I01_build/generators/derived-project';
const REL_ARCHIVE = 'archive/2026-12-layered-console';
const REL_RESTORE_DOC = 'platform/governance/J04_skills/流程/派生站点退役与恢复说明.md';
const RETIRED_SCRIPTS = [
  'platform/quality/J06_scripts/脚本/发布预检.mjs',
  'platform/quality/J06_scripts/脚本/发布后验证.mjs',
  'platform/quality/J06_scripts/脚本/打包验收台.mjs',
  'platform/quality/J06_scripts/脚本/发布验收台.mjs',
  'platform/quality/J06_scripts/脚本/lib/derived-project.mjs',
];

/* 1) 生成器与发布脚本不得回流 */
for (const rel of [REL_GENERATOR, ...RETIRED_SCRIPTS]) {
  if (fs.existsSync(path.join(repo, rel))) errors.push(`${rel} 应已随 ADR-0066 退役删除；若确需恢复，先改 ADR-0066 并同步部署清单与 CI`);
}

/* 2) 归档在位且带清单 */
const archiveDir = path.join(repo, REL_ARCHIVE);
const manifestFile = path.join(archiveDir, 'MANIFEST.json');
if (!fs.existsSync(archiveDir)) errors.push(`缺归档目录：${REL_ARCHIVE}（退役前产物快照必须保留，不得只删不归档）`);
else if (!fs.existsSync(manifestFile)) errors.push(`缺归档清单：${REL_ARCHIVE}/MANIFEST.json`);
else {
  let manifest = null;
  try { manifest = JSON.parse(fs.readFileSync(manifestFile, 'utf8')); } catch (e) { errors.push(`归档清单不是合法 JSON：${e.message}`); }
  if (manifest) {
    if (manifest.schema !== 'kaiwu.archive-manifest/1') errors.push('归档清单 schema 须为 kaiwu.archive-manifest/1');
    if (!Array.isArray(manifest.files) || manifest.files.length === 0) errors.push('归档清单 files 不得为空');
    for (const f of manifest.files ?? []) {
      if (!f.path || !/^[0-9a-f]{64}$/.test(String(f.sha256))) { errors.push(`归档清单条目缺 path/sha256：${JSON.stringify(f)}`); continue; }
      if (!fs.existsSync(path.join(archiveDir, 'site', f.path))) errors.push(`归档清单登记的文件不存在：site/${f.path}`);
    }
    if (!manifest.source?.commit) errors.push('归档清单须登记来源 commit（历史可追溯）');
  }
}

/* 3) 无活跃引用：代码与配置里不得再调用退役生成器（文档/ADR 里描述历史路径属正常，由 Git 承载） */
const SKIP_DIRS = new Set(['node_modules', '.git', 'out', 'dist', '.local', REL_ARCHIVE, 'archive']);
const offenders = [];
const walk = (dir) => {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name.startsWith('.') && ent.name !== '.github') continue;
    const abs = path.join(dir, ent.name);
    const rel = path.relative(repo, abs).split(path.sep).join('/');
    if (SKIP_DIRS.has(ent.name) || SKIP_DIRS.has(rel)) continue;
    // 本门禁与内化基线都要写原路径：一个定义规则，一个留恢复核对所需的原位置与 sha256
    if (rel === 'platform/governance/J03_rules/门禁/检查验收台.mjs' || rel === 'platform/governance/J02_docs/内化映射/壳体内化基线.json') continue;
    if (ent.isDirectory()) { walk(abs); continue; }
    if (!/\.(mjs|js|ts|json|yml|yaml|command)$/.test(ent.name)) continue;
    const text = fs.readFileSync(abs, 'utf8');
    if (/generators\/derived-project|derived-project\/build\.mjs/.test(text)) offenders.push(rel);
  }
};
walk(repo);
for (const o of offenders.slice(0, 20)) errors.push(`${o} 仍引用已退役的派生生成器（generators/derived-project）`);

/* 4) 部署清单口径 */
const manifestYaml = path.join(root, 'delivery/I05_deploy/部署清单.yaml');
const baseText = fs.existsSync(manifestYaml) ? fs.readFileSync(manifestYaml, 'utf8') : '';
if (!/^publish_status:\s*retired$/m.test(baseText)) errors.push('部署清单 base 须声明 publish_status: retired（派生站点已退役）');
if (!/^superseded_by:\s*ADR-0066$/m.test(baseText)) errors.push('部署清单 base 须声明 superseded_by: ADR-0066（裁决可追溯）');

/* 5) 恢复说明在位 */
if (!fs.existsSync(path.join(repo, REL_RESTORE_DOC))) errors.push(`缺恢复说明：${REL_RESTORE_DOC}`);

if (errors.length) {
  console.error('✗ 派生站点退役登记 未通过：');
  for (const e of errors) console.error(' - ' + e);
  process.exit(1);
}
console.log('✓ 派生站点退役登记：生成器与发布脚本已删除 · 归档清单在位（内容哈希可核对）· 仓库内无活跃引用 · 部署清单登记 retired/ADR-0066 · 恢复说明在位');
