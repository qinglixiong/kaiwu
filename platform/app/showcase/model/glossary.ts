/**
 * 资产中心展示词典：把声明里的标识符翻成人话。
 * 只做"词 → 短语"的映射与回退，不含任何资产专属文案；词典缺词时原样回显标识符，绝不空着。
 */

import { presentationLabelOf, SHELL_SLOT_PRESENTATIONS } from '../../../public/contracts/shell-slots/src/index.ts';

export type GlossaryKind = 'state' | 'group' | 'presentation' | 'axis' | 'sticky' | 'breakpoint' | 'degradationMode' | 'maturity' | 'componentState' | 'size';

const DICTIONARIES: Readonly<Record<GlossaryKind, Readonly<Record<string, string>>>> = Object.freeze({
  // 外壳对某个槽位的能力状态
  state: { provided: '提供', degraded: '合并降级', unsupported: '不支持' },
  // 槽位分组
  group: { global: '全局入口', navigation: '导航区', content: '内容区' },
  // 落地形态的名字不在这里抄第二份：唯一来源是契约里每个形态自带的 label（presentationLabelOf）。
  presentation: {},
  // 物理区域角色
  axis: { column: '竖条区', row: '横带区' },
  sticky: { top: '钉上沿', bottom: '钉下沿' },
  // 断点
  breakpoint: { default: '默认', desktop: '桌面', tablet: '平板', mobile: '手机' },
  // 降级方式
  degradationMode: { replace: '替换合并', inline: '就地内联' },
  // 组件状态矩阵里的状态名
  componentState: {
    default: '默认',
    hover: '悬停',
    'focus-visible': '键盘聚焦',
    focus: '聚焦',
    disabled: '禁用',
    selected: '选中',
    active: '按下',
    'aria-pressed': '按下态',
    invalid: '校验不通过',
    loading: '加载中',
    empty: '空数据',
    error: '出错',
    open: '展开',
    closed: '收起',
  },
  // 组件尺寸档
  size: { '2xs': '极小号', xs: '特小号', sm: '小号', md: '中号', lg: '大号', xl: '特大号', '2xl': '超大号' },
  // 资产成熟度
  maturity: { experimental: '试验中', 'evidence-backed': '经过验证', 'evidence-backed-with-gaps': '经过验证，仍有缺口', stable: '稳定' },
});

export type GlossaryTone = 'positive' | 'caution' | 'muted';

const STATE_TONES: Readonly<Record<string, GlossaryTone>> = Object.freeze({
  provided: 'positive',
  degraded: 'caution',
  unsupported: 'muted',
});

/** 翻译一个标识符；词典没有就原样返回，保证永远有内容可显示。 */
export function phrase(kind: GlossaryKind, value: string | undefined): string {
  if (value === undefined || value === '') return '';
  if (kind === 'presentation') {
    const fromContract = presentationLabelOf(value);
    if (fromContract !== undefined) return fromContract;
  }
  return DICTIONARIES[kind][value] ?? value;
}

/** 状态对应的语气，供徽标着色；未知状态按中性处理。 */
export function stateTone(state: string): GlossaryTone {
  return STATE_TONES[state] ?? 'muted';
}

/** 列出词典当前覆盖的键，供检查与文档核对使用。 */
export function glossaryKeys(kind: GlossaryKind): string[] {
  if (kind === 'presentation') {
    return Object.values(SHELL_SLOT_PRESENTATIONS).flatMap((definitions) => definitions.map((definition) => definition.id)).sort();
  }
  return Object.keys(DICTIONARIES[kind]).sort();
}

/** 全部词典种类，供检查遍历。 */
export const GLOSSARY_KINDS: readonly GlossaryKind[] = Object.freeze(Object.keys(DICTIONARIES) as GlossaryKind[]);
