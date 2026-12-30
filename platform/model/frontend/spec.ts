/**
 * 前端目标态规范模型（PIM）：独立定义的完整目标契约，不扫描实现源码、不按当前实现能力裁剪。
 * 即使某规范当前 0 实现（如详情页模板、Vue 整页渲染器），规范依然完整立住。
 */
import { SHELL_SLOT_DEFINITIONS } from '../../public/contracts/shell-slots/src/index.ts';
import { modelEdge, modelRef, specNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef } from '../shared/index.ts';
import type {
  ComponentSpec, DesignTokenSpec, PageTemplateSpec, RenderFrameworkSpec,
  ShellEmbeddingSpec, ShellSpec, SlotSpec, ThemeSpec,
} from './types.ts';

const SPEC_FILE = 'platform/model/frontend/spec.ts';

export const DESIGN_TOKEN_SPECS: readonly DesignTokenSpec[] = [
  { tokenName: 'surface-base', tokenType: 'color', semanticGroup: 'surface', modeSupport: ['light', 'dark'], businessMeaning: '应用最底层的大背景色，所有页面铺在它上面', useWhen: '整个应用或页面主画布底色' },
  { tokenName: 'surface-elevated', tokenType: 'color', semanticGroup: 'surface', modeSupport: ['light', 'dark'], businessMeaning: '浮起来一层的内容容器底色（卡片、弹窗、下拉面板）', useWhen: '卡片、弹窗、下拉菜单等需要与底色分层的位置' },
  { tokenName: 'text-primary', tokenType: 'color', semanticGroup: 'text', modeSupport: ['light', 'dark'], businessMeaning: '正文和标题的主文字颜色，保证最高可读性', useWhen: '正文、标题、表单标签' },
  { tokenName: 'text-secondary', tokenType: 'color', semanticGroup: 'text', modeSupport: ['light', 'dark'], businessMeaning: '次要说明文字的弱化颜色', useWhen: '辅助说明、占位提示、次要元信息' },
  { tokenName: 'border-subtle', tokenType: 'color', semanticGroup: 'border', modeSupport: ['light', 'dark'], businessMeaning: '分隔区域用的浅边框颜色', useWhen: '表格行线、卡片描边、输入框默认边框' },
  { tokenName: 'action-primary-bg', tokenType: 'color', semanticGroup: 'action', modeSupport: ['light', 'dark'], businessMeaning: '主按钮的品牌底色，引导用户点最重要的操作', useWhen: '页面主操作按钮背景，不用于大面积装饰' },
  { tokenName: 'action-danger-bg', tokenType: 'color', semanticGroup: 'feedback', modeSupport: ['light', 'dark'], businessMeaning: '危险/删除操作警示色背景', useWhen: '删除、停用、不可逆危险操作按钮' },
  { tokenName: 'focus-ring', tokenType: 'color', semanticGroup: 'feedback', modeSupport: ['light', 'dark'], businessMeaning: '键盘 Tab 聚焦时的高亮外圈色，保障无障碍可用', useWhen: '所有可交互控件 focus-visible 状态' },
  { tokenName: 'space-control-inline', tokenType: 'dimension', semanticGroup: 'spacing', modeSupport: ['light', 'dark'], businessMeaning: '控件内部文字左右的留白尺寸', useWhen: '按钮、输入框、下拉框内边距' },
  { tokenName: 'radius-control', tokenType: 'dimension', semanticGroup: 'radius', modeSupport: ['light', 'dark'], businessMeaning: '输入框和按钮的标准圆角大小', useWhen: '基础表单控件圆角' },
  { tokenName: 'font-body-size', tokenType: 'dimension', semanticGroup: 'typography', modeSupport: ['light', 'dark'], businessMeaning: '界面正文字号（紧凑型信息密度基准）', useWhen: '表格、表单、导航等高频信息界面正文' },
  { tokenName: 'motion-fast', tokenType: 'duration', semanticGroup: 'motion', modeSupport: ['light', 'dark'], businessMeaning: '悬停、展开收起等微交互的标准时长', useWhen: 'hover、淡入淡出、展开折叠过渡' },
];

