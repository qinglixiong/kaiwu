/** 平台统一触发契约：所有浮层与触发式交互的状态模型唯一来源。 */
export type TriggerMode = 'closed' | 'hover' | 'pinned';
export interface TriggerState {
  readonly mode: TriggerMode;
  readonly level: number;
}
export type TriggerAction = 'none' | 'open' | 'promote' | 'switch' | 'close';
export interface TriggerDecision {
  readonly next: TriggerState;
  readonly action: TriggerAction;
}
/** 初始态：closed、level -1。 */
export declare function initialTriggerState(): TriggerState;
/** hover 预览：只在 closed 时打开，已打开时不改写状态。 */
export declare function decideTriggerHover(state: TriggerState, level: number): TriggerDecision;
/** 幂等打开：closed → pinned；已钉住同层不动；其余切到该层。 */
export declare function decideTriggerOpen(state: TriggerState, level: number): TriggerDecision;
/** 点击触发器：hover 同层 → promote 为 pinned；pinned 同层 → close；其余 → 切换到该层。 */
export declare function decideTriggerClick(state: TriggerState, level: number): TriggerDecision;
/** 指针离开：只收起 hover，pinned 不受影响。 */
export declare function decidePointerLeave(state: TriggerState): TriggerDecision;
/** 显式关闭（Esc / 点外部 / 确认候选项 / 切换另一浮层）：非 closed 一律回到初始态。 */
export declare function decideDismiss(state: TriggerState): TriggerDecision;
/** 三态迁移的唯一实现，无框架无 DOM；由上面同一批函数源码投影，浏览器运行时内联与单元测试共用同一份源码。 */
export declare const TRIGGER_STATE_MACHINE: string;
