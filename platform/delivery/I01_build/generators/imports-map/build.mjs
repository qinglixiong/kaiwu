#!/usr/bin/env node
// imports-map：由各层 src/index.mjs（层公开面）投影仓库根 package.json 的 imports 别名映射。
//   node delivery/I01_build/generators/imports-map/build.mjs          重建 package.json imports
//   node delivery/I01_build/generators/imports-map/build.mjs --check  只比对：缺失/过期即退出 1
// 口径（R-ARCH-05 入口封装·更好线）：每层别名 "#<层码小写>" 只映射到该层 src/index.mjs；
//   系统门面别名 "#platform/<system>" 只投影 catalog.json 登记了 kaiwu.dev/system-entry 的 System（ADR-0046 试点）；
//   Node 的 imports 字段对未列出的路径原生拒绝（ERR_PACKAGE_IMPORT_NOT_DEFINED），跨层翻墙与影子入口在解析时即失败。
// 唯一事实源＝各层 src/index.mjs 的位置 + catalog.json 的系统门面注解；本文件是投影，勿手改 package.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../../quality/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..'); // platform/
const repoRoot = path.resolve(root, '..'); // 仓库根
const outPath = path.join(repoRoot, 'package.json');
const check = process.argv.includes('--check');

function fail(msg) { console.error(`✗ imports-map：${msg}`); process.exit(2); }

// 在层目录内找层公开面＝最浅的 src/index.mjs（A10 顶层 src/index.mjs 聚合各壳）。
// 更深的嵌套 src/index.mjs（如 A10 shells/console|cooladmin/src/index.mjs）是层内子模块公开面，
// 供层内相对引用，非层公开面；只有同一最浅深度出现多个才是真歧义（调用方 fail）。
function findIndex(layerAbs) {
  const hits = [];
  (function walk(d) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (['node_modules', '.git', 'tests', 'out'].includes(e.name)) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === 'index.mjs' && path.basename(d) === 'src') hits.push(p);
    }
  })(layerAbs);
  if (!hits.length) return [];
  const depth = (p) => path.relative(layerAbs, p).split(path.sep).length;
  const min = Math.min(...hits.map(depth));
  return hits.filter((p) => depth(p) === min);
}

const meta = loadLayerMeta(root, { fresh: true });
const catalog = JSON.parse(fs.readFileSync(path.join(root, 'governance/J02_docs/software-catalog/catalog.json'), 'utf8'));
const imports = { '#shell-config': './shell.config.mjs' };
const seen = new Set();
for (const r of meta.rows) {
  const layerAbs = path.join(root, r.relPath);
  if (!fs.existsSync(layerAbs)) continue;
  const hits = findIndex(layerAbs);
  if (!hits.length) continue; // 无公开面（平台提供层/未建 src）不建别名
  if (hits.length > 1) fail(`${r.code} 有多个 src/index.mjs，公开面不唯一：${hits.map(h => path.relative(root, h)).join(', ')}`);
  const alias = '#' + r.code.toLowerCase();
  if (seen.has(alias)) fail(`别名重复：${alias}`);
  seen.add(alias);
  imports[alias] = './' + path.relative(repoRoot, hits[0]).split(path.sep).join('/');
}

for (const s of catalog.entities.filter((e) => e.kind === 'System')) {
  const entry = s.metadata?.annotations?.['kaiwu.dev/system-entry'];
  if (!entry) continue;
  const rel = entry.replace(/^platform\//, '');
  if (!entry.startsWith(`platform/${s.metadata.name}/`) || !fs.existsSync(path.join(root, rel))) {
    fail(`System ${s.metadata.name} 的 kaiwu.dev/system-entry 无效或文件不存在：${entry}`);
  }
  imports[`#platform/${s.metadata.name}`] = './' + entry;
}

const sorted = {};
for (const k of Object.keys(imports).sort()) sorted[k] = imports[k];
const pkg = {
  $comment: 'imports-map 生成器产出，勿手改；唯一源＝platform/<system>/<layer>/src/index.mjs 与 catalog.json 的 kaiwu.dev/system-entry。跨层引用用 #层码；项目可用 #platform/<system> 系统门面（Node 原生拒绝未登记路径）。重建：node platform/delivery/I01_build/generators/imports-map/build.mjs',
  name: 'kaiwu',
  private: true,
  type: 'module',
  imports: sorted,
};
const json = JSON.stringify(pkg, null, 2) + '\n';

if (check) {
  if (!fs.existsSync(outPath)) { console.error('缺失: package.json（imports 映射）'); process.exit(1); }
  if (fs.readFileSync(outPath, 'utf8') !== json) { console.error('过期（手改或未重生成）: package.json（imports 映射）'); process.exit(1); }
  console.log(`imports 映射检查通过：与各层 src/index.mjs 逐字节一致（${Object.keys(sorted).length} 个别名）。`);
} else {
  fs.writeFileSync(outPath, json);
  console.log(`已生成 package.json（imports 映射，${Object.keys(sorted).length} 个别名；源：platform 各层 src/index.mjs）。`);
}
