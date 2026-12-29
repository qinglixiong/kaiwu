export interface VNode { tag: string; props?: Record<string, unknown>; children?: Array<VNode | string | number | null | undefined | false>; }
export type ListTemplateState = 'normal' | 'loading' | 'empty' | 'no-results' | 'error' | 'batch' | 'row-actions';
export type ListTemplateSlot = VNode | string | number | null | undefined | false | ReadonlyArray<VNode | string | number | null | undefined | false>;
export interface ListTemplateProps {
  /** 页面状态；loading/empty/no-results/error 由模板内置状态视图渲染，接收 stateTitle / stateDescription / stateAction 定制文案与动作。 */
  state?: ListTemplateState;
  /** 页头（标题、说明、页面操作）；由宿主以组件公开入口组合。 */
  header?: ListTemplateSlot;
  /** 搜索/筛选/视图切换工具条。 */
  toolbar?: ListTemplateSlot;
  /** 集合区（表格或卡片列表）；loading/empty/no-results/error 时不消费。 */
  collection?: ListTemplateSlot;
  /** 分页 / 批量操作条；batch 状态下在手机端固定底栏。 */
  footer?: ListTemplateSlot;
  stateTitle?: string;
  stateDescription?: string;
  stateAction?: ListTemplateSlot;
  id?: string;
  'aria-label'?: string;
  [dataOrAria: `data-${string}` | `aria-${string}`]: unknown;
}
export declare function ListTemplate(props?: ListTemplateProps): VNode;
export declare function renderToHtml(node: VNode | string, options?: { eventHandlers?: 'error' | 'omit'; allowRawText?: boolean }): string;
export declare const h: (tag: string, props?: Record<string, unknown>, children?: unknown) => VNode;
export declare function escapeHtml(value: unknown): string;
export declare const SERIALIZE_PROTOCOL: '01-html-serialize-v1';
export interface ReactListNodeApi {
  createElement(tag: unknown, props: Record<string, unknown> | null, ...children: unknown[]): unknown;
}
export declare function toReactListNode(React: ReactListNodeApi, node: unknown, key?: string | number): unknown;
export declare function createReactListTemplateBinding(React: ReactListNodeApi): (props?: ListTemplateProps) => unknown;
