import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  EVENT_CONTRACT_SPECS, WORKFLOW_STATE_MACHINE_SPECS,
  validateEventContractSpec, validateEventDetail, validateWorkflowStateMachineSpec,
} from '../backend/event-workflow.ts';
import { validateEventDetailByTopic } from '../backend/schema.ts';
import { buildPlatformModelGraph } from '../graph.ts';
import { evaluateConformance } from '../engine/conformance.ts';
import { implementationsOf, modelRef, modelRefKey } from '../shared/index.ts';
import { generateEventContractTypesFile, generateWorkflowStateMachinesFile } from '../engine/codegen.ts';
import { toastReducer } from '../../frontend/components/toast/src/state.ts';
import { initialTriggerState, decideTriggerHover, decideTriggerOpen, decideTriggerClick, decideDismiss } from '../../frontend/primitives/trigger-contract/index.ts';
import type { WorkflowStateMachineSpec } from '../backend/types.ts';
import type { EventDetailByTopic } from '../backend/generated/event-contracts.generated.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');

test('事件契约规范：所有内置规范自洽通过校验；非法 topic / 非 object 载荷 / 非法 Schema 被准确拒绝', () => {
  for (const spec of EVENT_CONTRACT_SPECS) assert.deepEqual(validateEventContractSpec(spec), [], `内置事件契约 ${spec.contractId} 校验失败`);
  assert.ok(validateEventContractSpec({ ...EVENT_CONTRACT_SPECS[0]!, topic: '' }).some((e) => e.includes('topic')));
  assert.ok(validateEventContractSpec({ ...EVENT_CONTRACT_SPECS[0]!, payloadSchema: { type: 'string' } }).length > 0);
  assert.ok(validateEventContractSpec({ ...EVENT_CONTRACT_SPECS[0]!, payloadSchema: { type: 'object', properties: { x: { type: 'not-a-type' } } } }).length > 0);
  assert.ok(validateEventContractSpec('not-an-object').length > 0);
});

test('工作流状态机规范：内置三机通过校验；悬空状态引用、未声明自环、非法初始态、不可达状态与终态外迁全部被拒绝', () => {
  for (const spec of WORKFLOW_STATE_MACHINE_SPECS) assert.deepEqual(validateWorkflowStateMachineSpec(spec), [], `内置状态机 ${spec.machineId} 校验失败`);
  const base = WORKFLOW_STATE_MACHINE_SPECS.find((m) => m.machineId === 'project-release-workflow')!;

  // 1. 迁移引用不存在的状态
  const dangling: WorkflowStateMachineSpec = {
    ...base,
    transitions: [...base.transitions, { transitionId: 'bad-ref', event: 'ghost', from: 'approved', to: 'not-a-state' }],
  };
  assert.ok(validateWorkflowStateMachineSpec(dangling).some((e) => e.includes('not-a-state')));

  // 2. 默认禁止自环，显式 allowSelfLoops=true 时允许
  const selfLoop: WorkflowStateMachineSpec = {
    ...base,
    transitions: [...base.transitions, { transitionId: 'self-ok-test', event: 'noop', from: 'approved', to: 'approved' }],
  };
  assert.ok(validateWorkflowStateMachineSpec(selfLoop).some((e) => e.includes('自环')));
  assert.deepEqual(validateWorkflowStateMachineSpec({ ...selfLoop, allowSelfLoops: true }), []);

  // 3. initialState 不属于 states
  assert.ok(validateWorkflowStateMachineSpec({ ...base, initialState: 'unknown-start' }).some((e) => e.includes('initialState')));

  // 4. 终态不允许再向外迁移
  const fromTerminal: WorkflowStateMachineSpec = {
    ...base,
    transitions: [...base.transitions, { transitionId: 'leave-released', event: 'reopen', from: 'released', to: 'draft' }],
  };
  assert.ok(validateWorkflowStateMachineSpec(fromTerminal).some((e) => e.includes('终态 released')));

  // 5. 不可达孤儿状态
  const unreachable: WorkflowStateMachineSpec = { ...base, states: [...base.states, 'orphan-state'] };
  assert.ok(validateWorkflowStateMachineSpec(unreachable).some((e) => e.includes('orphan-state') && e.includes('不可达')));
});

