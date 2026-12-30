/**
 * 无独立视觉界面的模型规范 → 契约交互小演示（纯渲染、零 node 依赖）：
 * - 所有状态、迁移、字段、角色、步骤均读取模型节点真实 `model` 契约负载，不编造规则；
 * - 可点交互通过 `<a href>` 改 URL 查询参数实现，服务端渲染、客户端接管、静态导出同一行为。
 */
import * as React from 'react';
import type { LiveModelPresetRow, LiveModelSpecCard } from '../../model/live-model-overview.ts';
import type { ThemeToken } from '../../app/showcase/model/projection.ts';
import type { TargetConfig } from '../../public/contracts/model-system/src/index.ts';
import { dimensionDisplayLabel } from './models-switch-preview.ts';
import { cleanSpecLabel } from './model-taxonomy.ts';

const h = React.createElement;

export interface ContractDemoProps {
  readonly card: LiveModelSpecCard;
  readonly model: Record<string, unknown> | null;
  readonly themeTokens: readonly ThemeToken[];
  readonly switchTarget: TargetConfig;
  readonly params: Readonly<Record<string, string>>;
  readonly presets: readonly LiveModelPresetRow[];
  readonly hrefWith: (patch: Readonly<Record<string, string | undefined>>) => string;
  readonly componentSurface?: readonly string[];
  readonly componentStates?: readonly string[];
}

/** 12 个模型语义令牌对应的平台真实 CSS 变量（存在性由测试对照主题 token 校验）。 */
export const DESIGN_TOKEN_VAR_NAMES: Readonly<Record<string, string>> = Object.freeze({
  'surface-base': '--kw-s-color-surface-canvas',
  'surface-elevated': '--kw-s-color-surface-raised',
  'text-primary': '--kw-s-color-label-primary',
  'text-secondary': '--kw-s-color-label-secondary',
  'border-subtle': '--kw-s-color-border-l1',
  'action-primary-bg': '--kw-s-color-brand-fill',
  'action-danger-bg': '--kw-s-color-state-danger',
  'focus-ring': '--kw-s-color-focus-ring',
  'space-control-inline': '--kw-s-space-inline',
  'radius-control': '--kw-s-radius-control',
  'font-body-size': '--kw-s-font-body',
  'motion-fast': '--kw-s-motion-duration-fast',
});

const FIELD_LABELS: Readonly<Record<string, string>> = {
  effect: '规则效力', roles: '适用角色', resourcePattern: '资源范围', actions: '动作范围', conditionExpression: '生效条件表达式', priority: '优先级',
  portId: '端口标识', portVersion: '契约版本', capabilities: '能力清单', category: '外部能力类别', topic: '事件主题', transport: '传输方式',
  payloadSchema: '消息负载结构', responseSchema: '响应数据结构', method: 'HTTP 方法', path: '请求路径', authRequired: '是否需要登录', idempotent: '重复调用是否安全',
  statusCodes: '可能返回的状态码', sensitivity: '敏感级别', tableName: '数据库表名', entityId: '数据实体', strategy: '迁移策略', steps: '执行步骤', reversible: '是否可回滚', rollbackPlan: '回滚方案',
  targetKind: '部署目标类型', supportsProcessModels: '支持的进程模型', supportedHostingLocations: '支持的托管位置',
  exposureId: '网络暴露标识', reachability: '可达范围', hostingLocation: '所在位置', requiresTls: '要求 HTTPS 加密', requiresPublicAuthz: '要求公网鉴权保护',
  processModel: '进程模型', runtimeEnv: '运行环境', statePersistence: '状态持久化方式', topologyId: '拓扑标识',
  pipelineId: '渲染管线标识', serverRenderAtRequest: '请求时服务端渲染', prerenderAtBuild: '构建期预渲染', clientRender: '浏览器端渲染', streaming: '流式输出', hydration: '客户端接管方式', requiresLongRunningServer: '需要常驻服务器', seoIndexable: '可被搜索引擎收录',
  frameworkId: '框架标识', componentModel: '组件组织方式', reactivityModel: '响应式更新机制', supportsServerRendering: '支持服务端渲染', supportsPartialHydration: '支持局部接管',
  embeddingId: '嵌入方式标识', isolationLevel: '隔离级别', layoutParadigm: '布局范式', slotIds: '声明的槽位', responsiveStrategy: '窄屏适配策略',
  tokenName: '语义令牌名', tokenType: '令牌类型', semanticGroup: '所属分组', modeSupport: '支持模式',
  themeId: '主题标识', supportedModes: '支持主题模式', coveredTokenGroups: '覆盖令牌组',
  archetypeId: '项目原型标识', deliveryForms: '交付形态', needsBackend: '需要后端服务', needsLongRunningServer: '需要常驻服务进程', defaultStoragePortId: '默认存储端口',
  templateId: '模板标识', pagePurpose: '页面用途', requiredSlotIds: '必需槽位', requiredUiStates: '必需页面状态',
  contractId: '契约标识', machineId: '状态机标识', title: '名称', policyId: '策略标识', migrationId: '迁移标识', operationId: '接口标识', summary: '摘要', tags: '标签', businessMeaning: '业务含义', useWhen: '适用时机',
};

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function s(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return fallback;
}
function sa(v: unknown): string[] {
  return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
}
function yesNo(v: unknown): string {
  return v === true ? '是' : v === false ? '否' : '未声明';
}
function formatVal(v: unknown): string {
  if (v === true) return '是';
  if (v === false) return '否';
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : String(x))).join('、');
  if (isRecord(v)) return JSON.stringify(v);
  return s(v, '—');
}

