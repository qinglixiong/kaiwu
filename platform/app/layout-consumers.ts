/**
 * 布局的真实消费者：注册表里的页面到底跑在哪个分区上。
 *
 * 画布原来只讲规格（这块分区提供哪些插入点），答不了「谁在用」。这里把现状算出来：
 * 静态声明 `layout` 的直接记账；按数据决定的用该页默认参数与声明状态各求一次；
 * 两者都没有的按平台默认单栏记账——「没声明」也是事实，不能从台账里消失。
 *
 * 只在要看现状时现算（资产中心的布局视图），不进 AppContext、不随每次请求跑。
 */
import { appModules } from './registry.ts';
import type { AppContext, ModulePageEntry } from './types.ts';
import type { PageLayoutId } from '../public/contracts/page-layout/src/index.ts';

export interface LayoutConsumerRow {
  readonly routeId: string;
  readonly layoutId: PageLayoutId;
  /** `declared` 写在页面上的固定分区；`data` 按数据求值；`default` 没声明，走平台默认单栏。 */
  readonly source: 'declared' | 'data' | 'default';
  /** 求值用的样本参数（空串表示无参），方便照着点开同一页。 */
  readonly sample: string;
}

export interface LayoutConsumerFailure {
  readonly routeId: string;
  readonly sample: string;
  readonly error: string;
}

export interface LayoutConsumers {
  readonly rows: readonly LayoutConsumerRow[];
  readonly failures: readonly LayoutConsumerFailure[];
}

/** 每个页面最多取几个样本：声明状态可能有几十个，画布要能扫得动。 */
const SAMPLES_PER_PAGE = 3;

function sampleLabel(params: Readonly<Record<string, string>>): string {
  const entries = Object.entries(params).filter(([, value]) => value !== '');
  return entries.length === 0 ? '' : entries.map(([key, value]) => `${key}=${value}`).join(' / ');
}

function samplesOf(page: ModulePageEntry, ctx: AppContext): readonly Readonly<Record<string, string>>[] {
  // 页面声明的代表参数优先：它最清楚哪组参数走到哪个分区；没声明才退回状态参数、再退回无参。
  const candidates = page.layoutSamples?.(ctx) ?? (page.states?.(ctx) ?? []).map((state) => state.params);
  if (candidates.length === 0) return [{}];
  const seen = new Set<string>();
  const samples: Record<string, string>[] = [];
  for (const params of candidates) {
    const label = sampleLabel(params);
    if (seen.has(label)) continue;
    seen.add(label);
    samples.push({ ...params });
    if (samples.length >= SAMPLES_PER_PAGE) break;
  }
  return samples;
}

/** 现算台账：只看得到的分区，不猜页面想干什么。 */
export async function collectLayoutConsumers(ctx: AppContext): Promise<LayoutConsumers> {
  const rows: LayoutConsumerRow[] = [];
  const failures: LayoutConsumerFailure[] = [];
  for (const mod of appModules()) {
    for (const [routeId, page] of Object.entries(mod.pages)) {
      if (page.layoutOf === undefined) {
        rows.push({
          routeId,
          layoutId: page.layout ?? 'single',
          source: page.layout === undefined ? 'default' : 'declared',
          sample: '',
        });
        continue;
      }
      for (const params of samplesOf(page, ctx)) {
        const sample = sampleLabel(params);
        try {
          const data = await page.load(ctx, params);
          rows.push({ routeId, layoutId: page.layoutOf(data as never) ?? page.layout ?? 'single', source: 'data', sample });
        } catch (error) {
          failures.push({ routeId, sample, error: error instanceof Error ? error.message : String(error) });
        }
      }
    }
  }
  return { rows, failures };
}

/** 按分区归拢，画布每行取自己那一份；顺序沿用注册表顺序，不重排。 */
export function consumersByLayout(consumers: LayoutConsumers): Readonly<Record<string, readonly LayoutConsumerRow[]>> {
  const byLayout: Record<string, LayoutConsumerRow[]> = {};
  for (const row of consumers.rows) (byLayout[row.layoutId] ??= []).push(row);
  return byLayout;
}
