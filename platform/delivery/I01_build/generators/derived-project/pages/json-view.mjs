/* 通用结构视图：把任意契约 JSON 渲染成「小节 → 表 / 定义列表」。
   用途：契约矩阵（A02 意图 / 键位 / 焦点 / 组件模式），不针对某份文件写死。 */
import { esc } from '../core/util.mjs';

const isLeaf = (v) => v === null || typeof v !== 'object';

function cell(v) {
  if (v === true) return '<span class="ok">是</span>';
  if (v === false) return '<span class="no">否</span>';
  if (Array.isArray(v)) return v.map((x) => (isLeaf(x) ? esc(String(x)) : '')).filter(Boolean).join('、');
  if (isLeaf(v)) return v === null ? '—' : esc(String(v));
  return '<span class="dim">（结构对象）</span>';
}

function unionKeys(rows) {
  const keys = [];
  for (const r of rows) for (const k of Object.keys(r)) if (!keys.includes(k)) keys.push(k);
  return keys;
}

function table(rows) {
  const keys = unionKeys(rows);
  return `<div class="table-wrap"><table><thead><tr>${keys.map((k) => `<th>${esc(k)}</th>`).join('')}</tr></thead><tbody>${rows
    .map((r) => `<tr>${keys.map((k) => `<td>${cell(r[k])}</td>`).join('')}</tr>`)
    .join('')}</tbody></table></div>`;
}

function defs(obj) {
  const rows = Object.entries(obj)
    .filter(([, v]) => isLeaf(v))
    .map(([k, v]) => `<dt><code>${esc(k)}</code></dt><dd>${cell(v)}</dd>`)
    .join('');
  return rows ? `<dl class="defs">${rows}</dl>` : '';
}

function section(key, val) {
  const title = `<h2>${esc(key)}</h2>`;
  if (Array.isArray(val)) return `${title}${val.length && !isLeaf(val[0]) ? table(val) : `<p>${cell(val)}</p>`}`;
  if (isLeaf(val)) return `${title}<p>${cell(val)}</p>`;
  const arrays = Object.entries(val).filter(([, v]) => Array.isArray(v));
  const nested = Object.entries(val).filter(([k, v]) => !Array.isArray(v) && !isLeaf(v) && !k.startsWith('$'));
  const body = defs(val) + arrays.map(([k, v]) => `<h3>${esc(k)}</h3>${v.length && !isLeaf(v[0]) ? table(v) : `<p>${cell(v)}</p>`}`).join('') + nested.map(([k, v]) => section(k, v)).join('');
  return title + body;
}

export function jsonSections(doc, { skip = [] } = {}) {
  return Object.entries(doc)
    .filter(([k]) => !k.startsWith('$') && !skip.includes(k))
    .map(([k, v]) => section(k, v))
    .join('');
}
