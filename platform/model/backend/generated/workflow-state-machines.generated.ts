/** 由平台工作流状态机规范模型自动生成（Schema-First），请勿手工编辑。
 * 重新生成命令：node platform/model/backend/scripts/generate-contract-types.ts
 */
/** 浮层触发三态机：下拉与浮层预览/钉住行为的状态规则：鼠标悬停只是预览，点击才钉住，关闭后回到初始态 */
export type OverlayTriggerFsmState = "closed" | "hover" | "pinned";
export type OverlayTriggerFsmEvent = "hover" | "open" | "click" | "dismiss";
export interface OverlayTriggerFsmTransition { readonly from: OverlayTriggerFsmState; readonly event: OverlayTriggerFsmEvent; readonly to: OverlayTriggerFsmState }
export const overlayTriggerFsmTransitions: readonly OverlayTriggerFsmTransition[] = [{"from":"closed","event":"hover","to":"hover"},{"from":"closed","event":"open","to":"pinned"},{"from":"hover","event":"click","to":"pinned"},{"from":"hover","event":"dismiss","to":"closed"},{"from":"pinned","event":"dismiss","to":"closed"}];
export function nextStateForOverlayTriggerFsm(from: OverlayTriggerFsmState, event: OverlayTriggerFsmEvent): OverlayTriggerFsmState {
  switch (from) {
    case "closed":
      switch (event) {
        case "hover": return "hover";
        case "open": return "pinned";
      }
      break;
    case "hover":
      switch (event) {
        case "click": return "pinned";
        case "dismiss": return "closed";
      }
      break;
    case "pinned":
      switch (event) {
        case "dismiss": return "closed";
      }
      break;
  }
  throw new Error('非法状态迁移: ' + from + ' --' + event + '-->');
}

/** 项目发布工作流：一个软件从草案、规划、批准、构建到正式发布的业务生命周期，未经批准不能直接构建，失败后修复可重试 */
export type ProjectReleaseWorkflowState = "draft" | "planned" | "approved" | "building" | "released" | "failed";
export type ProjectReleaseWorkflowEvent = "plan" | "approve" | "start-build" | "build-succeeded" | "build-failed" | "retry";
export interface ProjectReleaseWorkflowTransition { readonly from: ProjectReleaseWorkflowState; readonly event: ProjectReleaseWorkflowEvent; readonly to: ProjectReleaseWorkflowState }
export const projectReleaseWorkflowTransitions: readonly ProjectReleaseWorkflowTransition[] = [{"from":"draft","event":"plan","to":"planned"},{"from":"planned","event":"approve","to":"approved"},{"from":"approved","event":"start-build","to":"building"},{"from":"building","event":"build-succeeded","to":"released"},{"from":"building","event":"build-failed","to":"failed"},{"from":"failed","event":"retry","to":"approved"}];
export function nextStateForProjectReleaseWorkflow(from: ProjectReleaseWorkflowState, event: ProjectReleaseWorkflowEvent): ProjectReleaseWorkflowState {
  switch (from) {
    case "draft":
      switch (event) {
        case "plan": return "planned";
      }
      break;
    case "planned":
      switch (event) {
        case "approve": return "approved";
      }
      break;
    case "approved":
      switch (event) {
        case "start-build": return "building";
      }
      break;
    case "building":
      switch (event) {
        case "build-succeeded": return "released";
        case "build-failed": return "failed";
      }
      break;
    case "failed":
      switch (event) {
        case "retry": return "approved";
      }
      break;
  }
  throw new Error('非法状态迁移: ' + from + ' --' + event + '-->');
}

/** Toast 显隐状态机：消息提示条只有显示与隐藏两个状态，由显式打开/关闭事件切换 */
export type ToastVisibilityFsmState = "open" | "closed";
export type ToastVisibilityFsmEvent = "toast/open" | "toast/close";
export interface ToastVisibilityFsmTransition { readonly from: ToastVisibilityFsmState; readonly event: ToastVisibilityFsmEvent; readonly to: ToastVisibilityFsmState }
export const toastVisibilityFsmTransitions: readonly ToastVisibilityFsmTransition[] = [{"from":"closed","event":"toast/open","to":"open"},{"from":"open","event":"toast/close","to":"closed"}];
export function nextStateForToastVisibilityFsm(from: ToastVisibilityFsmState, event: ToastVisibilityFsmEvent): ToastVisibilityFsmState {
  switch (from) {
    case "open":
      switch (event) {
        case "toast/close": return "closed";
      }
      break;
    case "closed":
      switch (event) {
        case "toast/open": return "open";
      }
      break;
  }
  throw new Error('非法状态迁移: ' + from + ' --' + event + '-->');
}