const optStr = { type: 'string' as const };
const optBool = { type: 'boolean' as const };
const sizeEnum = { type: 'string' as const, enum: ['sm', 'md', 'lg'] };

export const COMPONENT_SPECS: readonly ComponentSpec[] = [
  {
    componentId: 'button', title: '按钮', category: 'action-input',
    propsSchema: {
      type: 'object',
      properties: {
        label: optStr, variant: { type: 'string', enum: ['solid', 'plain', 'text'] },
        tone: { type: 'string', enum: ['brand', 'danger', 'success', 'warning', 'info'] },
        size: sizeEnum, type: { type: 'string', enum: ['button', 'submit', 'reset'] },
        disabled: optBool, loading: optBool, icon: optStr,
        iconPosition: { type: 'string', enum: ['start', 'end'] }, href: optStr, 'aria-label': optStr,
      },
    },
    events: [{ name: 'onClick', payloadSchema: { type: 'object', required: ['source'], properties: { id: optStr, source: { type: 'string' } } }, description: '用户点击或键盘触发按钮时派发' }],
    states: ['default', 'hover', 'pressed', 'focus-visible', 'disabled', 'loading'],
    aria: { patternName: 'APG Button', role: 'button', requiredAttributes: ['type'], keyboardInteractions: ['Enter', 'Space'] },
    parts: ['root', 'icon', 'label', 'spinner'],
    tokenDependencies: ['action-primary-bg', 'action-danger-bg', 'radius-control', 'space-control-inline', 'motion-fast', 'focus-ring'],
    businessMeaning: '让用户触发一个动作（保存、提交、删除、跳转）的入口',
    useWhen: '触发动作或执行提交；页面主行动按钮用 solid，次要动作用 plain/text',
    avoidWhen: '纯页面内位置切换优先用导航链接；不要用按钮堆叠代替菜单收纳低频动作',
  },
  {
    componentId: 'input', title: '文本输入框', category: 'form-control',
    propsSchema: {
      type: 'object',
      properties: {
        value: optStr, defaultValue: optStr,
        type: { type: 'string', enum: ['text', 'password', 'email', 'number', 'search', 'tel', 'url'] },
        placeholder: optStr, disabled: optBool, readOnly: optBool, required: optBool, invalid: optBool,
        label: optStr, name: optStr, size: sizeEnum, maxLength: { type: 'number', minimum: 1 }, 'aria-label': optStr,
      },
    },
    events: [{ name: 'onChange', payloadSchema: { type: 'object', required: ['value'], properties: { value: { type: 'string' } } }, description: '输入内容变化时给出最新字符串值' }],
    states: ['empty', 'filled', 'focused', 'invalid', 'disabled', 'readonly'],
    aria: { patternName: 'APG Textbox', role: 'textbox', requiredAttributes: [], keyboardInteractions: [] },
    parts: ['root', 'label', 'control', 'hint', 'error-message'],
    tokenDependencies: ['surface-base', 'text-primary', 'border-subtle', 'radius-control', 'focus-ring'],
    businessMeaning: '让用户录入一行文字、数字、密码或联系方式',
    useWhen: '短文本与单值录入；长段文字需扩展为 textarea 变体',
    avoidWhen: '固定选项二选一用 switch 或 checkbox；固定候选枚举用 select',
  },
  {
    componentId: 'checkbox', title: '复选框', category: 'form-control',
    propsSchema: {
      type: 'object',
      properties: {
        checked: optBool, indeterminate: optBool, disabled: optBool, invalid: optBool,
        label: optStr, name: optStr, value: optStr, required: optBool, 'aria-label': optStr,
      },
    },
    events: [{ name: 'onChange', payloadSchema: { type: 'object', required: ['checked'], properties: { checked: optBool } }, description: '勾选状态切换后的布尔值' }],
    states: ['unchecked', 'checked', 'indeterminate', 'disabled', 'focus-visible'],
    aria: { patternName: 'APG Checkbox', role: 'checkbox', requiredAttributes: ['aria-checked'], keyboardInteractions: ['Space'] },
    parts: ['root', 'control', 'indicator', 'label'],
    tokenDependencies: ['action-primary-bg', 'border-subtle', 'focus-ring'],
    businessMeaning: '在多选项里勾选一个或多个，也可用于全选列表的半选状态',
    useWhen: '多选列表、表单条款同意；半选（indeterminate）用于父级部分选中',
    avoidWhen: '只有两个互斥值且需立即切换开关用 switch',
  },
  {
    componentId: 'switch', title: '开关', category: 'form-control',
    propsSchema: {
      type: 'object',
      properties: { checked: optBool, disabled: optBool, label: optStr, size: sizeEnum, name: optStr, required: optBool },
    },
    events: [{ name: 'onChange', payloadSchema: { type: 'object', required: ['checked'], properties: { checked: optBool } }, description: '开关切换后的布尔状态' }],
    states: ['on', 'off', 'disabled', 'focus-visible'],
    aria: { patternName: 'APG Switch', role: 'switch', requiredAttributes: ['aria-checked'], keyboardInteractions: ['Space'] },
    parts: ['root', 'track', 'thumb', 'label'],
    tokenDependencies: ['action-primary-bg', 'surface-elevated', 'focus-ring'],
    businessMeaning: '立即开启或关闭某项功能（如消息通知开关），切换即刻生效',
    useWhen: '即时生效的二元设置项',
    avoidWhen: '需要点“保存”才一起提交的表单勾选优先 checkbox',
  },
  {
    componentId: 'select', title: '下拉选择', category: 'form-control',
    propsSchema: {
      type: 'object',
      properties: {
        options: { type: 'array', minItems: 1, items: { type: 'object', required: ['value', 'label'], properties: { value: { type: ['string', 'number'] }, label: { type: 'string' } } } },
        value: { type: ['string', 'number'] }, placeholder: optStr, size: sizeEnum,
        open: optBool, disabled: optBool, invalid: optBool, name: optStr, label: optStr,
      },
      required: ['options'],
    },
    events: [
      { name: 'onChange', payloadSchema: { type: 'object', required: ['value'], properties: { value: { type: ['string', 'number'] } } }, description: '选中值变化' },
      { name: 'onOpenChange', payloadSchema: { type: 'object', required: ['open'], properties: { open: optBool } }, description: '下拉展开或收起' },
    ],
    states: ['closed', 'open', 'selected', 'invalid', 'disabled', 'focus-visible'],
    aria: { patternName: 'APG Combobox (Listbox Popup)', role: 'combobox', requiredAttributes: ['aria-expanded', 'aria-controls', 'aria-haspopup'], keyboardInteractions: ['ArrowDown', 'ArrowUp', 'Enter', 'Escape', 'Home', 'End'] },
    parts: ['root', 'label', 'trigger', 'listbox', 'option'],
    tokenDependencies: ['surface-elevated', 'text-primary', 'border-subtle', 'radius-control'],
    businessMeaning: '从一组固定候选里挑一个值（如省份、状态、规格单位）',
    useWhen: '候选超过 5 项或需要节省空间时下拉选择；少量选项可用分段控件',
    avoidWhen: '多选场景应使用多选下拉或 checkbox 组',
  },
  {
    componentId: 'cascade-dropdown', title: '级联下拉', category: 'navigation',
    propsSchema: {
      type: 'object',
      required: ['dropdownKey', 'ariaLabel', 'levels', 'browse', 'open'],
      properties: {
        dropdownKey: { type: 'string', minLength: 1, description: '组件稳定标识（React key 保留字的公开别名，映射数据 key）' },
        levels: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'ariaLabel', 'options'], properties: { id: { type: 'string' }, ariaLabel: optStr, options: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'label'], properties: { id: { type: 'string' }, label: { type: 'string' } } } } } } },
        ariaLabel: optStr, browse: { type: 'array', items: { type: 'string' } }, open: { type: 'array', items: { type: 'string' } }, level: { type: 'integer' },
      },
    },
    events: [{ name: 'onSelect', payloadSchema: { type: 'object', required: ['path'], properties: { value: optStr, path: { type: 'array', items: { type: 'string' } } } }, description: '选中某级路径节点' }],
    states: ['closed', 'open', 'parent-hover', 'leaf-selected'],
    aria: { patternName: 'APG Menu and Menubar (Submenu)', role: 'menu', requiredAttributes: ['aria-haspopup'], keyboardInteractions: ['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp', 'Escape'] },
    parts: ['root', 'trigger', 'menu', 'submenu', 'menuitem'],
    tokenDependencies: ['surface-elevated', 'text-primary', 'motion-fast'],
    businessMeaning: '在层级很深的分类树里逐级挑出目标（如省→市→区、大类→小类）',
    useWhen: '层级明确且只需选末级或某一级节点的快速浮层选择',
    avoidWhen: '层级很多且需频繁跨分支切换导航时优先用 cascade-nav',
  },
  {
    componentId: 'cascade-nav', title: '级联导航', category: 'navigation',
    propsSchema: {
      type: 'object',
      required: ['levels'],
      properties: { levels: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'action'], properties: { id: { type: 'string' }, ariaLabel: optStr, action: { type: 'string', enum: ['browse', 'open'] } } } } },
    },
    events: [{ name: 'onSelect', payloadSchema: { type: 'object', required: ['path'], properties: { path: { type: 'array', items: { type: 'string' } } } }, description: '选中导航路径变化' }],
    states: ['level-1-active', 'branch-expanded', 'leaf-active'],
    aria: { patternName: 'APG Navigation Landmark + Tree/Listbox', role: 'navigation', requiredAttributes: ['aria-label'], keyboardInteractions: ['ArrowDown', 'ArrowUp', 'Enter'] },
    parts: ['columns', 'column', 'item', 'active-indicator'],
    tokenDependencies: ['surface-base', 'surface-elevated', 'action-primary-bg', 'text-primary'],
    businessMeaning: '把多层目录并排展开成多列导航，方便在复杂系统里快速找功能',
    useWhen: '侧边栏功能层级深、需要一眼看清各层兄弟项',
    avoidWhen: '普通页面内的位置跳转不需要多列导航',
  },
  {
    componentId: 'dialog', title: '对话框', category: 'overlay-feedback',
    propsSchema: {
      type: 'object',
      required: ['open', 'title'],
      properties: { open: { type: 'boolean' }, title: { type: 'string', minLength: 1 }, modal: optBool, closeOnOverlayClick: optBool, closeOnEscape: optBool },
    },
    events: [{ name: 'onOpenChange', payloadSchema: { type: 'object', required: ['open'], properties: { open: optBool } }, description: '弹窗关闭请求' }],
    states: ['open', 'closed', 'confirming'],
    aria: { patternName: 'APG Dialog (Modal)', role: 'dialog', requiredAttributes: ['aria-modal', 'aria-labelledby'], keyboardInteractions: ['Escape', 'Tab (focus trap)'] },
    parts: ['backdrop', 'dialog', 'header', 'body', 'footer'],
    tokenDependencies: ['surface-elevated', 'border-subtle', 'motion-fast'],
    businessMeaning: '在当前页面上方弹出的聚焦窗口，用来确认重要操作或填写少量内容',
    useWhen: '删除二次确认、简短补充表单；长流程应跳独立页面',
    avoidWhen: '不可随便打断用户的普通提示用 toast，不要滥用弹窗',
  },
  {
    componentId: 'tabs', title: '标签页', category: 'navigation',
    propsSchema: {
      type: 'object',
      required: ['tabsKey', 'items', 'ariaLabel'],
      properties: {
        tabsKey: { type: 'string', minLength: 1, description: '标签组稳定标识（TabsProps.key 的宿主别名）' },
        items: { type: 'array', minItems: 1, items: { type: 'object', required: ['id', 'label'], properties: { id: { type: 'string' }, label: { type: 'string' } } } },
        value: optStr, ariaLabel: { type: 'string', minLength: 1 }, level: { type: 'string', enum: ['primary', 'secondary'] }, inline: optBool,
      },
    },
    events: [{ name: 'onChange', payloadSchema: { type: 'object', required: ['activeId'], properties: { activeId: { type: 'string' } } }, description: '激活标签变化' }],
    states: ['active', 'inactive', 'focus-visible', 'disabled'],
    aria: { patternName: 'APG Tabs', role: 'tablist', requiredAttributes: ['aria-orientation'], keyboardInteractions: ['ArrowLeft', 'ArrowRight', 'Home', 'End'] },
    parts: ['tablist', 'tab', 'tabpanel'],
    tokenDependencies: ['text-primary', 'action-primary-bg', 'border-subtle', 'motion-fast'],
    businessMeaning: '把同一层级的内容分成几个并列标签，点标签切换查看',
    useWhen: '同一上下文下 2～8 个互不嵌套的并列视图',
    avoidWhen: '跨步骤先后流程（用步骤条）或多级目录（用导航树）',
  },
  {
    componentId: 'toast', title: '轻提示', category: 'overlay-feedback',
    propsSchema: {
      type: 'object',
      properties: { tone: { type: 'string', enum: ['brand', 'success', 'warning', 'danger', 'info'] }, title: optStr, open: optBool, dismissible: optBool, icon: optStr, id: optStr, children: { type: 'string', description: '轻提示正文（绑定从 children 读取后传给无头 Toast 第二参数 content）' } },
    },
    events: [{ name: 'onDismiss', payloadSchema: { type: 'object', properties: {} }, description: '轻提示消失或被关闭' }],
    states: ['entering', 'visible', 'leaving'],
    aria: { patternName: 'APG Status / Alert Live Region', role: 'status', requiredAttributes: ['aria-live'], keyboardInteractions: [] },
    parts: ['root', 'icon', 'message', 'close-button'],
    tokenDependencies: ['surface-elevated', 'text-primary', 'motion-fast'],
    businessMeaning: '不打断用户操作的轻量结果反馈（如“保存成功”），几秒后自动消失',
    useWhen: '成功保存、后台同步完成等无需用户决策的通知',
    avoidWhen: '需要用户确认或存在不可逆风险时必须用 dialog',
  },
  {
    componentId: 'table', title: '数据表格', category: 'data-display',
    propsSchema: {
      type: 'object',
      required: ['columns', 'rows'],
      properties: {
        columns: { type: 'array', items: { type: 'object', required: ['field'], properties: { field: { type: 'string' }, headerName: { type: 'string' }, sortable: optBool } } },
        rows: { type: 'array', items: { type: 'object' } },
        variant: { type: 'string', enum: ['default', 'bordered', 'striped'] },
        density: { type: 'string', enum: ['compact', 'standard', 'comfortable'] },
        loading: optBool, emptyText: optStr,
      },
    },
    events: [
      { name: 'onSortChange', payloadSchema: { type: 'object', required: ['field', 'dir'], properties: { field: { type: 'string' }, dir: { type: 'string', enum: ['asc', 'desc'] } } }, description: '排序变化' },
      { name: 'onSelectionChange', payloadSchema: { type: 'object', required: ['selectedKeys'], properties: { selectedKeys: { type: 'array', items: { type: 'string' } } } }, description: '行选中变化' },
    ],
    states: ['loading', 'empty', 'ready', 'error', 'selected'],
    aria: { patternName: 'APG Grid (Data Grid)', role: 'grid', requiredAttributes: ['aria-rowcount', 'aria-colcount'], keyboardInteractions: ['ArrowUp', 'ArrowDown', 'Space', 'Enter'] },
    parts: ['table', 'thead', 'tbody', 'row', 'cell', 'pagination'],
    tokenDependencies: ['surface-base', 'surface-elevated', 'border-subtle', 'font-body-size', 'text-primary'],
    businessMeaning: '把大量结构化记录按行列整齐摆出来，支持排序、筛选、分页和勾选',
    useWhen: '订单、商品、客户等列表数据对比与批量操作',
    avoidWhen: '单条对象字段展示用描述列表；手机上超宽表格需配合卡片折叠策略',
  },
];

