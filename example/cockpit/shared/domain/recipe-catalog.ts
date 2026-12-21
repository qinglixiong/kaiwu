/**
 * 组合配方目录（组件中心「组合配方」维度的导航与说明事实源）。
 *
 * 配方不是基层组件，而是由基层组件拼成的常用区块（见 ui/recipes/README.md）。
 * 这里只登记用户视角的标题、说明、组成与分类；配方清单本身由
 * foundation/kernel/design/catalog.json 的 recipes 生成物校验，不许漏项或多项。
 */

import type { ModulePageDeclaration } from '@kernel/domain/module.ts'
import { DESIGN_ASSETS_BASE } from './component-groups.ts'

export type RecipeCategoryId = 'list' | 'action' | 'skeleton'

export interface RecipeCategoryDef {
  id: RecipeCategoryId
  title: string
  blurb: string
}

export interface RecipeDef {
  /** 与 recipes/<name>.tsx 文件名一致 */
  name: string
  title: string
  category: RecipeCategoryId
  summary: string
  useCases: string[]
  /** 组成它的基层组件 / 结构件（用户一眼看懂怎么拼） */
  composition: string[]
  note: string
}

export const RECIPE_CATEGORIES: RecipeCategoryDef[] = [
  { id: 'list', title: '列表与数据', blurb: '表格、编辑、筛选与视图设置：列表页最常用的组合。' },
  { id: 'action', title: '表单与操作', blurb: '弹层、批量动作与命令入口：从发起操作到提交反馈。' },
  { id: 'skeleton', title: '页面骨架', blurb: '页头、分区、网格、指标与整页装配。' },
]

