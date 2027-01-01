/**
 * 资产中心展示词典：把声明里的标识符翻成人话。
 * 只做"词 → 短语"的映射与回退，不含任何资产专属文案；词典缺词时原样回显标识符，绝不空着。
 */

export type GlossaryKind = 'state' | 'group' | 'presentation' | 'role' | 'breakpoint' | 'degradationMode' | 'maturity' | 'componentState' | 'size';

const DICTIONARIES: Readonly<Record<GlossaryKind, Readonly<Record<string, string>>>> = Object.freeze({
  // 外壳对某个槽位的能力状态
  state: { provided: '提供', degraded: '合并降级', unsupported: '不支持' },
  // 槽位分组
  group: { global: '全局入口', navigation: '导航区', content: '内容区' },
  // 落地形态：外壳声明的 presentation 字符串
  presentation: {
    'side-switcher': '左侧栏切换入口',
    'side-panel': '左侧栏导航面板',
    'account-footer': '侧栏底部账号区',
    'drawer-list': '抽屉里的列表',
    'action-band': '顶栏动作带',
    'account-menu': '顶栏账号菜单',
    menubar: '顶栏菜单条',
    'project-menu': '顶栏项目菜单',
    'tab-strip': '标签带',
    'page-head': '页面页头',
    'page-body': '页面主体',
    'status-bar': '底栏状态条',
    'layer-stack': '浮层层叠',
    'detail-inspector': '右侧详情面板',
    'side-nav-tree': '侧栏导航树',
    'side-subnav': '侧栏二级导航',
    'search-field': '全局搜索框',
    'help-menu': '帮助菜单',
    'settings-entry': '设置入口',
    'bottom-nav-icons': '底部图标导航条',
    'header-nav-button': '顶栏导航按钮',
    'nav-button': '导航入口按钮',
    'brand-mark': '品牌标记',
    'project-switcher': '项目切换器',
    'notifications-bell': '通知铃',
    'top-actions': '顶栏动作组',
    'page-header': '页面页头',
    'main-content': '主内容',
    'floating-layer': '浮在内容之上的图层',
  },
  // 物理区域角色
  role: { side: '侧边区', header: '顶栏区', tabs: '标签带', content: '内容区', footer: '底栏区', overlay: '浮层区', drawer: '抽屉区', custom: '自定义区' },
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
  const table = DICTIONARIES[kind];
  return table[value] ?? value;
}

/** 状态对应的语气，供徽标着色；未知状态按中性处理。 */
export function stateTone(state: string): GlossaryTone {
  return STATE_TONES[state] ?? 'muted';
}

/** 列出词典当前覆盖的键，供检查与文档核对使用。 */
export function glossaryKeys(kind: GlossaryKind): string[] {
  return Object.keys(DICTIONARIES[kind]).sort();
}

/** 全部词典种类，供检查遍历。 */
export const GLOSSARY_KINDS: readonly GlossaryKind[] = Object.freeze(Object.keys(DICTIONARIES) as GlossaryKind[]);