export const THEME_SPECS: readonly ThemeSpec[] = [
  {
    themeId: 'brand-theme', supportedModes: ['light', 'dark'],
    coveredTokenGroups: ['surface', 'text', 'border', 'action', 'feedback', 'spacing', 'radius', 'typography', 'motion'],
    businessMeaning: '一套完整品牌主题：把颜色、字号、圆角等令牌统一打包，支持浅色与深色模式一键切换',
    useWhen: '所有面向最终客户的应用必须使用完整主题包，不允许组件内写死裸色值',
  },
];

const SLOT_META: Record<string, { kinds: readonly string[]; biz: string; use: string }> = {
  'project-switcher': { kinds: ['select', 'dropdown'], biz: '多项目用户切换当前工作项目的入口', use: '平台有多租户/多项目时放左上角全局位置' },
  'brand': { kinds: ['brand-mark'], biz: '产品名字与 Logo，让人一眼知道在哪个产品里', use: '外壳左上角或顶栏最左端，全平台固定' },
  'notifications': { kinds: ['button', 'badge'], biz: '系统通知与消息提醒入口', use: '顶栏右侧用户菜单附近' },
  'user-menu': { kinds: ['menu', 'button'], biz: '当前登录人头像菜单（个人信息、退出登录）', use: '顶栏最右侧，所有页面可见' },
  'overlay': { kinds: ['dialog', 'toast'], biz: '弹窗与全局轻提示的挂载位置', use: '每个外壳必须预留，避免弹窗被局部容器裁剪' },
  'primary-nav': { kinds: ['cascade-nav', 'menu'], biz: '整个应用的主功能目录导航', use: '侧边栏或顶栏主导航，承载核心业务模块入口' },
  'topbar': { kinds: ['toolbar'], biz: '当前页面顶部的工具栏与全局动作区', use: '放搜索、全局新建、帮助等页面级工具' },
  'tabs': { kinds: ['tabs'], biz: '多任务页面标签切换栏', use: '桌面端多页并行办公场景' },
  'page-header': { kinds: ['page-header'], biz: '页面标题、面包屑与当前页主操作按钮', use: '每个内容页最上方，说明“我在哪、能做什么”' },
  'main': { kinds: ['page-template'], biz: '页面核心工作区（表格、表单、看板都放这里）', use: '承载唯一页面主内容，避免多重嵌套滚动' },
  'detail-panel': { kinds: ['panel', 'drawer'], biz: '查看某条记录详情或编辑的侧边面板区', use: '列表页选中一行后右侧展开详情，不打断浏览上下文' },
  'footer': { kinds: ['status-bar'], biz: '底部状态与辅助信息区（版本、连接状态）', use: '桌面工作台显示后台同步/运行状态时' },
};

