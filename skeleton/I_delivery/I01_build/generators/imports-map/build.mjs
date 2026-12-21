#!/usr/bin/env node
// imports-map：由各层 src/index.mjs（层公开面）投影根 package.json 的 imports 别名映射。
//   node build.mjs          重建 skeleton/package.json
//   node build.mjs --check  只比对：缺失/过期即退出 1
// 口径（R-ARCH-05 入口封装·更好线）：每层别名 "#<层码小写>" 只映射到该层 src/index.mjs；
//   Node 的 imports 字段对未列出的子路径原生拒绝（ERR_PACKAGE_IMPORT_NOT_DEFINED），
//   跨层翻墙在解析时即失败——比门禁事后检测强一档。零 npm、零 node_modules、零构建，克隆即跑。
// 唯一事实源＝各层 src/index.mjs 的存在与位置（机器扫描）；本文件是投影，勿手改 package.json。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta } from '../../../../J_governance/J06_scripts/脚本/lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../../..'); // skeleton/
const outPath = path.join(root, 'package.json');
const check = process.argv.includes('--check');

const domDirs = { A:'A_client', B:'B_edge', C:'C_application', D:'D_domain', E:'E_data', F:'F_infrastructure', G:'G_ai', H:'H_cross_cutting', I:'I_delivery', J:'J_governance' };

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
const imports = {};
const seen = new Set();
for (const [letter, domDir] of Object.entries(domDirs)) {
  const absDom = path.join(root, domDir);
  if (!fs.existsSync(absDom)) continue;
  for (const l of fs.readdirSync(absDom, { withFileTypes: true }).filter(e => e.isDirectory()).map(e => e.name)) {
    const m = l.match(/^([A-J]\d{2})_/);
    if (!m) continue;
    const code = m[1];
    if (!meta.byCode.has(code)) continue;
    const layerAbs = path.join(absDom, l);
    const hits = findIndex(layerAbs);
    if (!hits.length) continue; // 无公开面（平台提供层/未建 src）不建别名
    if (hits.length > 1) fail(`${code} 有多个 src/index.mjs，公开面不唯一：${hits.map(h => path.relative(root, h)).join(', ')}`);
    const alias = '#' + code.toLowerCase();
    if (seen.has(alias)) fail(`别名重复：${alias}`);
    seen.add(alias);
    imports[alias] = './' + path.relative(root, hits[0]).split(path.sep).join('/');
  }
}

const sorted = {};
for (const k of Object.keys(imports).sort()) sorted[k] = imports[k];
const pkg = {
  $comment: 'imports-map 生成器产出，勿手改；唯一源＝各层 src/index.mjs。跨层引用用 #层码 别名，Node 原生拒绝内部子路径（R-ARCH-05 入口封装更好线）。重建：node I_delivery/I01_build/generators/imports-map/build.mjs',
  private: true,
  type: 'module',
  imports: sorted,
};
const json = JSON.stringify(pkg, null, 2) + '\n';

if (check) {
  if (!fs.existsSync(outPath)) { console.error('缺失: package.json（imports 映射）'); process.exit(1); }
  if (fs.readFileSync(outPath, 'utf8') !== json) { console.error('过期（手改或未重生成）: package.json（imports 映射）'); process.exit(1); }
  console.log(`imports 映射检查通过：与各层 src/index.mjs 逐字节一致（${Object.keys(sorted).length} 个层别名）。`);
} else {
  fs.writeFileSync(outPath, json);
  console.log(`已生成 package.json（imports 映射，${Object.keys(sorted).length} 个层别名；源：各层 src/index.mjs）。`);
}