/**
 * 外壳诊断工具（预览宿主之外）：把「这套外壳到底算出了什么」摊开给人看。
 *
 * 为什么独立成页而不是叠在预览上：预览画布只有一个职责——完整呈现真实产品界面。
 * 槽位落位、形态选择、排除原因、许可证出处这些是**审计信息**；它们一旦出现在预览里，
 * 就会挤占判断「这套界面像不像产品」的空间，还会让人误以为调试表格是界面的一部分。
 *
 * 所以诊断是另一个入口、另一张页面：`/assets/diagnose` 列族、`/assets/diagnose/<外壳 id>` 看一族。
 * 它只读求值器的结论（`evaluateSlots` / `resolvePartitionRegions`），不重算任何一条规则——
 * 否则诊断会和真实页面给出两个答案，那份诊断就没有审计价值。
 */
import fs from 'node:fs';
import path from 'node:path';
import { shellFormsDir } from '../../frontend/shells/registry.ts';
import { loadShellLayout } from '../shell.ts';
import {
  algorithmOfLayout,
  evaluateSlots,
  partitionLayoutOf,
  resolvePartitionRegions,
  type PartitionLayout,
} from '../../frontend/shells/implementations/partition/src/index.ts';
import type { ShellLayoutAlgorithm } from '../../public/contracts/shell-layout/src/index.ts';
import {
  ASSET_PREVIEW_ENDS,
  ASSET_PREVIEW_VIEWPORTS,
  type AssetPreviewEnd,
} from '../../public/contracts/asset-preview/src/index.ts';
import { LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT } from '../../public/contracts/layout-tracks/src/index.ts';
import { SHELL_SLOT_DEFINITIONS } from '../../public/contracts/shell-slots/src/index.ts';
import { DEFAULT_FRONTEND_DIR } from './index.ts';

export interface ShellDiagnosisPage {
  readonly status: number;
  readonly html: string;
}

function esc(value: string): string {
  return value.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch] ?? ch));
}

const PAGE_CSS = `
:root { color-scheme: light dark; }
body { margin: 0; padding: 24px; font: 13px/1.55 -apple-system, "Segoe UI", "PingFang SC", sans-serif; background: #fbfbfc; color: #1b1d21; }
h1 { font-size: 18px; margin: 0 0 4px; }
h2 { font-size: 14px; margin: 28px 0 8px; }
p.note { margin: 0 0 16px; color: #6b7280; }
table { border-collapse: collapse; width: 100%; margin-bottom: 8px; }
th, td { text-align: start; padding: 4px 8px; border-bottom: 1px solid #e5e7eb; vertical-align: top; }
th { font-weight: 500; color: #6b7280; white-space: nowrap; }
td code { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
a { color: inherit; }
.is-bad { color: #b42318; }
.is-ok { color: #067647; }
@media (prefers-color-scheme: dark) {
  body { background: #16181c; color: #e6e8ec; }
  th, p.note { color: #a9b0bb; }
  th, td { border-color: #2a2d33; }
  .is-bad { color: #f97066; }
  .is-ok { color: #47cd89; }
}
`;

/**
 * 未激活容器：不许静默空转，每一处都要说清是被窄档承载位接管、还是这一档压根没有这条带。
 * 这里读的是声明事实（栅格 token、surfaces），不是猜测。
 */
function inactiveReasonOf(layout: PartitionLayout, active: ReadonlySet<string>, regionId: string): string | undefined {
  if (active.has(regionId)) return undefined;
  if ((layout.surfaces.drawer ?? []).includes(regionId)) return '窄档承载位（抽屉）承接，不进栅格';
  const usedByOther = layout.layouts.some((item) => item.containers[regionId] !== undefined);
  return usedByOther ? '本档未激活（同族其它档用到这条带）' : '本档未激活（这套布局不用这条带）';
}

interface GeometryRow {
  readonly algorithmId: string;
  readonly breakpoint: AssetPreviewEnd;
  readonly regions: string;
  readonly main: string;
  readonly overflow: string;
  readonly slots: string;
  readonly inactive: string;
}

