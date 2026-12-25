#!/usr/bin/env node
// 生成 / 检查 83 张层约定卡（README.md）
//   node quality/J06_scripts/脚本/生成层卡.mjs           重新生成（覆盖手改）
//   node quality/J06_scripts/脚本/生成层卡.mjs --check   只比对，过期或缺失即红灯
// 层表解析与环位口径唯一来源：lib/layer-meta.mjs（与层内标准生成器共用，本文件不再重抄）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadLayerMeta, ROLE_META } from './lib/layer-meta.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
let meta;
try {
  meta = loadLayerMeta(root, { fresh: true });
} catch (e) {
  console.error(e.message);
  process.exit(2);
}

function cardOf(r) {
  if (!r.layerDir) { console.error(`找不到目录 ${r.code}_*（catalog 缺 Component）`); process.exit(2); }
  const m = ROLE_META[r.role];
  return {
    rel: r.card.rel,
    text: `# ${r.code} ${r.name}\n\n- 目录：\`${r.relPath}/\`\n- 六边形环位：${r.ring}\n- 放什么：${r.duty}\n- 不放什么：${m.notput}\n- 允许依赖：${m.allow}\n- 完成检查：${m.check}\n- 行业参考：${r.industry}\n- 详则：${r.card.detail}\n`,
  };
}

const check = process.argv.includes('--check');
let stale = 0, missing = 0;
let curated = 0;

for (const r of meta.rows) {
  const { rel, text } = cardOf(r);
  const abs = path.join(root, rel);
  /* 治理目录 J02/J03/J04 的 README 是人工维护的当前导航入口；带 marker 时不按旧层卡覆盖或比对。 */
  if (fs.existsSync(abs) && fs.readFileSync(abs, 'utf8').startsWith('<!-- layer-card: curated -->')) {
    curated++;
    continue;
  }
  if (check) {
    if (!fs.existsSync(abs)) { missing++; console.error(`缺失: ${rel}`); }
    else if (fs.readFileSync(abs, 'utf8') !== text) { stale++; console.error(`过期（被手改或未重生成）: ${rel}`); }
  } else {
    fs.writeFileSync(abs, text);
  }
}

if (check) {
  if (stale || missing) {
    console.error(`层卡检查失败：${stale} 张过期 / ${missing} 张缺失。运行 node quality/J06_scripts/脚本/生成层卡.mjs 重新生成。`);
    process.exit(1);
  }
  console.log(`层卡检查通过：${meta.rows.length - curated} 张生成层卡一致，${curated} 张人工导航卡受保护。`);
} else {
  console.log(`已生成 ${meta.rows.length - curated} 张层约定卡，跳过 ${curated} 张人工导航卡。`);
}