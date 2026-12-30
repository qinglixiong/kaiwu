/**
 * 后端与数据目标态规范模型（PIM）：定义平台规范数据结构、存储能力档位、API 契约、授权策略与外部端口契约。
 * 独立于当前 server.ts 和现有适配器代码；代码未实现的接口与存储能力在模型里同样完整立住。
 */
import { STORAGE_PORT_VERSION } from '../../public/contracts/storage-port/src/port.ts';
import { modelEdge, modelRef, specNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef } from '../shared/index.ts';
import type {
  ApiOperationSpec, AuthzPolicySpec, DataEntitySpec, ExternalPortSpec, MigrationSpec, PortOperationSpec, StoragePortSpec,
} from './types.ts';
import { EVENT_CONTRACT_SPECS, WORKFLOW_STATE_MACHINE_SPECS } from './event-workflow.ts';

const SPEC_FILE = 'platform/model/backend/spec.ts';

export const DATA_ENTITY_SPECS: readonly DataEntitySpec[] = [
  {
    entityId: 'project', tableName: 'projects', sensitivity: 'internal',
    fields: [
      { name: 'id', dataType: 'string', required: true, primaryKey: true, description: '项目唯一标识（ULID/UUID）' },
      { name: 'slug', dataType: 'string', required: true, unique: true, description: '人类可读的唯一项目短标识' },
      { name: 'name', dataType: 'string', required: true, description: '项目业务名称' },
      { name: 'archetypeId', dataType: 'string', required: true, description: '所属项目原型（如 fullstack-web-app）' },
      { name: 'status', dataType: 'string', required: true, defaultValue: 'active', enumValues: ['active', 'archived'], description: '项目生命周期状态' },
      { name: 'createdAt', dataType: 'timestamp', required: true, description: '创建时间（ISO-8601 UTC）' },
      { name: 'updatedAt', dataType: 'timestamp', required: true, description: '最后更新时间' },
    ],
    indexes: [{ indexName: 'ux_projects_slug', fields: ['slug'], unique: true }, { indexName: 'ix_projects_status', fields: ['status'], unique: false }],
    relations: [{ relationKind: 'one-to-many', targetEntityId: 'project_artifact' }],
    businessMeaning: '用户在平台上创建的每个软件项目的主档案',
    useWhen: '任何需要保存项目配置、生成记录与产物索引的场景',
  },
  {
    entityId: 'project_artifact', tableName: 'project_artifacts', sensitivity: 'internal',
    fields: [
      { name: 'id', dataType: 'string', required: true, primaryKey: true, description: '产物记录唯一 ID' },
      { name: 'projectId', dataType: 'string', required: true, references: { entityId: 'project', field: 'id' }, description: '所属项目外键' },
      { name: 'kind', dataType: 'string', required: true, enumValues: ['source-bundle', 'build-output', 'design-snapshot', 'export-archive'], description: '产物类型' },
      { name: 'storageKey', dataType: 'string', required: true, description: '对象存储或文件存储中的定位键' },
      { name: 'byteSize', dataType: 'integer', required: true, defaultValue: 0, description: '产物字节大小' },
      { name: 'createdAt', dataType: 'timestamp', required: true, description: '产物生成时间' },
    ],
    indexes: [{ indexName: 'ix_artifacts_project', fields: ['projectId'], unique: false }],
    relations: [],
    businessMeaning: '项目编译打包或导出后产生的文件包索引记录',
    useWhen: '项目需要保存多个版本构建产物或导出包时',
  },
  {
    entityId: 'principal_identity', tableName: 'principal_identities', sensitivity: 'pii',
    fields: [
      { name: 'id', dataType: 'string', required: true, primaryKey: true, description: '主体内部 ID' },
      { name: 'subject', dataType: 'string', required: true, unique: true, description: '外部身份提供方（IdP）唯一 subject' },
      { name: 'displayName', dataType: 'string', required: true, description: '用户显示姓名' },
      { name: 'role', dataType: 'string', required: true, enumValues: ['owner', 'admin', 'agent', 'viewer'], description: 'RBAC 角色' },
      { name: 'createdAt', dataType: 'timestamp', required: true, description: '账号首次创建时间' },
    ],
    indexes: [{ indexName: 'ux_identity_subject', fields: ['subject'], unique: true }],
    relations: [],
    businessMeaning: '系统里的使用者身份（真人用户或 AI 代理）及其权限角色；涉及个人隐私信息',
    useWhen: '应用需要登录鉴权、多用户协作或区分 AI 代理与人时',
  },
];

