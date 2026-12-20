/* 中文架构地图：把 分层标准.md 的层表投影成"中文名 → 英文目录 → 环位 → 状态"一页。
   唯一事实源是分层标准.md；本文件只做投影，不维护第二份清单。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';

/* 从"包含层（层码）"单元格展开层码：支持 A01–A10 与逐个列举 */
function expandCodes(text) {
  const set = new Set();
  for (const m of text.matchAll(/([A-J])(\d{2})\s*[–-]\s*([A-J])?(\d{2})/g)) {
    const letter = m[1];
    const endLetter = m[3] || letter;
    if (endLetter !== letter) continue;
    for (let i = Number(m[2]); i <= Number(m[4]); i++) set.add(letter + String(i).padStart(2, '0'));
  }
  for (const m of text.matchAll(/([A-J])(\d{2})/g)) set.add(m[1] + m[2]);
  return set;
}

function countFiles(dir) {
  let n = 0;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === 'README.md') continue;
    if (e.name.startsWith('.')) continue;
    if (e.isDirectory()) n += countFiles(path.join(dir, e.name));
    else n++;
  }
  return n;
}

export function chineseMapPage({ skeleton, stdFile }) {
  const std = fs.readFileSync(stdFile, 'utf8');

  /* ---- §三 层表 ---- */
  const s3 = std.indexOf('## 三、完整层表');
  const s32 = std.indexOf('## 三·二');
  if (s3 < 0 || s32 < 0) throw new Error('分层标准.md 缺 §三 或 §三·二，无法生成中文架构地图');
  const table = std.slice(s3, s32);

  const domains = [];
  let cur = null;
  for (const line of table.split('\n')) {
    const h = line.match(/^###\s+([A-J])\s+(.+?)域\s+—\s+(\w+)（(\d+)\s*层）(?:——(.+))?/);
    if (h) {
      cur = { letter: h[1], cn: h[2], dir: h[3], declared: Number(h[4]), tagline: (h[5] || '').trim(), layers: [] };
      domains.push(cur);
      continue;
    }
    const r = line.match(/^\|\s*([A-J]\d{2})\s*\|\s*([^|]+?)\s*\|\s*([^|]*?)\s*\|/);
    if (r && cur) cur.layers.push({ code: r[1], name: r[2], duty: r[3] });
  }

  /* ---- §三·二 环位 ---- */
  const s4 = std.indexOf('## 四、依赖规则');
  const ringText = s4 > s32 ? std.slice(s32, s4) : '';
  const ringOf = new Map();
  for (const line of ringText.split('\n')) {
    if (!/^\|/.test(line) || /六边形环位|^\|\s*-+/.test(line)) continue;
    const cells = line.split('|').map((s) => s.trim());
    const ring = cells[1];
    if (!ring) continue;
    for (const code of expandCodes(cells[2] || '')) ringOf.set(code, ring);
  }

  /* ---- 目录与实现状态（目录树即事实源） ---- */
  const dirOf = new Map();
  const filesOf = new Map();
  for (const d of domains) {
    const abs = path.join(skeleton, d.dir);
    if (!fs.existsSync(abs)) continue;
    for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!e.isDirectory()) continue;
      const m = e.name.match(/^([A-J]\d{2})_/);
      if (!m) continue;
      dirOf.set(m[1], `${d.dir}/${e.name}`);
      filesOf.set(m[1], countFiles(path.join(abs, e.name)));
    }
  }

  const all = domains.flatMap((d) => d.layers);
  const built = all.filter((l) => (filesOf.get(l.code) || 0) > 0);
  const total = all.length;

  const nav = domains
    .map((d) => `<a href="#${d.letter}">${esc(d.cn)}</a>`)
    .join('');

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
  <code class="map-path">${esc(dirOf.get(l.code) || `${d.dir}/（未建目录）`)}</code>
  <span class="map-ring">${esc(ringOf.get(l.code) || '—')}</span>
  <span class="map-duty">${esc(l.duty)}</span>
</div>`;
        })
        .join('\n');
      return `<details class="map-domain" id="${d.letter}"${d.letter === 'A' ? ' open' : ''}>
  <summary><b>${d.letter} ${esc(d.cn)}域</b> <span class="dim">${esc(d.dir)} · ${d.layers.length} 层 · ${done} 层已有实现${d.tagline ? ' · ' + esc(d.tagline) : ''}</span></summary>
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
  <p class="note">怎么用：按域点开 → 找中文层名 → 同行的英文路径就是代码所在目录。层状态取自目录树里该层的实际文件数，"仅层卡"表示这层还只有约定卡、没有实现。</p>
${sections}
</article>`;
}