export const SLOT_SPECS: readonly SlotSpec[] = SHELL_SLOT_DEFINITIONS.map((slot) => {
  const meta = SLOT_META[slot.id] ?? { kinds: ['component'], biz: slot.description, use: slot.description };
  return {
    slotId: slot.id,
    group: slot.group,
    baseline: slot.baseline,
    order: slot.order,
    allowedContentKinds: meta.kinds,
    businessMeaning: meta.biz,
    useWhen: meta.use,
  };
});

export const SHELL_SPECS: readonly ShellSpec[] = [
  {
    shellId: 'console-shell',
    layoutParadigm: 'sidebar-console',
    slotIds: ['brand', 'project-switcher', 'primary-nav', 'topbar', 'tabs', 'page-header', 'main', 'detail-panel', 'notifications', 'user-menu', 'overlay', 'footer'],
    responsiveStrategy: '桌面端左侧固定/可折叠侧边导航 + 右侧主工作区；窄屏/移动端侧边栏收纳为抽屉导航',
    businessMeaning: '功能很多的企业软件标准骨架：左边点菜单、右边干活（如 ERP、后台管理）',
    useWhen: '功能模块多、导航层级深、需要频繁在多个功能间切换的业务系统',
  },
  {
    shellId: 'topnav-shell',
    layoutParadigm: 'top-navigation',
    slotIds: ['brand', 'primary-nav', 'notifications', 'user-menu', 'page-header', 'main', 'overlay', 'footer'],
    responsiveStrategy: '宽屏顶部横向导航；窄屏折叠为汉堡菜单',
    businessMeaning: '顶部一条横向菜单的网站骨架，适合内容展示或功能较少的应用',
    useWhen: '面向外部访客的内容站、营销官网或模块少（≤7 个）的轻量应用',
  },
];

