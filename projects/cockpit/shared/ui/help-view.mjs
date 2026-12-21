// 帮助文档页：原帮助中心结构（条目锚点 + 手册正文），消费原样式的页面套件。
import { h } from '#a01';
import { ico, pageShell, stack } from './kit.mjs';

export function renderHelpPage(ctx, scope, intro) {
  const docs = ctx.db.list('help').filter((d) => d.scope === scope).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const fromPath = Array.isArray(ctx.extra) && ctx.extra[0] ? ctx.extra[0] : '';
  const activeId = String(ctx.query.atom || fromPath || '');
  const activeDocs = activeId ? docs.filter((d) => d.atomId === activeId) : docs;
  const list = activeDocs.length ? activeDocs : docs;

  const articles = list.map((d) => h('article', { class: 'hs-help-article', id: d.atomId, 'data-help-article': d.atomId }, [
    h('h2', {}, d.title),
    ...String(d.body || '').split(/\n{2,}/).filter(Boolean).map((para) => h('p', {}, para)),
  ]));

  return h('div', { class: 'hs-dash-fragment' }, [
    pageShell({
      title: ctx.page.title,
      desc: intro,
      children: stack([h('div', { class: 'hs-help-doc' }, articles.length ? articles : [h('div', { class: 'hs-empty' }, [ico('help', 'lg', 'tertiary'), h('div', { class: 'hs-empty-title' }, '该手册还没有条目')])])]),
    }),
  ]);
}
