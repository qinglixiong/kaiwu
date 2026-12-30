/**
 * 事件契约与工作流状态机代码生成入口：
 * 从 EventContractSpec / WorkflowStateMachineSpec 生成类型与确定性迁移函数文件。
 * 用法：node platform/model/backend/scripts/generate-contract-types.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EVENT_CONTRACT_SPECS, WORKFLOW_STATE_MACHINE_SPECS } from '../event-workflow.ts';
import { generateEventContractTypesFile, generateWorkflowStateMachinesFile } from '../../engine/codegen.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const GENERATED_EVENT_TYPES_PATH = path.resolve(HERE, '../generated/event-contracts.generated.ts');
export const GENERATED_WORKFLOW_TYPES_PATH = path.resolve(HERE, '../generated/workflow-state-machines.generated.ts');

export function generateContractTypesToDisk(): readonly string[] {
  fs.mkdirSync(path.dirname(GENERATED_EVENT_TYPES_PATH), { recursive: true });
  fs.writeFileSync(GENERATED_EVENT_TYPES_PATH, generateEventContractTypesFile(EVENT_CONTRACT_SPECS));
  fs.writeFileSync(GENERATED_WORKFLOW_TYPES_PATH, generateWorkflowStateMachinesFile(WORKFLOW_STATE_MACHINE_SPECS));
  return [GENERATED_EVENT_TYPES_PATH, GENERATED_WORKFLOW_TYPES_PATH];
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  for (const file of generateContractTypesToDisk()) process.stdout.write(`已生成契约类型文件：${file}\n`);
}
