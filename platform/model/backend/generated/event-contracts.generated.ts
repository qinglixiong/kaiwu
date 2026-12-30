/** 由平台事件契约规范模型自动生成（Schema-First），请勿手工编辑。
 * 重新生成命令：node platform/model/backend/scripts/generate-contract-types.ts
 */
/** project/created：领域事件：一个新软件项目被正式创建成功后广播，供索引、审计或初始化任务异步订阅 */
export type ProjectCreatedEventDetail = { readonly projectId: string; readonly name: string; readonly archetypeId: string; };

/** kw:navigate：外壳导航跳转事件：任意入口发出后由外壳控制器打开对应视图 */
export type ShellNavigateEventDetail = { readonly spec: string; readonly reuseActiveTab?: boolean; };

/** kw:overlay-close：浮层关闭事件：顶部或侧边外壳上的关闭按钮点击后通知控制器收起浮层 */
export type ShellOverlayCloseEventDetail = { readonly reason?: string; } & Record<string, unknown>;

/** kw:page-changed：页面已切换完成通知事件：控制器完成一次导航加载后对外广播最新路由 */
export type ShellPageChangedEventDetail = { readonly route: string; };

/** kw:tabs-close：关闭指定页签事件：外壳标签栏关闭按钮携带标签 id 通知控制器 */
export type ShellTabsCloseEventDetail = { readonly id: string; };

export interface EventDetailByTopic {
  readonly "project/created": ProjectCreatedEventDetail;
  readonly "kw:navigate": ShellNavigateEventDetail;
  readonly "kw:overlay-close": ShellOverlayCloseEventDetail;
  readonly "kw:page-changed": ShellPageChangedEventDetail;
  readonly "kw:tabs-close": ShellTabsCloseEventDetail;
}