const panelStyle: React.CSSProperties = {
  border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l1)',
  borderRadius: 'var(--kw-s-radius-panel, 10px)',
  background: 'var(--kw-s-color-surface-panel)',
  padding: '14px 16px',
  display: 'grid',
  gap: '10px',
};
const boxStyle: React.CSSProperties = {
  border: 'var(--kw-s-border-hairline) solid var(--kw-s-color-border-l2)',
  borderRadius: '8px',
  padding: '10px 12px',
  background: 'var(--kw-s-color-surface-canvas)',
  display: 'grid',
  gap: '4px',
};

function badge(text: string, tone: 'ok' | 'warn' | 'muted' = 'muted'): React.ReactElement {
  return h('span', { className: `aw-ov-chip is-${tone}` }, text);
}

function pillLink(href: string, label: string, active: boolean, extra: Record<string, unknown> = {}): React.ReactElement {
  return h('a', {
    key: label, href,
    style: {
      display: 'inline-flex', alignItems: 'center', gap: '4px', padding: '5px 11px', borderRadius: '999px',
      fontSize: '13px', textDecoration: 'none', cursor: 'pointer',
      fontWeight: active ? 600 : 400,
      color: active ? 'var(--kw-s-color-label-brand)' : 'var(--kw-s-color-label-primary)',
      border: `1px solid ${active ? 'var(--kw-s-color-border-brand)' : 'var(--kw-s-color-border-l2)'}`,
      background: active ? 'var(--kw-s-color-brand-soft)' : 'var(--kw-s-color-surface-canvas)',
    },
    ...extra,
  }, label);
}

function fieldTable(rows: ReadonlyArray<{ name: string; type?: string; required?: boolean; desc?: string; extra?: string }>): React.ReactElement {
  const thStyle: React.CSSProperties = { padding: '6px 8px', borderBottom: '1px solid var(--kw-s-color-border-l1)', color: 'var(--kw-s-color-label-secondary)', fontWeight: 500 };
  const tdStyle: React.CSSProperties = { padding: '7px 8px', borderBottom: '1px solid var(--kw-s-color-border-l1)' };
  const headerRow = h('tr', null, ['字段', '类型', '要求', '说明'].map((label) => h('th', { key: label, style: thStyle }, label)));
  const bodyRows = rows.map((r) => h('tr', { key: r.name },
    h('td', { style: tdStyle },
      h('code', { style: { fontSize: '12px' } }, r.name),
      r.extra ? h('span', { className: 'kw-muted', style: { marginLeft: '6px', fontSize: '11px' } }, r.extra) : null),
    h('td', { style: { ...tdStyle, color: 'var(--kw-s-color-label-secondary)' } }, r.type ?? 'object'),
    h('td', { style: tdStyle }, r.required ? badge('必填', 'warn') : h('span', { className: 'kw-muted' }, '可选')),
    h('td', { style: { ...tdStyle, color: 'var(--kw-s-color-label-secondary)' } }, r.desc ?? '')));
  const table = h('table', { style: { width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'left' } },
    h('thead', null, headerRow),
    h('tbody', null, bodyRows));
  return h('div', { className: 'aw-table-wrap', style: { overflowX: 'auto' } }, table);
}

