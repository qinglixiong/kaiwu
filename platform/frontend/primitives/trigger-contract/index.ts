/** 平台统一触发契约的公开实现入口：包间只通过这里消费，不得 import 内部 src/。 */
export {
  TRIGGER_STATE_MACHINE,
  initialTriggerState,
  decideTriggerHover,
  decideTriggerOpen,
  decideTriggerClick,
  decidePointerLeave,
  decideDismiss,
} from './src/state-machine.ts';
export type { TriggerMode, TriggerState, TriggerAction, TriggerDecision } from './contract.d.ts';
