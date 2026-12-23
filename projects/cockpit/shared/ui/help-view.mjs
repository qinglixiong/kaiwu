// 帮助文档页：按原 HelpCenter 页面结构转译（方面说明 + 本方面检查 + 文档文章），数据来自 shared/data/help-topics.json。
import { view } from '#platform/app-shell';
const { h } = view;
import { btn, iconSvg, pageModel, toText } from './kit.mjs';

function renderBlocks(blocks) {
  return (blocks || []).map((b) => {
    if (b.t === 'h') return h('h4', {}, toText(b.text));
    if (b.t === 'ol' || b.t === 'ul') return h(b.t, {}, (b.items || []).map((it) => h('li', {}, toText(it))));
    if (b.t === 'code') return h('pre', { class: 'hs-help-code' }, h('code', {}, toText(b.text)));
    if (b.t === 'quote') return h('blockquote', {}, toText(b.text));
    return h('p', {}, toText(b.text));
  });
}

export function renderHelpPage(ctx, scope) {
  const scopes = ctx.db.list('help');
  const record = scopes.find((s) => s.scope === scope) || scopes[0];
  if (!record) return pageModel(ctx, { title: '帮助文档', desc: '', children: h('div', { class: 'hs-empty' }, '暂无帮助内容') });
  const topics = record.topics || [];
  const activeId = String(ctx.query.atom || '');
  const topic = topics.find((tp) => tp.atomId === activeId) || topics[0];
  if (!topic) return pageModel(ctx, { title: record.title, desc: record.desc, children: h('div', { class: 'hs-empty' }, '暂无文档') });

  const intro = h('section', { class: 'hs-panel hs-help-article' }, [
    h('div', { class: 'hs-help-prose' }, h('p', {}, toText(topic.intro || ''))),
    record.updatedAt ? h('div', { class: 'hs-help-meta' }, h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, toText(`更新于 ${record.updatedAt}`))) : null,
  ]);

  const checks = topic.checks ? h('section', { class: 'hs-panel hs-help-article hs-help-check-panel' }, [
    h('div', { class: 'hs-help-title-row' }, [
      h('h2', { class: 'hs-help-article-title' }, '本方面检查'),
      topic.checks.meta ? h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'tertiary' }, toText(topic.checks.meta)) : null,
    ]),
    (topic.checks.badges || []).length ? h('div', { class: 'hs-help-check-row' }, topic.checks.badges.map((b) => h('span', { class: 'hs-help-badge is-pass' }, toText(b)))) : null,
    (topic.checks.commands || []).length ? h('div', { class: 'hs-help-check-commands' }, topic.checks.commands.map((c) => h('div', { class: 'hs-help-command-row' }, [
      h('span', { class: 'hs-text', 'data-variant': 'caption', 'data-tone': 'secondary' }, toText(c.label)),
      h('code', { class: 'hs-help-command-code' }, toText(c.code)),
    ]))) : null,
  ]) : null;

  const articles = (topic.docs || []).map((doc) => h('article', { class: 'hs-panel hs-help-article' }, [
    h('header', { class: 'hs-help-article-head' }, h('div', { class: 'hs-help-title-row' }, h('h2', { class: 'hs-help-article-title' }, toText(doc.title)))),
    h('div', { class: 'hs-help-prose' }, renderBlocks(doc.blocks)),
  ]));

  return pageModel(ctx, {
    title: topic.title,
    desc: record.desc || `${record.title} · 以下按文档条目列出这一方面的说明。`,
    actions: [btn('AI 接入', { variant: 'secondary', icon: 'link' })],
    children: h('div', { class: 'hs-help-docs' }, [intro, checks, ...articles].filter(Boolean)),
  });
}