function schemaFields(schema: unknown): Array<{ name: string; type?: string; required?: boolean; desc?: string }> {
  if (!isRecord(schema) || !isRecord(schema['properties'])) return [];
  const required = new Set(sa(schema['required']));
  return Object.entries(schema['properties']).map(([name, raw]) => {
    const info = isRecord(raw) ? raw : {};
    const type = Array.isArray(info['type']) ? info['type'].map(String).join(' | ') : s(info['type'], 'object');
    return { name, type, required: required.has(name), desc: s(info['description']) };
  });
}

function renderUpstreamFlow(card: LiveModelSpecCard, switchTarget: TargetConfig, hasTrialOverride: boolean): React.ReactElement {
  const arrow = h('span', { 'aria-hidden': 'true', style: { color: 'var(--kw-s-color-label-tertiary)', fontSize: '16px', alignSelf: 'center' } }, '→');
  return h('div', { 'data-model-relation-flow': '' },
    h('div', { className: 'kw-muted', style: { fontSize: '12px', marginBottom: '8px' } }, '它在链路里的位置：左边谁用它，中间是哪条标准契约，右边接哪些代码实现位'),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'stretch' } },
      h('div', { style: { ...boxStyle, flex: '1 1 150px', maxWidth: '230px' } },
        h('strong', { style: { fontSize: '13px' } }, '上游使用方'), h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, UPSTREAM_LABEL[card.kind] ?? '上层业务代码')),
      arrow,
      h('div', { style: { ...boxStyle, flex: '1 1 160px', borderColor: 'var(--kw-s-color-border-brand)', background: 'var(--kw-s-color-brand-soft)' } },
        h('strong', { style: { fontSize: '13px' } }, '标准契约位'), h('span', { style: { fontSize: '12px' } }, card.label.replace(/^[^·]{1,14}规范\s*·\s*/, ''))),
      arrow,
      card.realizations.length > 0
        ? h('div', { style: { flex: '2 1 240px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
            ...card.realizations.map((r) => h('div', {
              key: r.refKey,
              title: `实现位：${r.refKey}`,
              style: {
                ...boxStyle, flex: '1 1 120px', padding: '7px 10px', fontSize: '12px',
                borderStyle: r.status === 'available' ? 'solid' : 'dashed',
                opacity: r.status === 'available' ? 1 : 0.82,
              },
            }, h('span', { style: { color: r.status === 'available' ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-label-tertiary)' } }, r.status === 'available' ? '● ' : '○ '), cleanSpecLabel(r.label))))
        : h('div', { style: { ...boxStyle, flex: '1 1 200px', borderStyle: 'dashed' } }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '实现位待落地（见右侧说明与下方差距清单）'))),
    h('div', { className: 'kw-muted', style: { fontSize: '12px', marginTop: '8px' } },
      `${hasTrialOverride ? '试算目标组合（仅页面试算，未改动项目代码）' : '页面试算起点基准（预设组合，非项目当前落盘配置）'}：框架 ${dimensionDisplayLabel(switchTarget.framework)} · 渲染 ${dimensionDisplayLabel(switchTarget.renderMode)} · 存储 ${dimensionDisplayLabel(switchTarget.storage)} · 部署 ${dimensionDisplayLabel(switchTarget.deployTarget)}（下方试算区可实时切换）`));
}

const UPSTREAM_LABEL: Readonly<Record<string, string>> = {
  ProjectArchetype: '你要创建的软件产品',
  ShellEmbedding: '应用外壳与宿主',
  ApiOperation: '前端页面 / 外部调用方',
  DataEntity: '业务功能与存储端口',
  Migration: '数据库版本升级流程',
  StoragePort: '业务后端代码（只认接口不认库）',
  AuthzPolicy: '外部请求 / 页面操作',
  ExternalPort: '业务代码（只认端口接口）',
  EventContract: '模块与外壳广播方',
  WorkflowStateMachine: '用户操作或系统事件',
  RenderPipeline: '用户浏览器访问请求',
  RuntimeTopology: '平台运行宿主与部署包',
  NetworkExposure: '尝试访问它的浏览器或设备',
  DeploymentTargetSpec: '构建打包后的产物',
};

function renderStateMachineDemo(props: ContractDemoProps, model: Record<string, unknown>): React.ReactElement {
  const states = sa(model['states']);
  const initial = s(model['initialState'], states[0] ?? '');
  const requested = props.params['mNode'];
  const current = requested && states.includes(requested) ? requested : initial;
  const terminals = sa(model['terminalStates']);
  const transitions = (Array.isArray(model['transitions']) ? model['transitions'] : []).filter(isRecord);
  const enabled = transitions.filter((t) => s(t['from']) === current);
  const disabled = transitions.filter((t) => s(t['from']) !== current);
  return h('section', { ...panelStyle, 'data-fsm-demo': '', 'data-fsm-state': current },
    h('div', null,
      h('strong', { style: { fontSize: '14px' } }, `状态机互动：当前处在「${current}」状态`),
      h('p', { className: 'kw-muted', style: { margin: '4px 0 0', fontSize: '12px' } }, '点下面亮着的事件按钮，状态机会严格按契约里声明的迁移规则跳转（不在当前状态允许的事件不可触发）。')),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
      ...states.map((st, i) => h(React.Fragment, { key: st },
        i > 0 ? h('span', { className: 'kw-muted', 'aria-hidden': 'true' }, '·') : null,
        h('div', {
          style: {
            padding: '8px 14px', borderRadius: '8px', fontSize: '14px', fontWeight: st === current ? 700 : 500,
            border: `${st === current ? '2px' : '1px'} solid ${st === current ? 'var(--kw-s-color-border-brand)' : 'var(--kw-s-color-border-l2)'}`,
            background: st === current ? 'var(--kw-s-color-brand-soft)' : 'var(--kw-s-color-surface-canvas)',
          },
        }, st, st === initial ? h('span', { className: 'kw-muted', style: { fontSize: '11px', marginLeft: '6px' } }, '初始') : null,
          terminals.includes(st) ? h('span', { className: 'kw-muted', style: { fontSize: '11px', marginLeft: '6px' } }, '终态') : null)))),
    h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' } },
      enabled.length > 0
        ? enabled.map((t) => pillLink(props.hrefWith({ mNode: s(t['to']) }), `触发事件 ${s(t['event'])} → 进入 ${s(t['to'])}`, true, {
            'data-fsm-event': s(t['event']), style: {
              display: 'inline-flex', padding: '7px 13px', borderRadius: '8px', fontSize: '13px', textDecoration: 'none', fontWeight: 600,
              color: '#fff', background: 'var(--kw-s-color-brand-fill)', border: '1px solid var(--kw-s-color-brand-fill)',
            },
          }))
        : h('span', { className: 'kw-muted', style: { fontSize: '13px' } }, '当前状态没有声明可触发的后续事件'),
      current !== initial ? pillLink(props.hrefWith({ mNode: undefined }), '回到初始状态', false) : null),
    disabled.length > 0
      ? h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `其他状态下的事件（此刻不可触发）：${disabled.map((t) => `${s(t['event'])}（须处于 ${s(t['from'])}）`).join('；')}`)
      : null);
}