export const SHELL_EMBEDDING_SPECS: readonly ShellEmbeddingSpec[] = [
  { embeddingId: 'native', isolationLevel: 'shared-dom', businessMeaning: '外壳直接跑在当前页面 DOM 里，与宿主共用文档', useWhen: '统一应用主壳与可信的第一方业务页面' },
  { embeddingId: 'web-component', isolationLevel: 'shadow-dom', businessMeaning: '外壳封装成浏览器自定义元素，样式与外部互相隔离', useWhen: '嵌入到第三方网站或非平台技术栈宿主中' },
  { embeddingId: 'iframe', isolationLevel: 'sandboxed-browsing-context', businessMeaning: '用独立浏览器沙箱窗口嵌入，隔离最强但通信成本最高', useWhen: '不可信的外部插件页面或强安全隔离预览环境' },
];

const ALL_UI_STATES = ['loading', 'empty', 'error', 'ready'] as const;

export const PAGE_TEMPLATE_SPECS: readonly PageTemplateSpec[] = [
  {
    templateId: 'list-page', pagePurpose: '浏览、筛选并批量处理同类业务记录（如客户列表、订单列表）',
    requiredSlotIds: ['page-header', 'main'], requiredUiStates: ALL_UI_STATES,
    businessMeaning: '最经典的“查列表”页面：上面筛选条件、中间表格、下面分页',
    useWhen: '需要查看多条同类数据并搜索/排序/导出时',
  },
  {
    templateId: 'detail-page', pagePurpose: '完整查看一条业务记录的字段、关联信息与操作历史',
    requiredSlotIds: ['page-header', 'main', 'detail-panel'], requiredUiStates: ALL_UI_STATES,
    businessMeaning: '点开一条客户或订单后看到它的全部详情页',
    useWhen: '字段较多或包含关联记录、操作日志，单卡片塞不下时',
  },
  {
    templateId: 'form-page', pagePurpose: '新建或编辑一条业务记录，含分组字段、校验与提交反馈',
    requiredSlotIds: ['page-header', 'main'], requiredUiStates: ALL_UI_STATES,
    businessMeaning: '录入或修改资料的表单页，填错有明确提示、保存有结果反馈',
    useWhen: '字段超过 8 个或需要分组分步录入时',
  },
  {
    templateId: 'dashboard-page', pagePurpose: '一屏看懂核心业务指标趋势与异常分布',
    requiredSlotIds: ['page-header', 'main'], requiredUiStates: ALL_UI_STATES,
    businessMeaning: '经营看板/驾驶舱：上面几个关键数字卡片，下面趋势图和排行榜',
    useWhen: '管理者需要快速掌握总体经营状况与异常预警时',
  },
];

