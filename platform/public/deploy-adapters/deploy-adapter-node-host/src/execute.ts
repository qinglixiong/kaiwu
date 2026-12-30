/**
 * executeStep：唯一碰宿主的入口，按 plan 的 step 执行到本机进程托管。
 * 保留位——签名先定死，实现未到就不静默返回失败，直接抛错。
 */
import type { AdapterPlanStep, ExecutionContext, StepExecutionResult } from '../contract.d.ts';
import { RESERVED_REASON } from './reserved.ts';

export async function executeStep(_step: AdapterPlanStep, _ctx: ExecutionContext): Promise<StepExecutionResult> {
  throw new Error(RESERVED_REASON);
}