function renderAuthzDemo(props: ContractDemoProps, model: Record<string, unknown>): React.ReactElement {
  const declaredRoles = sa(model['roles']);
  const demoRoles = declaredRoles.length > 0 && !declaredRoles.includes('*')
    ? declaredRoles
    : ['anonymous（未登录访客）', 'member（租户普通成员）', 'tenant-admin（租户管理员）'];
  const activeRole = demoRoles.includes(props.params['mRole'] ?? '') ? props.params['mRole']! : demoRoles[0]!;
  const effect = s(model['effect'], 'deny');
  const deny = effect === 'deny';
  const matched = declaredRoles.includes('*') || declaredRoles.includes(activeRole);
  return h('section', { ...panelStyle, 'data-authz-demo': '', 'data-authz-effect': effect, 'data-authz-role': activeRole },
    h('div', { style: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' } },
      h('strong', { style: { fontSize: '14px' } }, '权限策略规则卡'),
      badge(deny ? '命中即拒绝（DENY）' : '命中即允许（ALLOW）', deny ? 'warn' : 'ok'),
      h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `优先级 ${s(model['priority'], '0')}`)),
    h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' } },
      h('div', { style: boxStyle }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '适用角色 roles'), h('strong', null, declaredRoles.join('、') || '未声明')),
      h('div', { style: boxStyle }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '资源范围 resourcePattern'), h('strong', null, s(model['resourcePattern'], '*'))),
      h('div', { style: boxStyle }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '动作范围 actions'), h('strong', null, sa(model['actions']).join('、') || '*'))),
    h('div', { style: boxStyle },
      h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '生效条件表达式（契约原样展示）'),
      h('code', { style: { fontSize: '12px', wordBreak: 'break-all' } }, s(model['conditionExpression'], '无额外条件表达式'))),
    h('div', null,
      h('div', { className: 'kw-muted', style: { fontSize: '12px', marginBottom: '6px' } }, '选一个演示角色，看这条规则的角色范围是否覆盖它：'),
      h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } },
        ...demoRoles.map((r) => pillLink(props.hrefWith({ mRole: r }), r, r === activeRole, { 'data-authz-role-option': r })))),
    h('p', { style: { margin: 0, fontSize: '13px', fontWeight: 500 } },
      matched
        ? `结论：所选角色落在本策略适用角色内，若同时满足上方条件表达式，将执行【${deny ? '拒绝访问' : '允许访问'}】。`
        : `结论：所选角色不在本策略适用角色内，本条规则不直接命中。`),
    h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } },
      '说明：这里展示的是契约声明的规则匹配关系，不是运行时鉴权引擎的实时裁决结果；平台本地模式当前为免登录访问，公网开放前必须配齐鉴权策略实现。'));
}

