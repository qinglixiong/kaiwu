/* 导航片：文档树——从目录树中单抽出全部 Markdown 文档，按目录层级独立成树；内容复用目录树内容表。 */
export const manifest = { id: 'docs', title: '文档树', hint: 'Markdown 文档 · 按目录分层', order: 20 };

export function build(ctx) {
  const byPath = new Map(ctx.nodes.map((n) => [n.p, n]));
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
  const firstDoc = nodes.find((n) => n.d === 0 && n.k === 'doc');
  return {
    ...manifest,
    entry: firstDoc ? firstDoc.p : '',
    nodes,
    contents: {},
  };
}