export const RENDER_FRAMEWORK_SPECS: readonly RenderFrameworkSpec[] = [
  {
    frameworkId: 'react', componentModel: '函数组件 + Hooks 状态模型', reactivityModel: 'virtual-dom-diff',
    supportsServerRendering: true, supportsPartialHydration: false,
    businessMeaning: 'React 组件生态：用组件函数和状态钩子拼界面的主流前端框架',
    useWhen: '平台默认绑定框架，生态与工具链最成熟，适合全栈与大型业务应用',
  },
  {
    frameworkId: 'vue', componentModel: 'SFC / Composition API 响应式组件模型', reactivityModel: 'fine-grained-signals',
    supportsServerRendering: true, supportsPartialHydration: false,
    businessMeaning: 'Vue 组件生态：基于响应式数据劫持自动更新视图的主流前端框架',
    useWhen: '团队偏好 Vue 模板语法或已有 Vue 生态组件资产时选择',
  },
];

function componentRef(id: string): ModelRef { return modelRef('frontend', 'Component', id); }
function tokenRef(id: string): ModelRef { return modelRef('frontend', 'DesignToken', id); }
function slotRef(id: string): ModelRef { return modelRef('frontend', 'ShellSlot', id); }

/** 前端规范层（PIM）模型片段：纯内存定义 + 同层规范边（组件 requires 令牌、外壳 composes 槽位、模板 requires 槽位）。 */
export function loadFrontendSpecificationFragment(): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  for (const t of DESIGN_TOKEN_SPECS) {
    nodes.push(specNode({
      ref: tokenRef(t.tokenName), label: `语义令牌 · ${t.tokenName}`, summary: `${t.tokenType} 类型令牌（${t.semanticGroup} 族）`,
      businessMeaning: t.businessMeaning, useWhen: t.useWhen,
      source: { path: SPEC_FILE, selector: `DesignToken:${t.tokenName}` },
    }, t));
  }

  for (const c of COMPONENT_SPECS) {
    nodes.push(specNode({
      ref: componentRef(c.componentId), label: `组件规范 · ${c.title}`, summary: `${c.aria.patternName} 契约（${c.states.length} 状态 / ${c.events.length} 事件）`,
      businessMeaning: c.businessMeaning, useWhen: `${c.useWhen}；不适用：${c.avoidWhen}`,
      source: { path: SPEC_FILE, selector: `Component:${c.componentId}` },
    }, c));
    for (const tokenName of c.tokenDependencies) {
      edges.push(modelEdge(componentRef(c.componentId), 'requires', tokenRef(tokenName)));
    }
  }

  for (const th of THEME_SPECS) {
    nodes.push(specNode({
      ref: modelRef('frontend', 'Theme', th.themeId), label: `主题规范 · ${th.themeId}`, summary: `支持 ${th.supportedModes.join('/')} 的品牌主题契约`,
      businessMeaning: th.businessMeaning, useWhen: th.useWhen,
      source: { path: SPEC_FILE, selector: `Theme:${th.themeId}` },
    }, th));
  }

  for (const s of SLOT_SPECS) {
    nodes.push(specNode({
      ref: slotRef(s.slotId), label: `槽位规范 · ${s.slotId}`, summary: `${s.group} 组语义槽位${s.baseline ? '（底线必备）' : ''}`,
      businessMeaning: s.businessMeaning, useWhen: s.useWhen,
      source: { path: 'platform/public/contracts/shell-slots/src/index.ts', selector: `ShellSlot:${s.slotId}` },
    }, s));
  }

  for (const sh of SHELL_SPECS) {
    nodes.push(specNode({
      ref: modelRef('frontend', 'Shell', sh.shellId), label: `外壳规范 · ${sh.layoutParadigm === 'sidebar-console' ? '侧边控制台壳' : '顶部导航壳'}`, summary: `${sh.slotIds.length} 个槽位的${sh.layoutParadigm}布局`,
      businessMeaning: sh.businessMeaning, useWhen: sh.useWhen,
      source: { path: SPEC_FILE, selector: `Shell:${sh.shellId}` },
    }, sh));
    for (const sid of sh.slotIds) edges.push(modelEdge(modelRef('frontend', 'Shell', sh.shellId), 'composes', slotRef(sid)));
  }

  for (const se of SHELL_EMBEDDING_SPECS) {
    nodes.push(specNode({
      ref: modelRef('frontend', 'ShellEmbedding', se.embeddingId), label: `壳嵌入规范 · ${se.embeddingId}`, summary: `隔离级别：${se.isolationLevel}`,
      businessMeaning: se.businessMeaning, useWhen: se.useWhen,
      source: { path: SPEC_FILE, selector: `ShellEmbedding:${se.embeddingId}` },
    }, se));
  }

  for (const pt of PAGE_TEMPLATE_SPECS) {
    nodes.push(specNode({
      ref: modelRef('frontend', 'PageTemplate', pt.templateId), label: `页面模板规范 · ${pt.templateId}`, summary: pt.pagePurpose,
      businessMeaning: pt.businessMeaning, useWhen: pt.useWhen,
      source: { path: SPEC_FILE, selector: `PageTemplate:${pt.templateId}` },
    }, pt));
    for (const sid of pt.requiredSlotIds) edges.push(modelEdge(modelRef('frontend', 'PageTemplate', pt.templateId), 'requires', slotRef(sid)));
  }

  for (const fw of RENDER_FRAMEWORK_SPECS) {
    nodes.push(specNode({
      ref: modelRef('frontend', 'RenderFramework', fw.frameworkId), label: `渲染框架规范 · ${fw.frameworkId.toUpperCase()}`, summary: fw.componentModel,
      businessMeaning: fw.businessMeaning, useWhen: fw.useWhen,
      source: { path: SPEC_FILE, selector: `RenderFramework:${fw.frameworkId}` },
    }, fw));
  }

  return { group: 'frontend', nodes, edges };
}