export const RECIPES: RecipeDef[] = [
  {
    name: 'ManagedTable',
    title: '表格列表页',
    category: 'list',
    summary: '由工具条、筛选面板、生效条件条、视图设置、表格与分页拼成的列表页表壳；搜索、筛选、视图、导出、勾选与行操作一次配齐。',
    useCases: ['列表页标准形态', '带筛选与视图的业务台账', '导入导出 CSV'],
    composition: ['Toolbar', 'FilterPanel', 'FacetBar', 'ViewSettingsPanel', 'Table', 'Pagination'],
    note: '列、筛选和视图都走声明；表格保持单行不换行、超长省略浮层与横向滚动。',
  },
  {
    name: 'EditableTable',
    title: '可编辑表格',
    category: 'list',
    summary: '把格内编辑叠在展示表格之上的独立能力：quick-edit 提交即生效，entry 连续录入进本地草稿后统一保存。',
    useCases: ['库存与价格快改', '批量连续录入', '敏感字段确认层'],
    composition: ['Table', 'Input', 'Dialog', 'Select', 'useCellGrid'],
    note: '录入场景不触发行详情；以展示为主的页面用纯 Table，不强制接入编辑。',
  },
  {
    name: 'FilterPanel',
    title: '筛选面板',
    category: 'list',
    summary: '表格工具栏的筛选收纳入口：字段声明成单选、多选、开关、文本、数值或日期条件，支持操作符与条件组。',
    useCases: ['多条件业务筛选', '选项搜索与实时计数', '全部满足或任一满足'],
    composition: ['Popover', 'Button', 'Input', 'Select', 'Switch', 'Icon'],
    note: '其余筛选一律声明成 FilterField 收进面板，不往工具栏堆控件。',
  },
  {
    name: 'FacetBar',
    title: '生效条件条',
    category: 'list',
    summary: '把已生效筛选条件摊成独立一行 chips，可逐项移除、多了横滚，不挤工具栏和数据区。',
    useCases: ['展示当前筛选', '逐个移除条件', '多选按值拆分'],
    composition: ['Button', 'Icon', 'activeFilterFacets'],
    note: '一行不换行；条目由字段声明和筛选值投影生成，不手写。',
  },
  {
    name: 'ViewSettingsPanel',
    title: '视图设置面板',
    category: 'list',
    summary: '工具栏右区「显示」弹层：行高切换、字段搜索与显隐、拖拽排序、列宽档与左右固定。',
    useCases: ['自定义列显示', '调整列顺序与固定', '切换紧凑或舒适行高'],
    composition: ['Popover', 'Input', 'Checkbox', 'Button', 'Icon'],
    note: '设置按当前视图临时生效；切换保存视图时载入该视图预设。',
  },
  {
    name: 'ImportCsvDialog',
    title: 'CSV 导入预览',
    category: 'list',
    summary: '表格导入 CSV 的统一弹层：按业务列声明映射表头、解析与校验，预览有效行与错误行，只提交有效行。',
    useCases: ['台账批量导入', '导入前校验与错误行定位', '跳过错误行只导入有效数据'],
    composition: ['Dialog', 'Table', 'Badge', 'Checkbox', 'Button', 'planCsvImport'],
    note: '错误行按 CSV 原始行号展示；未声明列规则时回退原始矩阵预览兼容旧导入。',
  },
  {
    name: 'ExportJobDialog',
    title: '异步导出任务弹层',
    category: 'action',
    summary: '服务端大导出的任务反馈弹层：展示排队、导出中进度、完成/失败/取消，提供取消任务、重试与下载 CSV。',
    useCases: ['大结果集异步 CSV 导出', '导出任务进度与取消', '失败重试与完成下载'],
    composition: ['Dialog', 'Badge', 'progress', 'Button', 'TableExportJob'],
    note: '表壳声明 exportCsv.async 后自动驱动；任务响应先经 normalizeExportJob 清洗。',
  },
  {
    name: 'FormDialog',
    title: '表单弹层',
    category: 'action',
    summary: '列表页新增与编辑的统一弹层：Dialog 承载行为，字段网格组合 Field 与输入件，提交和取消固定在页脚。',
    useCases: ['列表新增记录', '编辑详情字段', '表单错误就地反馈'],
    composition: ['Dialog', 'Field', 'Stack', 'Button'],
    note: '表单不进列表摘要或表头；焦点圈养与 Escape 归 Dialog 引擎。',
  },
  {
    name: 'Confirm',
    title: '确认对话框',
    category: 'action',
    summary: '普通或危险动作的二次确认：Dialog 组合说明与确认、取消按钮，支持加载态与危险语气。',
    useCases: ['删除与归档确认', '不可恢复操作', '危险动作二次确认'],
    composition: ['Dialog', 'Button', 'Text'],
    note: '只承载确认与结果反馈；复杂表单改用 FormDialog。',
  },
  {
    name: 'QuickCreateRow',
    title: '快速新建行',
    category: 'action',
    summary: '放进表格页脚的快录行：一行输入多个字段，回车提交，成功后清空，错误就地显示。',
    useCases: ['连续补录明细', '轻量新增记录', '键盘快速录入'],
    composition: ['Input', 'Select', 'Button'],
    note: '渲染进 Table 的 footer 槽，业务提交由调用方 onSubmit 接线。',
  },
  {
    name: 'BatchBar',
    title: '批量操作条',
    category: 'action',
    summary: '勾选后出现的批量动作条：显示已选数量、动作插槽与清除选择入口。',
    useCases: ['批量删除与导出', '勾选后的批量状态', '清除已选'],
    composition: ['Surface', 'Badge', 'Button', 'Text'],
    note: '选中数为 0 时不渲染；动作由业务插槽给。',
  },
  {
    name: 'Approval',
    title: '审批卡',
    category: 'action',
    summary: '展示一条待审批事项：申请人、详情、状态徽标与通过、驳回动作。',
    useCases: ['审批流列表', '待办处理', '审批结果回显'],
    composition: ['Surface', 'Badge', 'Button', 'Text', 'Stack'],
    note: '状态到语气映射是业务语义插槽；非待审批状态不显示动作。',
  },
  {
    name: 'CommandPalette',
    title: '命令面板',
    category: 'action',
    summary: '全局命令与搜索入口：Dialog 里组合输入框与过滤列表，支持关键词搜索与空态提示。',
    useCases: ['全局跳转', '快捷命令', '搜索选择'],
    composition: ['Dialog', 'Input', 'Empty', 'Icon'],
    note: '搜索过滤是纯计算；焦点圈养与 Escape 归 Dialog 引擎。',
  },
  {
    name: 'EntityPage',
    title: '实体列表页',
    category: 'skeleton',
    summary: '配置驱动的整页装配：列表、新建与编辑弹层、行操作、删除确认，权限只降不藏。',
    useCases: ['标准增删改查页面', '声明式列表与表单', '权限控制动作'],
    composition: ['ListPage', 'ManagedTable', 'FormDialog', 'Confirm', 'Button'],
    note: '产品事实集中在 EntityPageSpec，业务读写由页面接线。',
  },
  {
    name: 'PageShell',
    title: '页面外壳',
    category: 'skeleton',
    summary: '页面骨架：统一页头、说明、右侧动作与内容内边距，页面不再手拼滚动容器。',
    useCases: ['每个业务页面', '统一页头与主操作', '内容区滚动容器'],
    composition: ['section.hs-page', '页头与动作槽', '内容区'],
    note: '页面模板 ListPage 与 FormPage 都以它为骨架。',
  },
  {
    name: 'Section',
    title: '内容分区',
    category: 'skeleton',
    summary: '页面内面板级内容区块：标题、说明、动作槽与主体内容一体呈现。',
    useCases: ['分组信息', '表单与详情分区', '带动作的区块'],
    composition: ['Surface 面板', '标题与说明槽', '动作槽'],
    note: '只做区块组织，不承载业务字段。',
  },
  {
    name: 'Grid',
    title: '网格',
    category: 'skeleton',
    summary: '受控列数的布局网格：2、3、4 列或自动列，断点在样式内收档。',
    useCases: ['指标卡横排', '表单与卡片分区', '响应式布局'],
    composition: ['CSS Grid', '断点收档'],
    note: '列数按产品意图显式选择，不随宽度自动换布局。',
  },
  {
    name: 'Stat',
    title: '指标卡',
    category: 'skeleton',
    summary: '标签加数值的指标卡，基于表面面板，适合列表页顶部汇总信息。',
    useCases: ['数量与金额汇总', '列表页摘要', '仪表盘指标'],
    composition: ['Surface', 'Text', 'Stack'],
    note: '只展示单个指标；多个指标配合 Grid 排列。',
  },
]

