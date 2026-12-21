import { h } from '#a01';
import {
  pageHead, card, submitBtn, badge, field, selectField, form, table, csrfInput, hiddenInput, kv,
} from '../../../../../shared/ui/common.mjs';

export default function view(ctx) {
  const site = ctx.db.get('settings', 'site') || { id: 'site', siteName: '开物 · 驾驶舱', brand: 'cockpit', locale: 'zh-CN', announcement: '', maintenance: false };
  const canWrite = ctx.can('write', 'manage');
  const cfg = ctx.config;

  const formCard = canWrite
    ? card({
        title: '站点设置',
        body: form({
          action: ctx.page.route,
          ctx,
          children: [
            hiddenInput('_action', 'settings.save'),
            h('div', { class: 'app-form-row' }, [
              field({ label: '站点名称', name: 'siteName', value: site.siteName ?? '', required: true }),
              selectField({ label: '主题标识（brand）', name: 'brand', value: site.brand ?? 'cockpit', options: ['cockpit', 'admin-blue', 'standard'].map((v) => ({ value: v, label: v })) }),
            ]),
            h('div', { class: 'app-form-row' }, [
              field({ label: '语言', name: 'locale', value: site.locale ?? 'zh-CN' }),
              h('label', { class: 'app-field' }, [
                h('span', { class: 'app-field-label' }, '维护公告'),
                h('label', { class: 'app-check' }, [
                  h('input', { type: 'checkbox', name: 'maintenance', value: '1', checked: Boolean(site.maintenance) }),
                  '开启维护模式（仅记录标记，不拦截访问）',
                ]),
              ]),
            ]),
            field({ label: '公告内容', name: 'announcement', value: site.announcement ?? '', textarea: true }),
            h('div', { class: 'app-actions' }, [submitBtn('保存设置', { variant: 'primary', iconName: 'save' })]),
          ],
        }),
      })
    : card({ title: '只读模式', body: '当前角色不能修改系统设置。' });

  const actual = [
    ['站点名称', site.siteName || '—'],
    ['声明主题标识', badge(site.brand || 'cockpit', 'info')],
    ['语言', site.locale || '—'],
    ['维护模式', badge(site.maintenance ? '开启' : '关闭', site.maintenance ? 'warning' : 'success')],
  ];

  return h('div', { class: 'app-page' }, [
    pageHead('系统设置', '站点级设置存放在本地文件；真正的装配开关仍是根目录 shell.config.mjs。'),
    h('div', { class: 'app-stats' }, actual.map(([k, v]) => kv(k, v))),
    formCard,
    card({
      title: '当前装配（只读）',
      sub: '改主题/换数据/改剖面只改 shell.config.mjs 一行',
      body: table({
        headers: ['轴', '当前值'],
        rows: [
          ['设计主题', `${cfg.design?.brand ?? '—'} / ${cfg.design?.theme ?? '—'}`],
          ['数据 / 认证', `${cfg.backends?.data ?? '—'} / ${cfg.backends?.auth ?? '—'}`],
          ['部署目标', cfg.deploy?.target ?? '—'],
          ['开发入口', `${cfg.dev?.topology ?? '—'} · ${cfg.dev?.host ?? '—'}:${cfg.dev?.port ?? '—'}`],
          ['交付剖面', Object.keys(cfg.apps ?? {}).join(' / ')],
        ],
      }),
    }),
  ]);
}
