import { h } from '#a01';
import { pageHead, card, badge, table } from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const all = ctx.auth.listAudit(300);
  const keyword = String(ctx.query.q ?? '').trim();
  const logs = keyword ? all.filter((l) => `${l.actor} ${l.action} ${l.detail}`.includes(keyword)) : all;
  const filterForm = h('form', { method: 'get', action: ctx.page.route, class: 'app-actions' }, [
    h('input', { class: 'app-input', name: 'q', value: keyword, placeholder: '按账号 / 动作 / 内容筛选', style: { width: '240px' } }),
    h('button', { type: 'submit', class: 'hs-btn is-sm is-secondary' }, '筛选'),
    keyword ? h('a', { href: ctx.page.route, class: 'hs-btn is-sm is-ghost' }, '清空') : null,
  ]);
  const rows = logs.map((l) => [
    h('span', { class: 'app-card-sub' }, String(l.at || '').replace('T', ' ').slice(0, 19)),
    h('span', { style: { fontWeight: 600 } }, l.actor || '—'),
    badge(l.action, l.action.includes('failed') || l.action.includes('denied') ? 'danger' : 'info'),
    l.detail || '—',
    h('span', { class: 'app-card-sub' }, l.ip || '—'),
  ]);
  return h('div', { class: 'app-page' }, [
    pageHead('审计日志', '登录、退出、增删改与越权尝试统一留痕；新记录在最上面。'),
    card({ title: '筛选', body: filterForm }),
    card({ title: '日志', sub: `显示 ${logs.length} 条${keyword ? `（关键词：${keyword}）` : ''}`, body: table({ headers: ['时间', '账号', '动作', '详情', '来源 IP'], rows, empty: '暂无审计记录' }) }),
  ]);
}
