/**
 * 事件契约（EventContract）与工作流状态机（WorkflowStateMachine）目标态规范（PIM）与独立校验器。
 * 规范独立于实现代码定义行业标准结构：事件契约 = topic + 通道 + JSON Schema 载荷；
 * 状态机 = 有限状态集 + 初始态 + 终态集 + 事件驱动的确定性迁移表。
 */
import { validateJsonSchemaShape, validateValueAgainstSchema } from '../shared/index.ts';
import type { JsonSchema } from '../shared/index.ts';
import type { EventContractSpec, WorkflowStateMachineSpec, WorkflowStateTransitionSpec } from './types.ts';

const KEBAB_ID = /^[a-z][a-z0-9-]*$/;
const TOPIC_PATTERN = /^[a-z0-9]+([:/._-][a-z0-9-]+)+$/;

export const EVENT_CONTRACT_SPECS: readonly EventContractSpec[] = [
  {
    contractId: 'shell-navigate', topic: 'kw:navigate', transport: 'dom-custom-event',
    payloadSchema: {
      type: 'object', required: ['spec'], additionalProperties: false,
      properties: {
        spec: { type: 'string', minLength: 1, description: '要打开的视图规格（如 assets.catalog 或 route 参数串）' },
        reuseActiveTab: { type: 'boolean', description: '是否复用当前激活标签页' },
      },
    },
    businessMeaning: '外壳导航跳转事件：任意入口发出后由外壳控制器打开对应视图',
    useWhen: '按钮、菜单或页面内链接需要打开另一个应用页面时',
  },
  {
    contractId: 'shell-overlay-close', topic: 'kw:overlay-close', transport: 'dom-custom-event',
    payloadSchema: {
      type: 'object', additionalProperties: true,
      properties: { reason: { type: 'string', description: '关闭来源（button / backdrop / programmatic 等）' } },
    },
    businessMeaning: '浮层关闭事件：顶部或侧边外壳上的关闭按钮点击后通知控制器收起浮层',
    useWhen: '界面浮层（抽屉、检查器、菜单面板）需要关闭时',
  },
  {
    contractId: 'shell-tabs-close', topic: 'kw:tabs-close', transport: 'dom-custom-event',
    payloadSchema: {
      type: 'object', required: ['id'], additionalProperties: false,
      properties: { id: { type: 'string', minLength: 1, description: '要关闭的标签页唯一 id' } },
    },
    businessMeaning: '关闭指定页签事件：外壳标签栏关闭按钮携带标签 id 通知控制器',
    useWhen: '用户点击某个已打开页签上的关闭按钮时',
  },
  {
    contractId: 'shell-page-changed', topic: 'kw:page-changed', transport: 'dom-custom-event',
    payloadSchema: {
      type: 'object', required: ['route'], additionalProperties: false,
      properties: { route: { type: 'string', minLength: 1, description: '完成切换后的页面视图规格' } },
    },
    businessMeaning: '页面已切换完成通知事件：控制器完成一次导航加载后对外广播最新路由',
    useWhen: '面包屑、标题栏、统计或分析脚本需要在页面切换后同步更新时',
  },
  {
    contractId: 'project-created', topic: 'project/created', transport: 'domain-event-bus',
    payloadSchema: {
      type: 'object', required: ['projectId', 'name', 'archetypeId'], additionalProperties: false,
      properties: {
        projectId: { type: 'string', minLength: 1, description: '新项目唯一标识' },
        name: { type: 'string', minLength: 1, description: '项目名称' },
        archetypeId: { type: 'string', minLength: 1, description: '创建时选用的项目原型 id' },
      },
    },
    businessMeaning: '领域事件：一个新软件项目被正式创建成功后广播，供索引、审计或初始化任务异步订阅',
    useWhen: '项目创建后与创建动作解耦的下游处理（建索引、发通知、初始化模板资源）需要触发时',
  },
];