export const MIGRATION_SPECS: readonly MigrationSpec[] = [
  {
    migrationId: 'project-add-archetype', entityId: 'project', strategy: 'expand-contract',
    steps: ['expand-add-nullable', 'backfill-data', 'switch-readers', 'add-constraint', 'contract-drop-old'],
    reversible: true, rollbackPlan: '旧列保留至读方全部切换后；回滚时切回旧读列，无需恢复已删临时表',
    businessMeaning: '在线给 project 表加 archetypeId 字段而不停机锁表的标准五步迁移法',
    useWhen: '线上已有数据表需要改结构且不能中断用户使用时（expand-contract 行业标准）',
  },
];

export const STORAGE_PORT_SPECS: readonly StoragePortSpec[] = [
  {
    portId: 'record-store', portVersion: STORAGE_PORT_VERSION,
    capabilities: ['crud-get-save-remove', 'collection-list', 'atomic-replace'],
    operations: [
      { name: 'get', inputSchema: { type: 'object', required: ['collection', 'id'], properties: { collection: { type: 'string' }, id: { type: 'string' } } }, outputSchema: { type: ['object', 'null'] }, semantics: '按集合名和主键 ID 精确读取单行，未命中返回 null' },
      { name: 'list', inputSchema: { type: 'object', required: ['collection'], properties: { collection: { type: 'string' } } }, outputSchema: { type: 'array', items: { type: 'object' } }, semantics: '返回集合全部行（无服务端条件过滤，适合小数据集）' },
      { name: 'save', inputSchema: { type: 'object', required: ['collection', 'row'], properties: { collection: { type: 'string' }, row: { type: 'object' } } }, outputSchema: { type: 'object' }, semantics: '按 id 存在与否执行插入或更新，自动维护 createdAt/updatedAt' },
      { name: 'remove', inputSchema: { type: 'object', required: ['collection', 'id'], properties: { collection: { type: 'string' }, id: { type: 'string' } } }, outputSchema: { type: 'boolean' }, semantics: '删除指定行，真实删除返回 true' },
      { name: 'replace', inputSchema: { type: 'object', required: ['collection', 'rows'], properties: { collection: { type: 'string' }, rows: { type: 'array', items: { type: 'object' } } } }, outputSchema: { type: 'array', items: { type: 'object' } }, semantics: '原子替换整个集合快照' },
    ],
    businessMeaning: '最基础的记录存取端口：按键存取、整表读写、整批原子替换，像一个大号 JSON 抽屉',
    useWhen: '单用户、低并发、配置与小体量数据存取（当前平台后端契约）',
  },
  {
    portId: 'transactional-store', portVersion: '1',
    capabilities: ['crud-get-save-remove', 'collection-list', 'transactions', 'conditional-query', 'sort-pagination', 'schema-migrations'],
    operations: [
      { name: 'query', inputSchema: { type: 'object', required: ['entity', 'filter'], properties: { entity: { type: 'string' }, filter: { type: 'object' }, limit: { type: 'integer', minimum: 1, maximum: 1000 }, offset: { type: 'integer', minimum: 0 } } }, outputSchema: { type: 'object', required: ['items', 'total'], properties: { items: { type: 'array', items: { type: 'object' } }, total: { type: 'integer' } } }, semantics: '按条件过滤+排序+分页查询数据实体' },
      { name: 'runInTransaction', inputSchema: { type: 'object', required: ['operations'], properties: { operations: { type: 'array', minItems: 1, items: { type: 'object', required: ['op', 'collection'], properties: { op: { type: 'string', enum: ['insert', 'update', 'delete'] }, collection: { type: 'string' } } } } } }, outputSchema: { type: 'object', required: ['committed'], properties: { committed: { type: 'boolean' } } }, semantics: '多步写操作要么全部提交要么全部回滚（ACID 事务）' },
    ],
    businessMeaning: '支持事务和多条件查询的企业级数据库端口：多人同时改同一批数据不会互相覆盖丢单',
    useWhen: '多人协作、多租户写入、库存扣减、金额变动或大数据量分页筛选时（区别于简单 KV 存取）',
  },
];