function geometryRows(layout: PartitionLayout): readonly GeometryRow[] {
  const rows: GeometryRow[] = [];
  for (const algorithm of layout.layouts) {
    for (const breakpoint of ASSET_PREVIEW_ENDS) {
      const viewport = LAYOUT_BREAKPOINT_REFERENCE_VIEWPORT[breakpoint];
      const rects = resolvePartitionRegions(layout, algorithm, breakpoint, viewport);
      const active = new Set(rects.map((rect) => rect.id));
      const right = rects.reduce((max, rect) => Math.max(max, rect.x + rect.width), 0);
      const bottom = rects.reduce((max, rect) => Math.max(max, rect.y + rect.height), 0);
      const overflowX = Math.max(0, Math.round(right - viewport.width));
      const overflowY = Math.max(0, Math.round(bottom - viewport.height));
      const overflow = overflowX === 0 && overflowY === 0 ? '0' : `${overflowX} / ${overflowY}`;
      const slotsLanded = evaluateSlots(layout, breakpoint, algorithm.id).filter((slot) => slot.floating !== true).length;
      const inactive = layout.regions
        .map((region) => ({ id: region.id, reason: inactiveReasonOf(layout, active, region.id) }))
        .filter((entry): entry is { id: string; reason: string } => entry.reason !== undefined)
        .map((entry) => `${entry.id}：${entry.reason}`)
        .join('；');
      rows.push({
        algorithmId: algorithm.id,
        breakpoint,
        regions: rects.map((rect) => `${rect.id} ${Math.round(rect.width)}×${Math.round(rect.height)}`).join(' · '),
        main: algorithm.mainContainer,
        overflow,
        slots: String(slotsLanded),
        inactive: inactive === '' ? '—' : inactive,
      });
    }
  }
  return rows;
}

function sourceRows(layout: PartitionLayout): string {
  return layout.layouts.map((algorithm) => {
    const density = algorithm.appearance.density === undefined ? '' : ` · ${algorithm.appearance.density}`;
    const license = algorithm.source.licenseUrl === undefined
      ? esc(algorithm.source.license)
      : `${esc(algorithm.source.license)} · <a href="${esc(algorithm.source.licenseUrl)}">许可证原文</a>`;
    return `<tr>
    <td><code>${esc(algorithm.id)}</code></td>
    <td>${esc(algorithm.appearance.profile)}${esc(density)}</td>
    <td>${esc(algorithm.source.product)}（${esc(algorithm.source.kind)}）<br><span class="note">${esc(algorithm.source.basis)}</span></td>
    <td>${license}</td>
  </tr>`;
  }).join('');
}

function placementRows(layout: PartitionLayout, algorithmId: string, breakpoint: AssetPreviewEnd): string {
  const labelOf = (slot: string): string => SHELL_SLOT_DEFINITIONS.find((item) => item.id === slot)?.label ?? slot;
  return evaluateSlots(layout, breakpoint, algorithmId).map((slot) => {
    const notes: string[] = [];
    if (slot.floating === true) notes.push('浮层承载');
    if (slot.outcome.kind === 'infeasible') notes.push(`空间不足，不可承载（最近：${slot.outcome.nearest.join(' / ')}）`);
    if (slot.spaceCertainty === 'shared-unknown') notes.push('与同段槽位共享预算，静态不证明');
    if (slot.feasibility === 'provisional') notes.push('空间结论仅为暂定');
    if (slot.feasibility === 'failed') notes.push('空间结论：不成立');
    if (slot.granted !== undefined && slot.granted.length > 0) notes.push(`授权降级：放弃 ${slot.granted.map((grant) => grant.capability).join('、')}`);
    if (slot.rejected.length > 0) notes.push(`排除 ${slot.rejected.length} 种形态`);
    return `<tr>
      <td>${esc(labelOf(slot.slot))} <code>${esc(slot.slot)}</code></td>
      <td><code>${esc(slot.region)}</code></td>
      <td>${esc(slot.outcome.kind === 'infeasible' ? '不可承载' : slot.outcome.presentation)}</td>
      <td>${esc(notes.join(' · ') || '—')}</td>
    </tr>`;
  }).join('');
}

function loadLayout(form: string, frontendDir: string): PartitionLayout {
  const loaded = loadShellLayout(form, frontendDir);
  if (loaded.layout === null || loaded.source === null) {
    throw new Error(`${form} 加载未通过：${loaded.errors.join('；')}`);
  }
  const layout = partitionLayoutOf(loaded.source.record, loaded.source.algorithms);
  if (layout.id !== form) throw new Error(`外壳声明的 id（${layout.id}）与资产目录（${form}）不一致`);
  return layout;
}

function errorPage(title: string, message: string): ShellDiagnosisPage {
  return {
    status: 400,
    html: `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>${esc(title)}</title><style>${PAGE_CSS}</style></head><body><h1>${esc(title)}</h1><p>${esc(message)}</p><p class="note"><a href="/assets/diagnose">回到外壳诊断入口</a></p></body></html>`,
  };
}