function renderPortOperations(model: Record<string, unknown>, kind: string): React.ReactElement {
  const ops = (Array.isArray(model['operations']) ? model['operations'] : []).filter(isRecord);
  const caps = sa(model['capabilities']);
  return h('section', { ...panelStyle, 'data-port-demo': '' },
    h('div', { style: { display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' } },
      h('strong', { style: { fontSize: '14px', marginRight: '4px' } }, kind === 'StoragePort' ? '统一存储插座开放的方法' : '外部能力端口开放的方法'),
      ...caps.map((c) => h('span', { key: c, className: 'kw-muted', style: { fontSize: '11px' } }, `[${c}]`))),
    h('div', { style: { display: 'grid', gap: '8px' } },
      ...ops.map((op) => {
        const input = isRecord(op['inputSchema']) ? op['inputSchema'] : {};
        const out = isRecord(op['outputSchema']) ? op['outputSchema'] : {};
        const req = sa(input['required']);
        const outType = Array.isArray(out['type']) ? out['type'].map(String).join(' | ') : s(out['type'], 'object');
        return h('div', { key: s(op['name']), style: boxStyle },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', alignItems: 'center' } },
            h('strong', { style: { fontSize: '13px' } }, h('code', { style: { fontSize: '13px' } }, s(op['name']))),
            h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `必填入参：${req.join(', ') || '无'} · 返回：${outType}`)),
          h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-secondary)' } }, s(op['semantics'])));
      })));
}

function renderGenericContractFacts(model: Record<string, unknown>): React.ReactElement | null {
  const skip = new Set(['businessMeaning', 'useWhen', 'title', 'steps', 'fields', 'operations', 'transitions', 'slotIds', 'coveredTokenGroups', 'supportedModes', 'capabilities']);
  const entries = Object.entries(model).filter(([k, v]) => !skip.has(k) && (typeof v !== 'object' || Array.isArray(v))).slice(0, 6);
  if (entries.length === 0) return null;
  return h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' } },
    ...entries.map(([k, v]) => h('div', { key: k, style: boxStyle },
      h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, FIELD_LABELS[k] ?? k),
      h('strong', { style: { fontSize: '13px', fontWeight: 600, wordBreak: 'break-word' } }, formatVal(v)))));
}

