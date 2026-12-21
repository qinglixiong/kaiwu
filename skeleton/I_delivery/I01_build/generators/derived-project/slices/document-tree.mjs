/* 模块提供者：文档树——拥有全部 Markdown 源文件的正文投影。
   目录树只给节点元数据；文档树对受管 Markdown 文档读源、渲染并按目录层级独立成树。
   生成视图/组件展台/设计系统/契约/交付的视图内容由各自模块提供者拥有，不在这里重复内嵌。 */
import fs from 'node:fs';
import path from 'node:path';
import { esc } from '../core/util.mjs';
import { mdToHtml } from '../core/markdown.mjs';

/* 层内结构标准是「层内结构 data → 生成物」的投影，正文已在「层内标准总览」视图呈现；
   文档树仍保留该 Markdown 节点（物理文件存在），只给指向投影视图的说明，避免同内容重复内嵌。 */
const LAYER_STANDARD_DOC = /^skeleton\/J_governance\/J02_docs\/层内结构\/[^/]+层内结构标准\.md$/;
function layerStandardStub(name) {
  return `<div class="meta"><p><b>${esc(name)}</b></p><p>层内结构标准生成物（由 <code>J02_docs/层内结构/data/</code> 投影，不手改）。<br>阅读请打开「层内标准总览」视图，避免在文档树里重复内嵌全部层标准。</p></div>`;
}

export function build(ctx) {
  const needed = new Set();
  for (const n of ctx.nodes) {
    if (n.d !== 0 || n.k !== 'doc') continue;
    needed.add(n.p);
    let cur = n.p;
    while (cur.includes('/')) {
      cur = cur.slice(0, cur.lastIndexOf('/'));
      if (needed.has(cur)) break;
      needed.add(cur);
    }
  }
  const nodes = ctx.nodes.filter((n) => needed.has(n.p));
  const contents = {};
  for (const n of nodes) {
    if (n.d !== 0 || n.k !== 'doc') continue;
    const abs = path.join(ctx.repoRoot, n.p);
    if (!fs.existsSync(abs)) throw new Error(`文档树节点对应的源文件不存在：${n.p}`);
    const raw = fs.readFileSync(abs, 'utf8');
    contents[n.p] = {
      needs: 'base',
      html: LAYER_STANDARD_DOC.test(n.p)
        ? layerStandardStub(n.t)
        : `<article class="doc">${mdToHtml(raw)}</article>`,
    };
  }
  const firstDoc = nodes.find((n) => n.d === 0 && n.k === 'doc');
  return {
    entry: firstDoc ? firstDoc.p : '',
    nodes,
    contents,
  };
}