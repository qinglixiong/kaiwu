/**
 * 后端与数据目标态规范模型类型（PIM / specification 层）与实现模型类型（PSM / realization 层）。
 * 规范层用行业标准表达数据模式（Entity/Field/Relation/Index/Migration）、存储能力档位、
 * OpenAPI 风格接口契约、RBAC/ABAC 授权与外部端口契约；实现层只如实描述现有适配器与路由代码。
 */
import type { JsonSchema, ModelStatus } from '../shared/index.ts';

export type FieldDataType = 'string' | 'text' | 'integer' | 'number' | 'boolean' | 'timestamp' | 'json';
export type SensitivityLevel = 'public' | 'internal' | 'pii' | 'confidential';

export interface DataFieldSpec {
  readonly name: string;
  readonly dataType: FieldDataType;
  readonly required: boolean;
  readonly primaryKey?: boolean;
  readonly unique?: boolean;
  readonly defaultValue?: string | number | boolean | null;
  readonly enumValues?: readonly string[];
  readonly references?: { readonly entityId: string; readonly field: string };
  readonly description: string;
}

export interface DataIndexSpec {
  readonly indexName: string;
  readonly fields: readonly string[];
  readonly unique: boolean;
}

export interface DataRelationSpec {
  readonly relationKind: 'one-to-one' | 'one-to-many' | 'many-to-many';
  readonly targetEntityId: string;
  readonly viaField?: string;
}