test('事件契约实现投影与载荷行为验证：真实源码事件位置挂 available 实现，类型守卫按真实 topic 校验 detail', () => {
  const graph = buildPlatformModelGraph(REPO_ROOT);
  for (const topic of ['kw:navigate', 'kw:overlay-close', 'kw:tabs-close', 'kw:page-changed']) {
    const spec = EVENT_CONTRACT_SPECS.find((s) => s.topic === topic)!;
    const ref = modelRef('backend', 'EventContract', spec.contractId);
    const impls = implementationsOf(graph, ref);
    assert.ok(impls.some((n) => n.meta.status === 'available'), `${topic} 应有 available 的真实事件绑定实现`);
  }
  // 未落地的领域事件规范 project-created 必须进入统一 Plan
  const createdRef = modelRef('backend', 'EventContract', 'project-created');
  assert.equal(implementationsOf(graph, createdRef).filter((n) => n.meta.status === 'available').length, 0);
  const conformance = evaluateConformance(graph);
  assert.ok(conformance.plan.some((p) => p.targetRef.group === 'backend' && p.targetRef.kind === 'EventContract' && p.targetRef.name === 'project-created'), 'project-created 缺实现但未进 Plan');

  // 正例 detail 通过，反例 detail 被拦；编译期收窄到生成类型
  assert.ok(validateEventDetailByTopic('kw:navigate', { spec: 'assets.catalog', reuseActiveTab: true }, EVENT_CONTRACT_SPECS));
  assert.equal(validateEventDetailByTopic('kw:navigate', { spec: 123 }, EVENT_CONTRACT_SPECS), false);
  assert.equal(validateEventDetailByTopic('kw:navigate', {}, EVENT_CONTRACT_SPECS), false);
  assert.equal(validateEventDetailByTopic('kw:tabs-close', { id: '' }, EVENT_CONTRACT_SPECS), false);
  assert.equal(validateEventDetailByTopic('kw:tabs-close', { id: 'tab-1' }, EVENT_CONTRACT_SPECS), true);
  const inputDetail: unknown = { spec: 'x' };
  if (validateEventDetailByTopic('kw:navigate', inputDetail, EVENT_CONTRACT_SPECS)) {
    // 编译期收窄验证：inputDetail 从 unknown 收窄为生成类型 EventDetailByTopic['kw:navigate']
    const typedDetail: EventDetailByTopic['kw:navigate'] = inputDetail;
    assert.equal(typedDetail.spec, 'x');
  } else {
    assert.fail('合法 navigate 载荷未通过类型守卫');
  }
  const navContract = EVENT_CONTRACT_SPECS.find((c) => c.topic === 'kw:navigate')!;
  assert.deepEqual(validateEventDetail(navContract, { spec: 'assets.catalog' }), []);
  assert.ok(validateEventDetail(navContract, { spec: 'assets.catalog', extraUnknownField: true }).length > 0, 'additionalProperties:false 应拒绝未声明字段');
});

test('状态机模型与真实实现行为一致：生成迁移函数、真实 toastReducer 与真实 trigger-contract 决策函数对同一事件给出同一结果', () => {
  // 动态加载生成文件（先通过 script 在测试前已生成，测试内校验与重新生成内容字节一致防漂移）
  const genEventFile = path.join(REPO_ROOT, 'platform/model/backend/generated/event-contracts.generated.ts');
  const genWfFile = path.join(REPO_ROOT, 'platform/model/backend/generated/workflow-state-machines.generated.ts');
  assert.equal(fs.readFileSync(genEventFile, 'utf8'), generateEventContractTypesFile(EVENT_CONTRACT_SPECS));
  assert.equal(fs.readFileSync(genWfFile, 'utf8'), generateWorkflowStateMachinesFile(WORKFLOW_STATE_MACHINE_SPECS));

  return (async () => {
    const wfGen = await import(pathToFileURL(genWfFile).href) as Record<string, unknown>;
    const nextToast = wfGen.nextStateForToastVisibilityFsm as (from: string, event: string) => string;
    assert.equal(nextToast('open', 'toast/close'), toastReducer({ open: true }, { type: 'toast/close' }).open ? 'open' : 'closed');
    assert.equal(nextToast('closed', 'toast/open'), toastReducer({ open: false }, { type: 'toast/open' }).open ? 'open' : 'closed');
    assert.throws(() => nextToast('open', 'toast/open'), /非法状态迁移/);

    const nextTrigger = wfGen.nextStateForOverlayTriggerFsm as (from: string, event: string) => string;
    const init = initialTriggerState();
    const hoverState = decideTriggerHover(init, 0).next;
    assert.equal(hoverState.mode, 'hover');
    assert.equal(nextTrigger('closed', 'hover'), hoverState.mode);
    assert.equal(nextTrigger('closed', 'open'), decideTriggerOpen(init, 0).next.mode);
    assert.equal(nextTrigger('hover', 'click'), decideTriggerClick(hoverState, 0).next.mode);
    assert.equal(nextTrigger('hover', 'dismiss'), decideDismiss(hoverState).next.mode);
    const pinned = decideTriggerOpen(init, 0).next;
    assert.equal(nextTrigger('pinned', 'dismiss'), decideDismiss(pinned).next.mode);

    // 项目发布工作流生成迁移函数：合法路径走到终态 released，未批准直接构建抛错
    const nextRelease = wfGen.nextStateForProjectReleaseWorkflow as (from: string, event: string) => string;
    let st = 'draft';
    for (const ev of ['plan', 'approve', 'start-build', 'build-succeeded']) st = nextRelease(st, ev);
    assert.equal(st, 'released');
    assert.throws(() => nextRelease('planned', 'start-build'), /非法状态迁移/);

    // 生成的 TS 文件独立过 tsc --strict 编译
    const compile = spawnSync(process.execPath, [
      path.join(REPO_ROOT, 'node_modules/typescript/bin/tsc'),
      '--noEmit', '--ignoreConfig', '--strict', '--skipLibCheck', '--target', 'ES2022', genEventFile, genWfFile,
    ], { cwd: REPO_ROOT, encoding: 'utf8', timeout: 60_000 });
    assert.equal(compile.status, 0, `生成的契约类型文件未过 tsc: ${compile.stdout + compile.stderr}`);
  })();
});