export const API_OPERATION_SPECS: readonly ApiOperationSpec[] = [
  {
    operationId: 'get-health', method: 'GET', path: '/api/health', summary: '健康检查探针', tags: ['ops'],
    authRequired: false, idempotent: true,
    responseSchema: { type: 'object', required: ['ok'], properties: { ok: { type: 'boolean' } } }, statusCodes: [200],
    businessMeaning: '让运维或负载均衡确认服务还活着、能接流量', useWhen: '任何对外运行的服务端点都应提供健康检查',
  },
  {
    operationId: 'get-context', method: 'GET', path: '/api/context', summary: '读取当前运行上下文', tags: ['context'],
    authRequired: false, idempotent: true,
    responseSchema: { type: 'object', required: ['mode', 'workspace'], properties: { mode: { type: 'string' }, workspace: { anyOf: [{ type: 'object', additionalProperties: true }, { type: 'null' }] } } }, statusCodes: [200],
    businessMeaning: '给前端界面提供当前项目、环境等上下文信息', useWhen: '应用首屏初始化读取运行上下文',
  },
  {
    operationId: 'get-navigation', method: 'GET', path: '/api/navigation', summary: '读取导航树配置', tags: ['navigation'],
    authRequired: false, idempotent: true,
    responseSchema: { type: 'object', required: ['primaryHtml'], properties: { primaryHtml: { type: 'string' } } }, statusCodes: [200],
    businessMeaning: '告诉前端左侧/顶部菜单该显示哪些功能入口', useWhen: '统一应用加载业务模块导航时',
  },
  {
    operationId: 'get-page-data', method: 'GET', path: '/api/data', summary: '按路由获取页面数据', tags: ['page'],
    authRequired: false, idempotent: true,
    responseSchema: { type: 'object', required: ['route', 'title', 'data'], properties: { route: { type: 'string' }, title: { type: 'string' }, data: { type: 'object' } } }, statusCodes: [200, 400, 404],
    businessMeaning: '前端按当前页面地址向后端要这一页的业务数据', useWhen: '页面加载或切换路由刷新数据时',
  },
  {
    operationId: 'get-page-definition', method: 'GET', path: '/api/page', summary: '获取页面声明定义', tags: ['page'],
    authRequired: false, idempotent: true,
    responseSchema: { type: 'object', required: ['route', 'title', 'html'], properties: { route: { type: 'string' }, title: { type: 'string' }, html: { type: 'string' } } }, statusCodes: [200, 404],
    businessMeaning: '返回页面的声明式结构定义，由前端渲染器装配', useWhen: '声明式页面架构按地址请求页面定义时',
  },
  {
    operationId: 'create-studio-draft', method: 'POST', path: '/api/studio/drafts', summary: '创建应用修改草稿', tags: ['studio'],
    authRequired: true, idempotent: false,
    requestBodySchema: { type: 'object', required: ['requirement'], properties: { requirement: { type: 'string', minLength: 1 }, name: { type: 'string' }, template: { type: 'string' } } },
    requestContentType: 'application/x-www-form-urlencoded',
    responseSchema: { type: 'object', required: ['ok', 'route', 'toast'], properties: { ok: { type: 'boolean' }, route: { type: 'string' }, toast: { type: 'string' } } },
    errorResponseSchema: { type: 'object', required: ['error', 'toast'], properties: { error: { type: 'string' }, toast: { type: 'string' } } },
    statusCodes: [200, 400],
    businessMeaning: '用户提出修改需求后先生成一份草稿方案，确认后再落盘（避免 AI 直接改坏线上项目）',
    useWhen: 'AI 辅助修改项目需要“先草拟、后审批”的两阶段安全流程时',
  },
  {
    operationId: 'list-projects', method: 'GET', path: '/api/projects', summary: '分页列出项目列表', tags: ['projects'],
    authRequired: true, idempotent: true,
    responseSchema: { type: 'object', required: ['items', 'total'], properties: { items: { type: 'array', items: { type: 'object', required: ['id', 'slug', 'name'] } }, total: { type: 'integer' } } },
    statusCodes: [200, 401],
    businessMeaning: '获取当前账号可见的项目清单', useWhen: '多项目控制台首页展示项目列表（目标态规范）',
  },
  {
    operationId: 'create-project', method: 'POST', path: '/api/projects', summary: '创建新项目', tags: ['projects'],
    authRequired: true, idempotent: false,
    requestBodySchema: { type: 'object', required: ['name', 'archetypeId'], properties: { name: { type: 'string', minLength: 1 }, archetypeId: { type: 'string' }, slug: { type: 'string' } } },
    responseSchema: { type: 'object', required: ['id', 'slug'], properties: { id: { type: 'string' }, slug: { type: 'string' } } },
    statusCodes: [201, 400, 401, 409],
    businessMeaning: '把用户想做的应用登记为一个正式项目并分配唯一标识', useWhen: '用户在向导里填完应用意图后点击创建',
  },
];

