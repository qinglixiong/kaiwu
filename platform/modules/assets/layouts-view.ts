/**
 * 「布局」维度画布：固定导航 + 画布的布局总览，行=分区，列=外壳。
 *
 * 只画，不算：矩阵在服务端装配处一次算出，这里收到的是已可序列化的行。
 * 这样页面模块保持浏览器安全（不读盘），页面既能走服务端渲染也能进客户端包。
 */
import * as React from 'react';
import type { LayoutDimensionRow, LayoutInsertionPointRow } from '../../app/layout-carriage.ts';
import type { LayoutConsumerFailure, LayoutConsumerRow } from '../../app/layout-consumers.ts';

const h = React.createElement;

/** 外壳的显示名：与资产中心的说法一致，不自创新名。 */
const SHELL_LABELS: Readonly<Record<string, string>> = {
  console: '控制台应用',
  topnav: '顶栏应用',
};

const STATE_LABELS: Readonly<Record<string, string>> = {
  ready: '可装',
  'contract-only': '待接线',
  blocked: '装不了',
};

function cellText(state: string, missing: readonly string[]): string {
  if (state === 'blocked' && missing.length === 0) return '答复缺失';
  if (missing.length === 0) return STATE_LABELS[state] ?? state;
  return `${STATE_LABELS[state] ?? state}：缺${missing.join('、')}`;
}

export interface LayoutsViewProps {
  /** 外壳清单与行数据同源：列头按它排，行里的格也按它排。 */
  readonly shellIds: readonly string[];
  readonly rows: readonly LayoutDimensionRow[];
  /** 真实消费者：按分区归拢的页面台账；省略时这一列只显示「还没接通」。 */
  readonly consumers?: Readonly<Record<string, readonly LayoutConsumerRow[]>>;
  /** 求解失败的路由：显形，不吞掉。 */
  readonly failures?: readonly LayoutConsumerFailure[];
}

export function LayoutsView(props: LayoutsViewProps): React.ReactElement {
  const { shellIds, rows } = props;

  const consumers = props.consumers ?? {};
  const failures = props.failures ?? [];

  const head = h('tr', null,
    h('th', { scope: 'col' }, '分区'),
    h('th', { scope: 'col' }, '桌面轨道'),
    h('th', { scope: 'col' }, '可插入位置'),
    h('th', { scope: 'col' }, '真实消费者'),
    h('th', { scope: 'col' }, '窄屏退回'),
    shellIds.map((shellId) => h('th', { key: shellId, scope: 'col' }, SHELL_LABELS[shellId] ?? shellId)));

  const body = rows.map((row) => h('tr', { key: row.layoutId, 'data-layout': row.layoutId },
    h('th', { scope: 'row' }, row.label, h('span', { className: 'aw-layout-regions' }, `（${row.regions.join(' / ')}）`)),
    h('td', null, h('code', null, row.columns)),
    h('td', null, h('ul', { className: 'aw-layout-points' },
      row.insertionPoints.map((point) => h('li', { key: point.id, 'data-insertion': point.id },
        h('code', null, point.id), ` · ${point.region} · ${point.accepts.join('/')}`,
        point.hiddenOn.length === 0 ? null : h('span', { className: 'aw-layout-retreat' }, `（${point.hiddenOn.join('、')}收起）`))))),
    h('td', { 'data-consumers': row.layoutId }, consumerCell(consumers[row.layoutId] ?? [])),
    h('td', null, row.retreat === '' ? '不退区' : row.retreat),
    row.cells.map((cell) => h('td', {
      key: cell.shellId,
      'data-state': cell.state,
      title: cell.answerReadable ? undefined : '外壳答复文件缺失或校验失败',
    }, cellText(cell.state, cell.missing)))));

  return h('section', { className: 'kw-stack asset-workbench', 'data-aw-root': '', 'aria-labelledby': 'layout-dim-title' },
    h('header', { className: 'aw-section-head' },
      h('h2', { className: 'kw-section-title', id: 'layout-dim-title' }, '布局'),
      h('p', { className: 'aw-section-meta' }, '内容区怎么分区是页面的事；外壳只回答能不能装。一格一个事实，答了没做的显形为待接线。')),
    h('div', { className: 'aw-block aw-block--group' },
      h('table', { className: 'aw-layout-table' }, h('thead', null, head), h('tbody', null, body))),
    failures.length === 0
      ? null
      : h('p', { className: 'aw-section-meta', 'data-layout-consumer-failures': failures.length },
        `有 ${failures.length} 个样本求解失败（页面装载抛错）：`,
        failures.map((failure) => h('code', { key: `${failure.routeId}-${failure.sample}` }, ` ${failure.routeId}${failure.sample === '' ? '' : `?${failure.sample}`}`))));
}

const SOURCE_LABELS: Readonly<Record<string, string>> = Object.freeze({ declared: '声明', data: '按数据', default: '默认单栏' });

/** 台账一格：谁跑在这个分区上，靠什么定下来，样本参数是什么。 */
function consumerCell(rows: readonly LayoutConsumerRow[]): React.ReactNode {
  if (rows.length === 0) return '还没有页面跑在这个分区上';
  return h('ul', { className: 'aw-layout-consumers' }, rows.map((row) => h('li', {
    key: `${row.routeId}-${row.sample}`,
    'data-consumer': row.routeId,
    'data-source': row.source,
  },
  h('code', null, row.routeId),
  h('span', { className: 'aw-layout-source' }, SOURCE_LABELS[row.source] ?? row.source),
  row.sample === '' ? null : h('span', { className: 'aw-layout-sample' }, ` · ${row.sample}`))));
}
