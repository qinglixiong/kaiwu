import { h } from '#a01';
import { pageHead, card, stat, badge, table, statusBadge, btnLink } from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const services = ctx.db.list('services');
  const healthy = services.filter((s) => s.status === '正常').length;
  const kinds = [...new Set(services.map((s) => s.kind))];
  const rows = services.map((s) => [
    h('div', {}, [h('div', { style: { fontWeight: 600 } }, s.name), h('div', { class: 'app-card-sub' }, s.note || '')]),
    badge(s.kind || '运行', 'info'),
    statusBadge(s.status),
    h('span', { class: 'app-card-sub' }, s.id),
  ]);
  return h('div', { class: 'app-page' }, [
    pageHead('服务总览', '跨项目只读汇总当前运行依赖与适配器；维护入口在「系统 › 系统设置」。', [
      btnLink('/cockpit/manage/system/settings', '查看装配配置', { variant: 'ghost', size: 'sm', iconName: 'settings' }),
    ]),
    h('div', { class: 'app-stats' }, [
      stat('运行组件', services.length, `${kinds.length} 类`),
      stat('状态正常', healthy, healthy === services.length ? '全部正常' : `${services.length - healthy} 项异常`),
      stat('数据落地', '本地文件', 'projects/*/data'),
      stat('访问协议', 'HTTP 同源', '页面与 /api 同进程'),
    ]),
    card({ title: '服务与适配器', sub: `共 ${services.length} 项`, body: table({ headers: ['组件', '类别', '状态', '标识'], rows, empty: '暂无服务登记' }) }),
  ]);
}