export const AUTHZ_POLICY_SPECS: readonly AuthzPolicySpec[] = [
  {
    policyId: 'loopback-anonymous-read', effect: 'allow', roles: ['anonymous'], resourcePattern: '/api/(health|context|navigation|data|page|overlay)', actions: ['GET'],
    conditionExpression: "request.clientIp == '127.0.0.1' || request.clientIp == '::1'", priority: 100,
    businessMeaning: '本机自用模式下允许本机免登录读取数据，但公网访问不适用此豁免',
    useWhen: '应用仅监听 127.0.0.1 本地回环时的默认便利策略（开公网后必须关闭或叠加鉴权）',
  },
  {
    policyId: 'authenticated-tenant-write', effect: 'allow', roles: ['owner', 'admin', 'agent'], resourcePattern: 'api:/api/*', actions: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    conditionExpression: 'principal.tenantId == resource.tenantId', priority: 50,
    businessMeaning: '只有登录用户且属于自己团队的数据才允许修改（ABAC 多租户隔离）',
    useWhen: '多人协作、团队或 SaaS 应用保护各客户数据互不串看',
  },
  {
    policyId: 'cross-tenant-deny', effect: 'deny', roles: ['*'], resourcePattern: '*', actions: ['*'],
    conditionExpression: 'resource.tenantId != null && principal.tenantId != resource.tenantId', priority: 10,
    businessMeaning: '最高优先级兜底铁律：跨租户访问一律拒绝', useWhen: '任何多租户系统都必须配置的显式 Deny 兜底策略',
  },
];

const aiMessageSchema = {
  type: 'object', required: ['role', 'content'],
  properties: { role: { type: 'string', enum: ['system', 'user', 'assistant', 'tool'] }, content: { type: ['string', 'array'] } },
} as const;

