/** 纯函数 HTML 渲染：静态布局侧栏、目录树（仅元数据）、文档树与 Markdown 正文。 */
import type { ViewModel } from './view-model.ts';
import { flattenNodes } from './view-model.ts';

export function esc(value: unknown): string {
  return String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function renderMarkdown(body: string): string {
  const lines = String(body ?? '').split('\n');
  const out: string[] = [];
  let inCode = false;
  let codeBuffer: string[] = [];
  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      if (inCode) {
        out.push(`<pre><code>${esc(codeBuffer.join('\n'))}</code></pre>`);
        codeBuffer = [];
      }
      inCode = !inCode;
      continue;
    }
    if (inCode) { codeBuffer.push(line); continue; }
    if (/^#{1,4}\s/.test(line)) {
      const level = line.match(/^#+/)![0].length;
      out.push(`<h${level}>${esc(line.replace(/^#+\s/, ''))}</h${level}>`);
    } else if (/^\s*[-*]\s/.test(line)) {
      out.push(`<p class="bullet">• ${esc(line.replace(/^\s*[-*]\s/, ''))}</p>`);
    } else if (line.trim() === '') {
      out.push('');
    } else {
      out.push(`<p>${esc(line)}</p>`);
    }
  }
  if (inCode && codeBuffer.length) out.push(`<pre><code>${esc(codeBuffer.join('\n'))}</code></pre>`);
  return out.join('\n');
}

function renderDirectory(model: ViewModel): string {
  const rows = flattenNodes(model.directory).map((node) => `<div class="tree-row" style="padding-left:${12 + node.depth * 18}px">
    <span class="tree-icon">${node.kind === 'dir' ? '▸' : '≡'}</span>
    <code>${esc(node.path)}</code>
    <span class="meta">${node.kind} · ${node.files} 文件 · ${node.lines} 行</span>
  </div>`).join('');
  return `<section class="panel"><h2>目录树 <small>metadataOnly · 仅物理结构映射，不含正文</small></h2>${rows}</section>`;
}

function renderDocs(model: ViewModel): string {
  const docs = model.docs;
  const active = model.activeDoc;
  const note = active ? (model.notes[active.id] ?? '') : '';
  return `<section class="docs-layout">
    <aside class="docs-list"><h3>文档树 <small>${docs.length} 篇拥有 Markdown 正文</small></h3>
      ${docs.map((doc) => `<button type="button" class="doc-item ${active?.id === doc.id ? 'active' : ''}" data-doc="${esc(doc.id)}"><span>${esc(doc.label)}</span><small>${esc(doc.path)}</small></button>`).join('')}
    </aside>
    <article class="panel doc-content">
      ${active ? `<h2>${esc(active.label)}</h2><p class="meta">${esc(active.path)}</p>
        <div class="prose">${renderMarkdown(active.body)}</div>
        <h3>阅读笔记（本地持久化）</h3><form id="note-form"><input type="hidden" name="id" value="${esc(active.id)}">
        <textarea name="text" rows="3" placeholder="记录本篇要点…">${esc(note)}</textarea>
        <button type="submit" class="primary">保存笔记</button></form>` : '<p class="empty">暂无文档</p>'}
    </article>
  </section>`;
}

function renderSlice(model: ViewModel): string {
  if (model.slice === 'directory') return renderDirectory(model);
  if (model.slice === 'docs') return renderDocs(model);
  const slice = model.slices.find((s) => s.id === model.slice);
  return `<section class="panel"><h2>${esc(slice?.title ?? model.slice)}</h2>
    <p class="sub">${esc(model.title)} · 本切片为静态布局展示，目录与文档树保留完整元数据与正文能力。</p>
    <div class="cards">${model.slices.map((s) => `<div class="card ${s.id === model.slice ? 'active' : ''}"><strong>${esc(s.title)}</strong><code>${esc(s.id)}</code></div>`).join('')}</div>
    <p class="sub">文档正文共 ${model.docs.length} 篇；目录树节点 ${flattenNodes(model.directory).length} 个（metadataOnly）。</p>
  </section>`;
}

export function renderPage(model: ViewModel): string {
  const nav = model.slices.map((s) => `<button type="button" class="nav-item ${s.id === model.slice ? 'active' : ''}" data-slice="${s.id}">${esc(s.title)}${s.metadataOnly ? ' <small>仅元数据</small>' : ''}</button>`).join('');
  return `<a class="skip-link" href="#main">跳到主内容</a>
    <header class="page__header"><h1 class="brand">开物 Kaiwu · 验收台</h1><span class="meta">独立静态布局版</span></header>
    <div class="app-body"><nav class="page__nav" aria-label="验收台分区">${nav}</nav>
    <main class="page__main" id="main">${model.banner ? `<p class="notice">${esc(model.banner)}</p>` : ''}
    ${model.error ? `<p class="error" role="alert">${esc(model.error)}</p>` : ''}
    ${renderSlice(model)}</main></div>`;
}