export const RECIPE_GROUP = {
  id: 'recipes',
  title: '组合配方',
  icon: 'layers',
  blurb: '由基层组件拼成的常用区块：表格、筛选、表单弹层与页面骨架，先看真实长相，再接入页面。',
  items: RECIPES.map((recipe) => ({ name: recipe.name, title: recipe.title })),
} as const

export function recipeById(name: string | undefined): RecipeDef | undefined {
  return RECIPES.find((recipe) => recipe.name === name)
}

export function recipesByCategory(category: RecipeCategoryId): RecipeDef[] {
  return RECIPES.filter((recipe) => recipe.category === category)
}

export function recipeCategoryOf(recipe: RecipeDef): RecipeCategoryDef {
  return RECIPE_CATEGORIES.find((category) => category.id === recipe.category) ?? RECIPE_CATEGORIES[0]!
}

export function recipeGroupPath(): string {
  return `${DESIGN_ASSETS_BASE}/${RECIPE_GROUP.id}`
}

export function recipePathOf(name: string): string {
  return `${recipeGroupPath()}/${name}`
}

export function recipeSourceOf(name: string): string {
  return `foundation/frontends/web/react/ui/recipes/${name}.tsx`
}

/** 配方分组页声明：children 指向每个配方详情，标签默认切换型（同组共用标签）。 */
export function recipeGroupPageOf(order: number): ModulePageDeclaration {
  return {
    title: RECIPE_GROUP.title,
    path: recipeGroupPath(),
    icon: RECIPE_GROUP.icon,
    order,
    match: 'prefix',
    children: RECIPES.map((recipe) => ({
      id: recipe.name,
      title: recipe.title,
      path: recipePathOf(recipe.name),
      children: [],
    })),
  }
}