export const EXTERNAL_PORT_SPECS: readonly ExternalPortSpec[] = [
  {
    category: 'object-storage', portId: 'external.object-storage', capabilities: ['multipart-upload', 'presigned-url', 'lifecycle-policy'],
    operations: [
      { name: 'putObject', inputSchema: { type: 'object', required: ['bucket', 'key', 'body'], properties: { bucket: { type: 'string' }, key: { type: 'string' }, contentType: { type: 'string' } } }, outputSchema: { type: 'object', required: ['etag'], properties: { etag: { type: 'string' } } }, semantics: '上传二进制对象（图片、安装包、备份）' },
      { name: 'createPresignedDownloadUrl', inputSchema: { type: 'object', required: ['bucket', 'key', 'expiresInSeconds'], properties: { expiresInSeconds: { type: 'integer', minimum: 1, maximum: 604800 } } }, outputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } }, semantics: '生成带过期时间的临时下载直链，不把存储桶公开' },
    ],
    businessMeaning: '海量文件柜（阿里云 OSS、S3、Cloudflare R2）：图片、压缩包、大文件不放数据库里',
    useWhen: '用户上传附件图片、导出大压缩包、静态资源分发时',
  },
  {
    category: 'identity-authn', portId: 'external.identity-authn', capabilities: ['oidc-authorization-code', 'saml-sso', 'mfa-totp', 'session-jwt'],
    operations: [
      { name: 'verifyToken', inputSchema: { type: 'object', required: ['token'], properties: { token: { type: 'string' } } }, outputSchema: { type: 'object', required: ['subject'], properties: { subject: { type: 'string' }, roles: { type: 'array', items: { type: 'string' } } } }, semantics: '校验登录令牌签名与有效期并解析用户身份' },
      { name: 'createAuthorizationUrl', inputSchema: { type: 'object', required: ['redirectUri', 'state'], properties: { redirectUri: { type: 'string' }, state: { type: 'string' } } }, outputSchema: { type: 'object', required: ['url'], properties: { url: { type: 'string' } } }, semantics: '生成标准 OAuth2/OIDC 登录跳转链接' },
    ],
    businessMeaning: '登录门岗：把“你是谁”交给专业身份认证服务（微信/GitHub/Google/企业微信扫码登录）',
    useWhen: '开公网或多人使用的应用绝不要自己手搓密码加密，接标准 OIDC 身份源',
  },
  {
    category: 'payment-gateway', portId: 'external.payment-gateway', capabilities: ['payment-intent', 'refund', 'webhook-signature-verify', 'idempotency-key'],
    operations: [
      { name: 'createPaymentIntent', inputSchema: { type: 'object', required: ['amountMinor', 'currency', 'orderId', 'idempotencyKey'], properties: { amountMinor: { type: 'integer', minimum: 1 }, currency: { type: 'string', pattern: '^[A-Z]{3}$' }, orderId: { type: 'string' }, idempotencyKey: { type: 'string' } } }, outputSchema: { type: 'object', required: ['paymentIntentId', 'clientSecret'], properties: { paymentIntentId: { type: 'string' }, clientSecret: { type: 'string' } } }, semantics: '创建支付意向（金额用最小货币单位分，避免浮点误差）' },
      { name: 'refund', inputSchema: { type: 'object', required: ['paymentIntentId', 'amountMinor'], properties: { paymentIntentId: { type: 'string' }, amountMinor: { type: 'integer', minimum: 1 } } }, outputSchema: { type: 'object', required: ['refundId', 'status'], properties: { refundId: { type: 'string' }, status: { type: 'string' } } }, semantics: '按原支付单发起退款' },
    ],
    businessMeaning: '收银台接口：下单收钱、退款、接收支付结果回调，必须用幂等键防重复扣款',
    useWhen: '产品涉及订阅收费、按次付费或在线商城订单时',
  },
  {
    category: 'email-delivery', portId: 'external.email-delivery', capabilities: ['transactional-email', 'template-render', 'bounce-webhook'],
    operations: [
      { name: 'sendTransactional', inputSchema: { type: 'object', required: ['to', 'templateId', 'variables'], properties: { to: { type: 'string', format: 'email' }, templateId: { type: 'string' }, variables: { type: 'object' } } }, outputSchema: { type: 'object', required: ['messageId'], properties: { messageId: { type: 'string' } } }, semantics: '发送事务性邮件（验证码、账单、密码重置）' },
    ],
    businessMeaning: '可靠发信通道：发验证码、账单通知和找回密码邮件，避开垃圾箱信誉问题',
    useWhen: '需要邮箱验证、账单通知或系统告警邮件时',
  },
  {
    category: 'message-queue', portId: 'external.message-queue', capabilities: ['at-least-once-delivery', 'dead-letter-queue', 'topic-routing', 'delayed-retry'],
    operations: [
      { name: 'publish', inputSchema: { type: 'object', required: ['topic', 'payload'], properties: { topic: { type: 'string' }, payload: { type: 'object' }, delaySeconds: { type: 'integer', minimum: 0 } } }, outputSchema: { type: 'object', required: ['messageId'], properties: { messageId: { type: 'string' } } }, semantics: '投递一条异步消息到主题队列' },
      { name: 'ack', inputSchema: { type: 'object', required: ['messageId'], properties: { messageId: { type: 'string' } } }, outputSchema: { type: 'boolean' }, semantics: '消费者确认消息已处理完成' },
    ],
    businessMeaning: '任务中转站：把耗时活（发邮件、视频转码、AI 批量生成）丢进队列后台慢慢干，不卡住网页响应',
    useWhen: '耗时超过 1 秒的后台任务、削峰填谷或跨服务事件通知',
  },
  {
    category: 'ai-model-gateway', portId: 'external.ai-model-gateway',
    capabilities: ['text-generation', 'multimodal-vision', 'structured-output-json-schema', 'function-calling', 'streaming-tokens', 'token-usage-metering'],
    operations: [
      {
        name: 'completeChat',
        inputSchema: {
          type: 'object', required: ['model', 'messages'],
          properties: {
            model: { type: 'string' },
            messages: { type: 'array', minItems: 1, items: aiMessageSchema },
            responseFormat: { type: 'object', properties: { type: { type: 'string', enum: ['text', 'json_object', 'json_schema'] }, jsonSchema: { type: 'object' } } },
            tools: { type: 'array', items: { type: 'object', required: ['name', 'parameters'], properties: { name: { type: 'string' }, description: { type: 'string' }, parameters: { type: 'object' } } } },
          },
        },
        outputSchema: {
          type: 'object', required: ['content', 'finishReason'],
          properties: {
            content: { type: 'string' },
            finishReason: { type: 'string', enum: ['stop', 'length', 'tool_calls', 'content_filter'] },
            toolCalls: { type: 'array', items: { type: 'object', required: ['id', 'name', 'argumentsJson'], properties: { id: { type: 'string' }, name: { type: 'string' }, argumentsJson: { type: 'string' } } } },
            usage: { type: 'object', properties: { inputTokens: { type: 'integer' }, outputTokens: { type: 'integer' } } },
          },
        },
        semantics: '统一大模型对话补全：支持工具调用（Function Calling）与 JSON Schema 结构化输出约束',
      },
    ],
    businessMeaning: 'AI 大脑插座：让平台用统一契约调用各家大模型（写代码、读图理解、按固定 JSON 格式输出、调用工具函数）',
    useWhen: '产品功能本身包含 AI 对话、AI 生成界面/代码、识图或结构化抽取时',
  },
];