/** 数据实体规范（PIM）：业务数据表/集合的字段、主键、索引、外键关系与敏感级别。 */
export interface DataEntitySpec {
  readonly entityId: string;
  readonly tableName: string;
  readonly fields: readonly DataFieldSpec[];
  readonly indexes: readonly DataIndexSpec[];
  readonly relations: readonly DataRelationSpec[];
  readonly sensitivity: SensitivityLevel;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

export type MigrationStepKind = 'expand-add-nullable' | 'backfill-data' | 'switch-readers' | 'add-constraint' | 'contract-drop-old';

/** 数据库迁移规范（PIM）：行业零停机 expand-contract 演进策略。 */
export interface MigrationSpec {
  readonly migrationId: string;
  readonly entityId: string;
  readonly strategy: 'expand-contract';
  readonly steps: readonly MigrationStepKind[];
  readonly reversible: boolean;
  readonly rollbackPlan: string;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 存储端口能力枚举（行业通用存储能力词汇，不靠源码包含哪个 node: 模块猜机制）。 */
export const STORAGE_CAPABILITIES = [
  'crud-get-save-remove',
  'collection-list',
  'atomic-replace',
  'transactions',
  'conditional-query',
  'sort-pagination',
  'atomic-counter',
  'ttl',
  'change-stream',
  'schema-migrations',
] as const;
export type StorageCapability = (typeof STORAGE_CAPABILITIES)[number];

export interface PortOperationSpec {
  readonly name: string;
  readonly inputSchema: JsonSchema;
  readonly outputSchema: JsonSchema;
  readonly semantics: string;
}

/** 存储端口规范（PIM）：声明它要求适配器具备哪些能力档位，以及操作的输入输出契约。 */
export interface StoragePortSpec {
  readonly portId: string;
  readonly portVersion: string;
  readonly capabilities: readonly StorageCapability[];
  readonly operations: readonly PortOperationSpec[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** OpenAPI 风格接口操作规范（PIM）：路径参数、请求体、成功响应、错误码、鉴权与幂等。 */
export interface ApiOperationSpec {
  readonly operationId: string;
  readonly method: HttpMethod;
  readonly path: string;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly authRequired: boolean;
  readonly idempotent: boolean;
  readonly pathParams?: JsonSchema;
  readonly requestBodySchema?: JsonSchema;
  readonly responseSchema: JsonSchema;
  /** 非 2xx 响应体的 JSON Schema（错误契约），未声明时按 responseSchema 处理。 */
  readonly errorResponseSchema?: JsonSchema;
  /** 请求体 Content-Type（默认 application/json；表单接口声明 application/x-www-form-urlencoded）。 */
  readonly requestContentType?: string;
  readonly statusCodes: readonly number[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 授权策略规范（PIM）：支持 RBAC 角色判定与 ABAC 条件表达式（多租户数据隔离）。 */
export interface AuthzPolicySpec {
  readonly policyId: string;
  readonly effect: 'allow' | 'deny';
  readonly roles: readonly string[];
  readonly resourcePattern: string;
  readonly actions: readonly string[];
  readonly conditionExpression: string | null;
  readonly priority: number;
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/** 外部服务端口规范（PIM）：对象存储、身份认证、支付、邮件、队列、AI 模型网关等外部能力的标准契约。 */
export interface ExternalPortSpec {
  readonly category: 'object-storage' | 'identity-authn' | 'payment-gateway' | 'email-delivery' | 'message-queue' | 'ai-model-gateway';
  readonly portId: string;
  readonly capabilities: readonly string[];
  readonly operations: readonly PortOperationSpec[];
  readonly businessMeaning: string;
  readonly useWhen: string;
}

/* ---------- PSM / realization 层模型 ---------- */

export interface StorageAdapterRealization {
  readonly adapterId: string;
  readonly version: string;
  readonly entryModule: string;
  readonly portId: string;
  readonly capabilities: readonly StorageCapability[];
  readonly conformanceSuite: string;
  readonly status: ModelStatus;
}

export interface HttpRouteRealization {
  readonly method: HttpMethod;
  readonly path: string;
  readonly routeKind: 'business-api' | 'asset-transport';
  readonly status: ModelStatus;
}

export interface AccessControlRealization {
  readonly mechanism: string;
  readonly policyEngine: string;
  readonly status: ModelStatus;
}

/** 事件契约规范（PIM）：跨模块/前后端通过事件名通信时的载荷契约，不依赖发送方与接收方知道彼此内部实现。 */
export interface EventContractSpec {
  readonly contractId: string;
  readonly topic: string;
  readonly transport: 'dom-custom-event' | 'domain-event-bus';
  /** CustomEvent.detail（或事件总线 payload）必须满足的 JSON Schema。 */
  readonly payloadSchema: JsonSchema;
  businessMeaning: string;
  useWhen: string;
}

/** 事件实现绑定（PSM）：代码中真实发出或监听某个 topic 的模块位置。 */
export interface EventBindingRealization {
  readonly bindingId: string;
  readonly topic: string;
  readonly transport: 'dom-custom-event' | 'domain-event-bus';
  readonly direction: 'emit' | 'listen';
  readonly modulePath: string;
  readonly status: ModelStatus;
}

export interface WorkflowStateTransitionSpec {
  readonly transitionId: string;
  readonly event: string;
  readonly from: string;
  readonly to: string;
  /** 触发该迁移的业务条件说明（人话描述，不执行任意字符串代码）。 */
  readonly guard?: string;
}

/** 工作流 / 有限状态机规范（PIM）：一个业务过程有哪些状态、什么事件让状态发生什么迁移、初始态与终态是什么。 */
export interface WorkflowStateMachineSpec {
  readonly machineId: string;
  readonly title: string;
  readonly states: readonly string[];
  readonly initialState: string;
  readonly terminalStates: readonly string[];
  readonly transitions: readonly WorkflowStateTransitionSpec[];
  /** 是否允许 from === to 的自环迁移（默认 false，不允许无意义自环）。 */
  readonly allowSelfLoops?: boolean;
  businessMeaning: string;
  useWhen: string;
}

/** 状态机实现（PSM）：仓库中真实承载状态与迁移逻辑的 reducer / 迁移函数模块。 */
export interface StateMachineImplementationRealization {
  readonly implementationId: string;
  readonly machineId: string;
  readonly modulePath: string;
  readonly entryExport: string;
  readonly status: ModelStatus;
}
