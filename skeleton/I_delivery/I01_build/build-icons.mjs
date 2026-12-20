#!/usr/bin/env node
/** 由 icons/index.json + svg 生成图标总览页。用法：node build-icons.mjs [--check] */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..'); // 仓库根：预览产物统一放 preview/
const dir = path.join(root, 'skeleton/A_client/A10_design_system/icons');
const outFile = path.join(root, 'preview/views/图标总览.html');
const checkOnly = process.argv.includes('--check');
const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));

const section = (key, label, items) => `
  <section>
    <h2>${label}<span class="count">${items.length}</span></h2>
    <div class="grid">
      ${items.map((it) => {
        const svg = fs.readFileSync(path.join(dir, it.file), 'utf8')
          .replace(/width="24" height="24"/, 'width="24" height="24"')
          .replace(/<svg /, '<svg class="i24" ');
        return `<figure>
          <div class="sizes">${svg.replace('class="i24"', 'class="i48"')}${svg}<span class="i16">${svg.replace('class="i24"', '')}</span></div>
          <figcaption><b>${it.name}</b><em>${it.usage}</em><small>${it.keywords.join('、')}</small></figcaption>
        </figure>`;
      }).join('\n')}
    </div>
  </section>`;

const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>图标总览</title>
<style>
  :root{--line:#e3e7ee;--muted:#5b6675;--fg:#14181f;--bg:#fff}
  *{box-sizing:border-box}
  body{margin:0;padding:32px 40px;font:14px/1.6 -apple-system,"PingFang SC",sans-serif;color:var(--fg);background:var(--bg)}
  h1{font-size:24px;margin:0 0 4px}
  .lead{color:var(--muted);margin:0 0 28px}
  h2{font-size:16px;margin:28px 0 12px;display:flex;align-items:center;gap:8px}
  .count{font-size:12px;font-weight:400;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:0 8px}
  .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}
  figure{margin:0;border:1px solid var(--line);border-radius:10px;padding:12px;background:#fff}
  .sizes{display:flex;align-items:center;gap:10px;min-height:52px;color:#175fd3}
  .i48{width:48px;height:48px}.i24{width:24px;height:24px}.i16 svg{width:16px;height:16px}
  #q{width:100%;max-width:420px;margin:0 0 8px;padding:10px 12px;border:1px solid var(--line);border-radius:8px;font-size:14px}
  #q:focus{outline:2px solid #175fd3;outline-offset:1px;border-color:transparent}
  figcaption{display:grid;gap:2px;margin-top:6px;font-size:12px}
  figcaption b{font-size:13px}
  figcaption em{font-style:normal;color:var(--muted)}
  figcaption small{color:#8a94a3}
  .dark{background:#14181f;padding:16px 12px;border-radius:10px;display:flex;gap:12px;align-items:center;color:#e8edf5;margin-top:8px;font-size:12px}
@media (max-width:640px){body{padding:18px 14px}h1{font-size:20px}}
</style></head><body>
<h1>图标总览</h1>
<input id="q" type="search" placeholder="搜中文用途或英文名，例如：删除 / trash" autocomplete="off">
<p class="lead">24 网格 · 2px 描边 · currentColor 随文字变色 · 16/24/48 三档 · 共 ${index.icons.length} 个 · 基于 ${index.source?.set || ''} ${index.source?.version || ''}（${index.source?.license || ''}）。</p>
${Object.entries(index.categories).map(([key, label]) => section(key, label, index.icons.filter((i) => i.category === key))).join('\n')}
<div class="dark">深色底下的同一批图标（自动继承文字色）：${index.icons.slice(0, 8).map((it) => `<span class="i16">${fs.readFileSync(path.join(dir, it.file), 'utf8')}</span>`).join('')}</div>
<script>
const q = document.getElementById('q');
q.addEventListener('input', () => {
  const k = q.value.trim().toLowerCase();
  document.querySelectorAll('figure').forEach((f) => {
    f.style.display = !k || f.textContent.toLowerCase().includes(k) ? '' : 'none';
  });
});
</script>
</body></html>
`;
const text = html;
if (checkOnly) {
  const now = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
  if (now !== text) { console.error('✗ 图标总览页与索引不一致，请重跑 build-icons.mjs'); process.exit(1); }
  console.log('✓ 图标总览页与索引一致');
} else {
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, text);
  console.log(`✓ 已生成 preview/图标总览.html（${index.icons.length} 个图标，4 类）`);
}