/** 主入口：按 kind 分派专属交互演示；所有内容均投影自 `model` 负载。 */
export function renderContractDemo(props: ContractDemoProps): React.ReactElement {
  const { card, model, themeTokens, presets } = props;
  if (!model) {
    return h('section', { ...panelStyle, 'data-contract-demo': card.kind },
      h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '13px' } }, '当前未提供该规范的契约负载数据，仅展示右侧实现挂接状态。'));
  }

  let body: React.ReactElement | null = null;
  switch (card.kind) {
    case 'Component': {
      const surface = props.componentSurface ?? [];
      const states = props.componentStates ?? [];
      body = h('section', { ...panelStyle, 'data-component-surface-demo': '' },
        h('div', null,
          h('strong', { style: { fontSize: '14px' } }, '组件公开面（真实 manifest / 入口声明）'),
          h('p', { className: 'kw-muted', style: { margin: '4px 0 0', fontSize: '12px' } }, '该组件模型规范与代码资产已存在，尚未登记独立活样例预览故事；这里如实展示它的公开入口，不编造预览画面。')),
        states.length > 0 ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px' } }, ...states.map((st) => badge(st))) : null,
        h('ul', { style: { margin: 0, paddingLeft: '18px', display: 'grid', gap: '6px', fontSize: '12px' } },
          ...surface.map((line, i) => h('li', { key: `${i}` }, line))));
      break;
    }
    case 'DesignToken': {
      const varName = DESIGN_TOKEN_VAR_NAMES[card.name];
      const token = varName ? themeTokens.find((t) => t.name === varName) : undefined;
      body = h('section', { ...panelStyle, 'data-contract-demo': 'DesignToken' },
        h('div', null,
          h('strong', { style: { fontSize: '14px' } }, token ? `真实令牌值预览：${token.label}（${token.name}）` : `语义令牌声明：${s(model['tokenName'], card.name)}`),
          h('p', { className: 'kw-muted', style: { margin: '4px 0 0', fontSize: '12px' } }, '下方画布是该令牌驱动的真实外壳活样例；切换右上角浅色/深色可立刻看到令牌在真实界面上的效果。')),
        token
          ? h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '14px', alignItems: 'center' } },
              ['light', 'dark'].map((mode) => {
                const val = mode === 'light' ? token.light : token.dark;
                const isColor = (val ?? '').startsWith('#') || (val ?? '').startsWith('rgb');
                return h('div', { key: mode, style: { ...boxStyle, minWidth: '220px' } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
                    h('span', {
                      style: {
                        width: '34px', height: '26px', borderRadius: '6px', flex: 'none',
                        border: '1px solid var(--kw-s-color-border-l1)',
                        ...(isColor ? { background: val } : { background: 'var(--kw-s-color-surface-canvas)', boxShadow: mode === 'light' ? val : undefined, fontSize: '11px', display: 'flex', alignItems: 'center', justifyContent: 'center' }),
                      },
                    }, isColor ? null : 'Aa'),
                    h('div', null,
                      h('div', { className: 'kw-muted', style: { fontSize: '11px' } }, mode === 'light' ? '浅色模式值' : '深色模式值'),
                      h('code', { style: { fontSize: '11px', wordBreak: 'break-all' } }, val ?? '未设置'))));
              }))
          : null,
        token ? null : h('p', { className: 'kw-muted', style: { margin: 0, fontSize: '12px' } }, '该语义令牌尚未在主题变量清单里命中同名映射，画布如实展示外壳整体效果，不虚构变量值。'));
      break;
    }
    case 'ProjectArchetype': {
      const needsBackend = model['needsBackend'] === true;
      const needsServer = model['needsLongRunningServer'] === true;
      const layerBoxes = [
        h('div', { key: 'ui', style: { ...boxStyle, borderLeft: '4px solid var(--kw-s-color-brand-fill)' } },
          h('strong', null, '界面层'), h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '浏览器或客户端运行的用户界面（页面模板 + 组件 + 主题）')),
        h('div', { key: 'api', style: { ...boxStyle, borderLeft: `4px solid ${needsBackend ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-border-l2)'}`, opacity: needsBackend ? 1 : 0.6 } },
          h('strong', null, needsBackend ? '后端服务层：需要' : '后端服务层：不需要独立后端'),
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, needsServer ? '需要一台一直运行的服务器进程来处理请求' : '不依赖常驻后端进程，可按静态导出或边缘函数方式交付')),
        h('div', { key: 'data', style: boxStyle },
          h('strong', null, `数据与存储默认端口：${s(model['defaultStoragePortId'], '无固定默认存储')}`),
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `交付形态：${sa(model['deliveryForms']).join('、') || s(model['deliveryForms']) || '按构建预设交付'}`)),
      ];
      const presetCards = presets.map((p) => h('div', { key: p.presetId, style: boxStyle, 'data-preset-id': p.presetId },
        h('strong', { style: { fontSize: '12px' } }, p.question),
        h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-secondary)' } }, p.chosenSummary),
        ...p.reasons.slice(0, 2).map((r, i) => h('div', { key: `${p.presetId}-${i}`, className: 'kw-muted', style: { fontSize: '11px' } }, `理由：${r}`))));
      body = h('section', { ...panelStyle, 'data-contract-demo': 'ProjectArchetype' },
        h('strong', { style: { fontSize: '14px' } }, `应用分层骨架：${s(model['title'], card.name)}`),
        h('div', { style: { display: 'grid', gap: '6px', maxWidth: '560px' } }, layerBoxes),
        presets.length > 0
          ? h('div', { 'data-model-archetype-presets': '', style: { display: 'grid', gap: '8px' } },
              h('div', { style: { fontSize: '12px', fontWeight: 600 } }, '真实选型引擎（solveComposition）对典型业务画像的推导结果：'),
              presetCards)
          : null);
      break;
    }
    case 'WorkflowStateMachine':
      body = renderStateMachineDemo(props, model);
      break;
    case 'AuthzPolicy':
      body = renderAuthzDemo(props, model);
      break;
    case 'StoragePort':
    case 'ExternalPort':
      body = renderPortOperations(model, card.kind);
      break;
    case 'ApiOperation':
      body = h('section', { ...panelStyle, 'data-contract-demo': 'ApiOperation' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' } },
          h('span', { style: { padding: '4px 10px', borderRadius: '6px', fontWeight: 700, fontSize: '13px', color: '#fff', background: s(model['method']) === 'GET' ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-brand-fill)' } }, s(model['method'])),
          h('code', { style: { fontSize: '15px', fontWeight: 700 } }, s(model['path'])),
          h('span', null, s(model['summary']))),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          badge(model['authRequired'] === true ? '调用前必须登录' : '无需登录即可调用', model['authRequired'] === true ? 'warn' : 'muted'),
          badge(model['idempotent'] === true ? '可安全重试（幂等）' : '重复调用有副作用（非幂等）', 'muted')),
        h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `声明的状态码：${sa(model['statusCodes']).map((x) => x).join('、') || formatVal(model['statusCodes'])}`),
        schemaFields(model['responseSchema']).length > 0 ? fieldTable(schemaFields(model['responseSchema'])) : null);
      break;
    case 'DataEntity':
      body = h('section', { ...panelStyle, 'data-contract-demo': 'DataEntity' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('strong', { style: { fontSize: '14px' } }, `数据表 ${s(model['tableName'], card.name)}`), badge(`敏感级别：${s(model['sensitivity'], '未标')}`)),
        fieldTable((Array.isArray(model['fields']) ? model['fields'] : []).filter(isRecord).map((f) => ({
          name: s(f['name']), type: s(f['dataType']), required: f['required'] === true, desc: s(f['description']),
          ...(f['primaryKey'] === true ? { extra: '主键' } : f['unique'] === true ? { extra: '唯一' } : {}),
        }))));
      break;
    case 'Migration': {
      const stepLabels: Record<string, string> = {
        'expand-add-nullable': '先加可空新列', 'backfill-data': '回填历史数据', 'switch-readers': '读写切到新列', 'add-constraint': '加非空/唯一约束', 'contract-drop-old': '安全删旧列',
      };
      const steps = sa(model['steps']);
      body = h('section', { ...panelStyle, 'data-contract-demo': 'Migration' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px' } },
          h('strong', { style: { fontSize: '14px' } }, '不停机安全改表步骤'), badge(s(model['strategy'])), badge(model['reversible'] === true ? '可回滚' : '不可回滚', model['reversible'] === true ? 'ok' : 'warn')),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' } },
          ...steps.flatMap((st, i) => [
            h('div', { key: st, style: { ...boxStyle, flex: '1 1 120px', borderTop: '3px solid var(--kw-s-color-brand-fill)' } },
              h('span', { className: 'kw-muted', style: { fontSize: '11px' } }, `第 ${i + 1} 步`),
              h('strong', { style: { fontSize: '13px' } }, stepLabels[st] ?? st),
              h('code', { className: 'kw-muted', style: { fontSize: '10px' } }, st)),
          ])),
        h('p', { style: { margin: 0, fontSize: '12px' } }, h('b', null, '回滚方案：'), s(model['rollbackPlan'])));
      break;
    }
    case 'EventContract':
      body = h('section', { ...panelStyle, 'data-contract-demo': 'EventContract' },
        h('div', { style: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' } },
          h('code', { style: { fontSize: '14px', fontWeight: 700, padding: '4px 10px', borderRadius: '6px', background: 'var(--kw-s-color-brand-soft)' } }, s(model['topic'])),
          h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, `传输通道：${s(model['transport'])}`)),
        h('div', { style: { fontSize: '12px', color: 'var(--kw-s-color-label-secondary)' } }, '发送方发出消息负载 → 接收方按同一字段契约读取，双方不必直接 import 对方内部函数。'),
        fieldTable(schemaFields(model['payloadSchema'])));
      break;
    case 'RenderPipeline': {
      const prerender = model['prerenderAtBuild'] === true;
      const ssr = model['serverRenderAtRequest'] === true;
      const client = model['clientRender'] !== false;
      body = h('section', { ...panelStyle, 'data-contract-demo': 'RenderPipeline' },
        h('strong', { style: { fontSize: '14px' } }, '一次页面访问的时间线：HTML 在哪里生成？'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '8px' } },
          h('div', { style: { ...boxStyle, borderTop: `3px solid ${prerender ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-border-l2)'}` } },
            h('strong', null, '① 构建打包时'), h('span', { style: { fontSize: '12px' } }, prerender ? '提前把每个页面生成好 HTML 文件' : '不生成具体页面 HTML，只打包代码资源')),
          h('div', { style: { ...boxStyle, borderTop: `3px solid ${ssr ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-border-l2)'}` } },
            h('strong', null, '② 用户请求到达时'), h('span', { style: { fontSize: '12px' } }, ssr ? '服务器现场查出数据并渲染 HTML 返回' : '直接发静态 HTML 或前端空壳，无需等服务器画页面')),
          h('div', { style: { ...boxStyle, borderTop: `3px solid ${client ? 'var(--kw-s-color-state-success)' : 'var(--kw-s-color-border-l2)'}` } },
            h('strong', null, '③ 浏览器打开后'), h('span', { style: { fontSize: '12px' } }, `${client ? '浏览器渲染并接管交互' : '纯静态页面无客户端脚本'} · 接管方式 ${s(model['hydration'], '无')}`))),
        renderGenericContractFacts(model));
      break;
    }
    case 'NetworkExposure':
      body = h('section', { ...panelStyle, 'data-contract-demo': 'NetworkExposure' },
        h('strong', { style: { fontSize: '14px' } }, '谁能通过网络打开这个应用？'),
        h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' } },
          h('div', { style: boxStyle }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '可达范围 reachability'), h('strong', null, s(model['reachability']))),
          h('div', { style: boxStyle }, h('span', { className: 'kw-muted', style: { fontSize: '12px' } }, '所在位置 hostingLocation'), h('strong', null, s(model['hostingLocation'])))),
        h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap' } },
          badge(model['requiresTls'] === true ? '要求 HTTPS 加密传输' : '未强制要求 HTTPS', model['requiresTls'] === true ? 'ok' : 'muted'),
          badge(model['requiresPublicAuthz'] === true ? '必须开启公网账号鉴权保护' : '无需公网鉴权保护', model['requiresPublicAuthz'] === true ? 'warn' : 'muted')));
      break;
    case 'DeploymentTargetSpec':
      body = h('section', { ...panelStyle, 'data-contract-demo': 'DeploymentTargetSpec' },
        h('strong', { style: { fontSize: '14px' } }, `产物交付去向：${s(model['targetKind'], card.name)}`),
        h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: '12px', alignItems: 'center' } },
          h('div', { style: { ...boxStyle, padding: '8px 12px' } }, '构建产物包'), h('span', null, '→'),
          h('div', { style: { ...boxStyle, borderColor: 'var(--kw-s-color-border-brand)', padding: '8px 12px' } }, h('strong', null, s(model['targetKind'])))),
        h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `支持的进程模型：${sa(model['supportsProcessModels']).join('、')} · 支持托管位置：${sa(model['supportedHostingLocations']).join('、')}`),
        renderGenericContractFacts(model));
      break;
    default:
      body = h('section', { ...panelStyle, 'data-contract-demo': card.kind },
        h('strong', { style: { fontSize: '14px' } }, '契约关键约束一览'),
        renderGenericContractFacts(model),
        sa(model['slotIds']).length > 0 ? h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `包含槽位：${sa(model['slotIds']).join('、')}`) : null,
        sa(model['coveredTokenGroups']).length > 0 ? h('div', { className: 'kw-muted', style: { fontSize: '12px' } }, `覆盖令牌组：${sa(model['coveredTokenGroups']).join('、')}`) : null);
  }

  return h('div', { 'data-contract-demo': card.kind, style: { display: 'grid', gap: '10px', width: '100%', alignContent: 'start' } },
    renderUpstreamFlow(card, props.switchTarget, Object.keys(props.params).some((k) => k.startsWith('cfg'))),
    body);
}