/** 一族一页：三端几何矩阵 + 出处与许可证 + 任选一档的槽位落位表。 */
export function renderShellDiagnosis(
  form: string,
  query: { algorithm?: string | null; end?: string | null },
  frontendDir: string = DEFAULT_FRONTEND_DIR,
): ShellDiagnosisPage {
  if (!/^[a-z0-9][a-z0-9-]*$/.test(form)) return errorPage('诊断目标不合法', `外壳 id 必须是 kebab-case：${form}`);
  let layout: PartitionLayout;
  try {
    layout = loadLayout(form, frontendDir);
  } catch (error) {
    return { ...errorPage('诊断不可用', (error as Error).message), status: 404 };
  }
  const requested = query.algorithm ?? '';
  const algorithmId = requested === '' ? layout.defaultLayout : requested;
  if (!layout.layouts.some((item) => item.id === algorithmId)) {
    return errorPage('布局不存在', `外壳 ${form} 下没有布局：${algorithmId}`);
  }
  const breakpoint: AssetPreviewEnd = (ASSET_PREVIEW_ENDS as readonly string[]).includes(query.end ?? '')
    ? (query.end as AssetPreviewEnd)
    : 'desktop';
  const algorithm = algorithmOfLayout(layout, algorithmId);
  const rows = geometryRows(layout);
  const failing = rows.filter((row) => row.overflow !== '0');
  const endLinks = ASSET_PREVIEW_ENDS.map((end) => {
    const params = new URLSearchParams({ algorithm: algorithmId, end });
    return `<a href="?${params.toString()}">${end === breakpoint ? `[${ASSET_PREVIEW_VIEWPORTS[end].label}]` : ASSET_PREVIEW_VIEWPORTS[end].label}</a>`;
  }).join(' · ');
  const algorithmLinks = layout.layouts.map((item) => {
    const params = new URLSearchParams({ algorithm: item.id, end: breakpoint });
    return `<a href="?${params.toString()}">${item.id === algorithmId ? `[${esc(item.title)}]` : esc(item.title)}</a>`;
  }).join(' · ');
  const viewports = ASSET_PREVIEW_ENDS.map((end) => `${ASSET_PREVIEW_VIEWPORTS[end].label} ${ASSET_PREVIEW_VIEWPORTS[end].width}×${ASSET_PREVIEW_VIEWPORTS[end].height}`).join(' / ');
  return {
    status: 200,
    html: `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>外壳诊断 · ${esc(layout.title)}</title><style>${PAGE_CSS}</style></head>
<body>
<h1>外壳诊断 · ${esc(layout.title)}</h1>
<p class="note">${esc(layout.summary)}　这是审计工具，不在预览画布之内——预览只呈现真实界面。</p>

<h2>三端几何（基准视口：${esc(viewports)}）</h2>
<p class="note">溢出不为 0 的组合：<span class="${failing.length === 0 ? 'is-ok' : 'is-bad'}">${failing.length === 0 ? '无' : `${failing.length} 条`}</span>。未激活容器逐条给理由，不许静默空转。</p>
<table><thead><tr><th>档</th><th>端</th><th>激活容器（像素）</th><th>主内容区</th><th>溢出（宽/高）</th><th>槽位落地数</th><th>未激活容器及理由</th></tr></thead><tbody>
${rows.map((row) => `<tr><td><code>${esc(row.algorithmId)}</code></td><td>${esc(row.breakpoint)}</td><td>${esc(row.regions)}</td><td><code>${esc(row.main)}</code></td><td class="${row.overflow === '0' ? 'is-ok' : 'is-bad'}">${esc(row.overflow)}</td><td>${esc(row.slots)}</td><td class="note">${esc(row.inactive)}</td></tr>`).join('\n')}
</tbody></table>

<h2>出处与许可证</h2>
<table><thead><tr><th>档</th><th>外观档</th><th>出处</th><th>许可证</th></tr></thead><tbody>${sourceRows(layout)}</tbody></table>

<h2>槽位落位 · ${esc(algorithm.title)}</h2>
<p class="note">${endLinks}　|　${algorithmLinks}　|　共 ${esc(String(evaluateSlots(layout, breakpoint, algorithmId).length))} 个槽位</p>
<table><thead><tr><th>槽位</th><th>容器</th><th>形态</th><th>说明</th></tr></thead><tbody>${placementRows(layout, algorithmId, breakpoint)}</tbody></table>
</body></html>`,
  };
}

/** 诊断入口：列出所有可诊断的外壳族，不留「知道 URL 才能用」的暗门。 */
export function renderDiagnosisIndex(frontendDir: string = DEFAULT_FRONTEND_DIR): ShellDiagnosisPage {
  const dir = shellFormsDir(frontendDir);
  const forms = fs.readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && fs.existsSync(path.join(dir, entry.name, 'form.json')))
    .map((entry) => entry.name)
    .sort();
  const countOf = (form: string): number => {
    try {
      return fs.readdirSync(path.join(dir, form, 'layouts')).filter((name) => name.endsWith('.json')).length;
    } catch {
      return 0;
    }
  };
  return {
    status: 200,
    html: `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>外壳诊断</title><style>${PAGE_CSS}</style></head>
<body>
<h1>外壳诊断</h1>
<p class="note">逐族查看三端几何、未激活容器理由、出处许可证与槽位落位。此页不属于预览。</p>
<table><thead><tr><th>外壳族</th><th>布局档</th></tr></thead><tbody>
${forms.map((form) => `<tr><td><a href="/assets/diagnose/${encodeURIComponent(form)}">${esc(form)}</a></td><td>${esc(String(countOf(form)))}</td></tr>`).join('\n')}
</tbody></table>
</body></html>`,
  };
}