export const WORKFLOW_STATE_MACHINE_SPECS: readonly WorkflowStateMachineSpec[] = [
  {
    machineId: 'overlay-trigger-fsm', title: '浮层触发三态机',
    states: ['closed', 'hover', 'pinned'], initialState: 'closed', terminalStates: [],
    transitions: [
      { transitionId: 'hover-open', event: 'hover', from: 'closed', to: 'hover', guard: '指针进入触发器预览该级' },
      { transitionId: 'direct-open', event: 'open', from: 'closed', to: 'pinned', guard: '显式钉住打开' },
      { transitionId: 'promote-pin', event: 'click', from: 'hover', to: 'pinned', guard: '点击同层预览项将其钉住' },
      { transitionId: 'hover-dismiss', event: 'dismiss', from: 'hover', to: 'closed', guard: '指针离开或外部点击收起预览' },
      { transitionId: 'pin-dismiss', event: 'dismiss', from: 'pinned', to: 'closed', guard: 'Esc / 外部点击 / 确认选项关闭钉住层' },
    ],
    businessMeaning: '下拉与浮层预览/钉住行为的状态规则：鼠标悬停只是预览，点击才钉住，关闭后回到初始态',
    useWhen: '级联下拉、浮层菜单、触发式面板需要三态开关行为一致时',
  },
  {
    machineId: 'toast-visibility-fsm', title: 'Toast 显隐状态机',
    states: ['open', 'closed'], initialState: 'open', terminalStates: [],
    transitions: [
      { transitionId: 'toast-open', event: 'toast/open', from: 'closed', to: 'open' },
      { transitionId: 'toast-close', event: 'toast/close', from: 'open', to: 'closed' },
    ],
    businessMeaning: '消息提示条只有显示与隐藏两个状态，由显式打开/关闭事件切换',
    useWhen: '轻提示组件或通知栈需要统一管理可见性与关闭动作时',
  },
  {
    machineId: 'project-release-workflow', title: '项目发布工作流',
    states: ['draft', 'planned', 'approved', 'building', 'released', 'failed'],
    initialState: 'draft', terminalStates: ['released'],
    transitions: [
      { transitionId: 'draft-plan', event: 'plan', from: 'draft', to: 'planned' },
      { transitionId: 'planned-approve', event: 'approve', from: 'planned', to: 'approved' },
      { transitionId: 'approved-build', event: 'start-build', from: 'approved', to: 'building' },
      { transitionId: 'build-succeed', event: 'build-succeeded', from: 'building', to: 'released' },
      { transitionId: 'build-fail', event: 'build-failed', from: 'building', to: 'failed' },
      { transitionId: 'failed-retry', event: 'retry', from: 'failed', to: 'approved', guard: '修复失败原因后回到已批准待构建状态重试' },
    ],
    businessMeaning: '一个软件从草案、规划、批准、构建到正式发布的业务生命周期，未经批准不能直接构建，失败后修复可重试',
    useWhen: '平台自动化交付或企业上线审批流程需要严格约束阶段顺序与状态流转时',
  },
];

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function nonEmptyStr(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateEventContractSpec(spec: unknown): string[] {
  if (!isPlainObject(spec)) return ['EventContractSpec 必须是对象'];
  const errs: string[] = [];
  if (typeof spec.contractId !== 'string' || !KEBAB_ID.test(spec.contractId)) errs.push('contractId 必须是小写 kebab-case 非空字符串');
  if (typeof spec.topic !== 'string' || !TOPIC_PATTERN.test(spec.topic)) errs.push('topic 必须是非空事件主题字符串（字母数字与 : / _ - . 分隔）');
  if (spec.transport !== 'dom-custom-event' && spec.transport !== 'domain-event-bus') errs.push('transport 只能是 dom-custom-event 或 domain-event-bus');
  if (!isPlainObject(spec.payloadSchema)) {
    errs.push('payloadSchema 必须是 JSON Schema 对象');
  } else {
    const ps = spec.payloadSchema as JsonSchema;
    if (ps.type !== 'object') errs.push('payloadSchema.type 必须为 object（事件载荷统一为具名属性对象）');
    errs.push(...validateJsonSchemaShape(ps).map((e) => `payloadSchema: ${e}`));
  }
  if (!nonEmptyStr(spec.businessMeaning)) errs.push('businessMeaning 不能为空');
  if (!nonEmptyStr(spec.useWhen)) errs.push('useWhen 不能为空');
  return errs;
}

export function validateEventDetail(contract: EventContractSpec, detail: unknown): string[] {
  return validateValueAgainstSchema(detail, contract.payloadSchema);
}

export function validateWorkflowStateMachineSpec(spec: unknown): string[] {
  if (!isPlainObject(spec)) return ['WorkflowStateMachineSpec 必须是对象'];
  const errs: string[] = [];
  if (typeof spec.machineId !== 'string' || !KEBAB_ID.test(spec.machineId)) errs.push('machineId 必须是小写 kebab-case 字符串');
  if (!nonEmptyStr(spec.title)) errs.push('title 不能为空');

  const states = Array.isArray(spec.states) ? spec.states : null;
  if (!states || states.length === 0 || !states.every((s) => nonEmptyStr(s))) {
    errs.push('states 必须是非空字符串数组');
  } else if (new Set(states).size !== states.length) {
    errs.push('states 存在重复状态名');
  }
  const stateSet = new Set<string>(states && states.every((s) => typeof s === 'string') ? (states as string[]) : []);

  if (typeof spec.initialState !== 'string' || !stateSet.has(spec.initialState)) errs.push('initialState 必须存在于 states 中');

  const terminalStates = Array.isArray(spec.terminalStates) ? spec.terminalStates : null;
  if (!terminalStates || !terminalStates.every((s) => typeof s === 'string' && stateSet.has(s))) {
    errs.push('terminalStates 必须是 states 的子集数组');
  } else if (new Set(terminalStates).size !== terminalStates.length) {
    errs.push('terminalStates 存在重复项');
  }

  const rawTransitions = Array.isArray(spec.transitions) ? spec.transitions : null;
  if (!rawTransitions || rawTransitions.length === 0) {
    errs.push('transitions 必须是非空迁移数组');
  } else {
    const ids = new Set<string>();
    const allowSelf = spec.allowSelfLoops === true;
    for (let i = 0; i < rawTransitions.length; i += 1) {
      const t = rawTransitions[i] as WorkflowStateTransitionSpec | null;
      if (!isPlainObject(t)) { errs.push(`transitions[${i}] 必须是对象`); continue; }
      if (!nonEmptyStr(t.transitionId)) errs.push(`transitions[${i}].transitionId 不能为空`);
      else if (ids.has(t.transitionId)) errs.push(`transitionId 重复：${t.transitionId}`);
      else ids.add(t.transitionId);
      if (!nonEmptyStr(t.event)) errs.push(`transitions[${i}].event 不能为空`);
      if (typeof t.from !== 'string' || !stateSet.has(t.from)) errs.push(`transitions[${i}].from（${String(t.from)}）不在 states 中`);
      if (typeof t.to !== 'string' || !stateSet.has(t.to)) errs.push(`transitions[${i}].to（${String(t.to)}）不在 states 中`);
      if (typeof t.from === 'string' && t.from === t.to && !allowSelf) {
        errs.push(`状态 ${t.from} 不允许无意义的自环迁移（from === to），如确需自环须显式声明 allowSelfLoops=true`);
      }
      if (t.guard !== undefined && !nonEmptyStr(t.guard)) errs.push(`transitions[${i}].guard 若声明则不能为空字符串`);
      // 终态不允许存在向外迁移
      if (Array.isArray(terminalStates) && terminalStates.includes(t.from as string)) {
        errs.push(`终态 ${String(t.from)} 不允许再发起迁移（transitionId=${String(t.transitionId)}）`);
      }
    }

    // 可达性检查：从 initialState 出发必须能到达每一个声明的状态
    if (stateSet.size > 0 && typeof spec.initialState === 'string' && stateSet.has(spec.initialState)) {
      const adj = new Map<string, string[]>();
      for (const s of stateSet) adj.set(s, []);
      for (const t of rawTransitions) {
        if (isPlainObject(t) && typeof t.from === 'string' && typeof t.to === 'string' && adj.has(t.from) && adj.has(t.to)) {
          adj.get(t.from)!.push(t.to);
        }
      }
      const seen = new Set<string>([spec.initialState]);
      const queue = [spec.initialState];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        for (const nxt of adj.get(cur) ?? []) {
          if (!seen.has(nxt)) { seen.add(nxt); queue.push(nxt); }
        }
      }
      for (const s of stateSet) if (!seen.has(s)) errs.push(`状态 ${s} 从初始态 ${spec.initialState} 出发不可达`);
    }
  }

  if (!nonEmptyStr(spec.businessMeaning)) errs.push('businessMeaning 不能为空');
  if (!nonEmptyStr(spec.useWhen)) errs.push('useWhen 不能为空');
  return errs;
}