function entityRef(id: string): ModelRef { return modelRef('backend', 'DataEntity', id); }
function storagePortRef(id: string): ModelRef { return modelRef('backend', 'StoragePort', id); }
function policyRef(id: string): ModelRef { return modelRef('backend', 'AuthzPolicy', id); }

export function loadBackendSpecificationFragment(): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  for (const e of DATA_ENTITY_SPECS) {
    nodes.push(specNode({
      ref: entityRef(e.entityId), label: `数据实体规范 · ${e.entityId}`, summary: `${e.fields.length} 字段 / ${e.indexes.length} 索引 / 敏感级 ${e.sensitivity}`,
      businessMeaning: e.businessMeaning, useWhen: e.useWhen,
      source: { path: SPEC_FILE, selector: `DataEntity:${e.entityId}` },
    }, e));
    edges.push(modelEdge(entityRef(e.entityId), 'storesIn', storagePortRef(e.sensitivity === 'pii' ? 'transactional-store' : 'record-store')));
  }

  for (const m of MIGRATION_SPECS) {
    nodes.push(specNode({
      ref: modelRef('backend', 'Migration', m.migrationId), label: `迁移规范 · ${m.migrationId}`, summary: `${m.strategy}（${m.steps.length} 步零停机流程）`,
      businessMeaning: m.businessMeaning, useWhen: m.useWhen,
      source: { path: SPEC_FILE, selector: `Migration:${m.migrationId}` },
    }, m));
    edges.push(modelEdge(modelRef('backend', 'Migration', m.migrationId), 'requires', entityRef(m.entityId)));
  }

  for (const sp of STORAGE_PORT_SPECS) {
    nodes.push(specNode({
      ref: storagePortRef(sp.portId), label: `存储端口规范 · ${sp.portId}`, summary: `能力档位：${sp.capabilities.join(', ')}`,
      businessMeaning: sp.businessMeaning, useWhen: sp.useWhen,
      source: { path: sp.portId === 'record-store' ? 'platform/public/contracts/storage-port/src/port.ts' : SPEC_FILE, selector: `StoragePort:${sp.portId}` },
    }, sp));
  }

  for (const p of AUTHZ_POLICY_SPECS) {
    nodes.push(specNode({
      ref: policyRef(p.policyId), label: `授权策略规范 · ${p.policyId}`, summary: `${p.effect} ${p.roles.join('/')} on ${p.resourcePattern}`,
      businessMeaning: p.businessMeaning, useWhen: p.useWhen,
      source: { path: SPEC_FILE, selector: `AuthzPolicy:${p.policyId}` },
    }, p));
  }

  for (const api of API_OPERATION_SPECS) {
    nodes.push(specNode({
      ref: modelRef('backend', 'ApiOperation', api.operationId), label: `接口契约规范 · ${api.method} ${api.path}`, summary: api.summary,
      businessMeaning: api.businessMeaning, useWhen: api.useWhen,
      source: { path: SPEC_FILE, selector: `ApiOperation:${api.operationId}` },
    }, api));
    if (api.authRequired) edges.push(modelEdge(modelRef('backend', 'ApiOperation', api.operationId), 'requires', policyRef('authenticated-tenant-write')));
  }

  for (const ep of EXTERNAL_PORT_SPECS) {
    nodes.push(specNode({
      ref: modelRef('backend', 'ExternalPort', ep.category), label: `外部端口规范 · ${ep.category}`, summary: `${ep.operations.length} 个操作 / 能力：${ep.capabilities.slice(0, 3).join('、')}`,
      businessMeaning: ep.businessMeaning, useWhen: ep.useWhen,
      source: { path: SPEC_FILE, selector: `ExternalPort:${ep.category}` },
    }, ep));
  }

  for (const ev of EVENT_CONTRACT_SPECS) {
    nodes.push(specNode({
      ref: modelRef('backend', 'EventContract', ev.contractId), label: `事件契约规范 · ${ev.topic}`,
      summary: `${ev.transport} / ${ev.topic}`,
      businessMeaning: ev.businessMeaning, useWhen: ev.useWhen,
      source: { path: SPEC_FILE, selector: `EventContract:${ev.contractId}` },
    }, ev));
  }

  for (const wf of WORKFLOW_STATE_MACHINE_SPECS) {
    nodes.push(specNode({
      ref: modelRef('backend', 'WorkflowStateMachine', wf.machineId), label: `状态机规范 · ${wf.title}`,
      summary: `${wf.states.length} 个状态（初始 ${wf.initialState}）/ ${wf.transitions.length} 条迁移`,
      businessMeaning: wf.businessMeaning, useWhen: wf.useWhen,
      source: { path: SPEC_FILE, selector: `WorkflowStateMachine:${wf.machineId}` },
    }, wf));
  }

  return { group: 'backend', nodes, edges };
}

