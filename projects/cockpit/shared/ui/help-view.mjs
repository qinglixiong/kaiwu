// 帮助文档页共用渲染：左侧知识条目，右侧正文；scope 决定读哪些条目。
import { h } from '#a01';
import { pageHead, card, icon, t } from './common.mjs';

export function renderHelpPage(ctx, scope, intro) {
  const docs = ctx.db.list('help').filter((d) => d.scope === scope).sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const fromPath = Array.isArray(ctx.extra) && ctx.extra[0] ? ctx.extra[0] : '';
  const activeId = String(ctx.query.atom || fromPath || docs[0]?.atomId || '');
  const active = docs.find((d) => d.atomId === activeId) || docs[0] || null;

  const side = h('div', { class: 'app-side-list' }, docs.map((d) => {
    const isActive = active && d.atomId === active.atomId;
    return h('a', { class: `app-side-item${isActive ? ' is-active' : ''}`, href: `${ctx.page.route}/${d.atomId}` }, d.title);
  }));

  const body = active
    ? h('article', { class: 'app-prose' }, String(active.body || '')
        .split(/\n{2,}/)
        .filter(Boolean)
        .map((para) => h('p', {}, para)))
    : h('div', { class: 'hs-empty' }, [h('div', { class: 'hs-empty-title' }, '该手册还没有条目')]);

  return h('div', { class: 'app-page' }, [
    pageHead(ctx.page.title, intro),
    card({
      body: h('div', { class: 'app-split' }, [
        h('aside', { 'aria-label': '帮助条目' }, side),
        h('div', {}, [
          active ? h('div', { class: 'app-card-head', style: { marginBottom: '10px' } }, [
            h('div', { class: 'app-card-title' }, [icon('help', 'app-icon-sm'), h('span', {}, active.title)]),
            h('span', { class: 'app-card-sub' }, `路径：${ctx.page.route}/${active.atomId}`),
          ]) : null,
          body,
        ]),
      ]),
    }),
  ]);
}