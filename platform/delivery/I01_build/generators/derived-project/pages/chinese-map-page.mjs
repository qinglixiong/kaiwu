/* 中文架构地图：把层表投影成"中文名 → 英文目录 → 环位 → 状态"一页。
   层表解析在 core/layer-map.mjs（与验收台目录树共用），本文件只做排版。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';
import { loadLayerMap } from '../core/layer-map.mjs';
import { SKIP_DIRS } from '../scan.mjs';

/* 只数受管文件：跳过运行态/派生物目录（out、dist、.local 等），
   否则本机 status.json、生成器产物会让「已实现 N 个文件」随机器变化，产物不可复现 */
function countFiles(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'README.md' || e.name.startsWith('.')) continue;
    if (e.isDirectory()) {
      /* 与目录树同一口径：运行态/派生物、迁入保真存档（absorbed）与隐藏目录不计入受管文件数 */
      if (e.name === 'absorbed' || SKIP_DIRS.has(e.name)) continue;
      n += countFiles(path.join(dir, e.name));
    } else n++;
  }
  return n;
}

export function chineseMapPage({ skeleton, stdFile }) {
  const { domains, layers } = loadLayerMap({ stdFile, skeleton });

  const filesOf = new Map();
  for (const d of domains) {
    for (const l of d.layers) {
      if (!l.relPath) continue;
      filesOf.set(l.code, countFiles(path.join(skeleton, l.relPath)));
    }
  }

  const built = layers.filter((l) => (filesOf.get(l.code) || 0) > 0);
  const total = layers.length;
  const nav = domains.map((d) => `<a href="#${d.letter}">${esc(d.cn)}</a>`).join('');

  const sections = domains
    .map((d) => {
      const done = d.layers.filter((l) => (filesOf.get(l.code) || 0) > 0).length;
      const rows = d.layers
        .map((l) => {
          const n = filesOf.get(l.code) || 0;
          const state = n > 0
            ? `<span class="map-state ok">已实现 · ${n} 个文件</span>`
            : `<span class="map-state map-state--todo">仅层卡</span>`;
          return `<div class="map-row" id="${l.code}">
  <span class="map-code">${l.code}</span>
  <span class="map-state-wrap">${state}</span>
  <span class="map-name">${esc(l.name)}</span>
  <code class="map-path">${esc(l.relPath || `${d.letter}${l.code.slice(1)}/（未建目录）`)}</code>
  <span class="map-ring">${esc(l.ring || '—')}</span>
  <span class="map-duty">${esc(l.duty)}</span>
</div>`;
        })
        .join('\n');
      return `<details class="map-domain" id="${d.letter}"${d.letter === 'A' ? ' open' : ''}>
  <summary><b>${d.letter} ${esc(d.cn)}环位组</b> <span class="dim">${esc((d.systems || []).join(' · '))} · ${d.layers.length} 层 · ${done} 层已有实现${d.tagline ? ' · ' + esc(d.tagline) : ''}</span></summary>
  <div class="map-grid">
${rows}
  </div>
</details>`;
    })
    .join('\n');

  return `<article class="page">
  <header class="page__head">
    <h1>中文架构地图 <small>中文名 ↔ 英文目录 · 由层表自动生成</small></h1>
    <p>${total} 层 · 已有实现 ${built.length} 层 · 仅层卡 ${total - built.length} 层。中文是阅读名，英文目录是唯一物理路径；本页每次构建从 <code>分层标准.md</code> 重新投影，不手写、不存副本。</p>
  </header>
  <nav class="map-nav">${nav}</nav>
  <p class="note">怎么用：按层码环位组点开 → 找中文层名 → 同行的英文路径就是代码所在目录。左侧目录树同样显示中文名，路径栏仍是英文实际路径。</p>
${sections}
</article>`;
}
