/**
 * 后端实现层模型（PSM）：如实反映仓库当前存储适配器、HTTP 路由与鉴权实现的状态与能力。
 * 实现层节点只通过 implements 边挂到规范节点，不用当前代码反推或缩减规范。
 */
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_PORT_ID } from '../../public/contracts/storage-port/src/port.ts';
import { implementationEdge, modelRef, realizationNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef, type ModelStatus } from '../shared/index.ts';
import type { AccessControlRealization, EventBindingRealization, HttpMethod, HttpRouteRealization, StateMachineImplementationRealization, StorageAdapterRealization, StorageCapability } from './types.ts';
import { API_OPERATION_SPECS } from './spec.ts';
import { EVENT_CONTRACT_SPECS, WORKFLOW_STATE_MACHINE_SPECS } from './event-workflow.ts';

function toPosix(p: string): string {
  return p.split(path.sep).join('/');
}

function isFile(abs: string): boolean {
  return fs.existsSync(abs) && fs.statSync(abs).isFile();
}

function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

const CRUD_CAPABILITIES: readonly StorageCapability[] = ['crud-get-save-remove', 'collection-list', 'atomic-replace'];

/** 从宿主 HTTP 服务源码中提取路由事实（仅作实现层 PSM 描述，绝不用它定义规范）。 */
export function scanHttpRouteRealizations(serverSource: string): readonly HttpRouteRealization[] {
  const consts = new Map<string, string>();
  for (const m of serverSource.matchAll(/(?:const|let)\s+([A-Z_][A-Z0-9_]*)\s*=\s*'([^']+)'/g)) consts.set(m[1]!, m[2]!);
  const out: HttpRouteRealization[] = [];
  const seen = new Set<string>();
  const httpMethods = new Set<HttpMethod>(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
  for (const m of serverSource.matchAll(/method\s*===\s*'([A-Z]+)'[\s\S]{0,80}?pathname\s*===\s*(?:'([^']+)'|([A-Z_][A-Z0-9_]*))/g)) {
    const methodRaw = m[1]!;
    const p = m[2] ?? (m[3] ? consts.get(m[3]) : undefined);
    if (!p || !httpMethods.has(methodRaw as HttpMethod)) continue;
    const method = methodRaw as HttpMethod;
    const key = `${method} ${p}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ method, path: p, routeKind: p.startsWith('/api/') ? 'business-api' : 'asset-transport', status: 'available' });
  }
  return out;
}

export function loadBackendRealizationFragment(repoRoot: string): ModelFragment {
  const nodes: ModelNode[] = [];
  const edges: ModelEdge[] = [];

  const adRoot = path.join(repoRoot, 'platform/backend/adapters');
  if (fs.existsSync(adRoot)) {
    for (const dir of fs.readdirSync(adRoot).sort()) {
      const absDir = path.join(adRoot, dir);
      const manifestAbs = path.join(absDir, 'manifest.json');
      if (!isFile(manifestAbs)) continue;
      const manifest = readJson(manifestAbs);
      const contractAbs = path.join(absDir, 'contract.d.ts');
      const conformanceTestAbs = path.join(absDir, 'tests/conformance.test.ts');
      const srcDir = path.join(absDir, 'src');
      const entryAbs = fs.existsSync(path.join(srcDir, `${dir}.ts`))
        ? path.join(srcDir, `${dir}.ts`)
        : (fs.existsSync(srcDir) ? fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts')).sort().map((f) => path.join(srcDir, f))[0] ?? path.join(srcDir, 'index.ts') : path.join(srcDir, 'index.ts'));

      const status: ModelStatus = isFile(manifestAbs) && isFile(contractAbs) && isFile(conformanceTestAbs) && isFile(entryAbs) ? 'available' : 'reserved';
      const entryRel = toPosix(path.relative(repoRoot, entryAbs));
      const model: StorageAdapterRealization = {
        adapterId: dir,
        version: typeof manifest?.['version'] === 'string' ? (manifest['version'] as string) : '0.0.0',
        entryModule: entryRel,
        portId: STORAGE_PORT_ID,
        capabilities: CRUD_CAPABILITIES,
        conformanceSuite: 'runStoragePortConformance (storage-port 官方契约一致性套件)',
        status,
      };
      const ref = modelRef('backend', 'StorageAdapter', dir);
      nodes.push(realizationNode({
        ref, label: `存储适配器实现 · ${dir}`, summary: `${dir} v${model.version}（CRUD/整批替换，无事务与条件查询档位）`,
        businessMeaning: `把存储端口契约落到 ${dir} 具体存储介质上的实现`,
        useWhen: status === 'available' ? '需要单键 CRUD 与小规模列表存储且不要求跨记录事务时使用' : '实现尚未满足契约与一致性测试要求',
        status, source: { path: relPath(repoRoot, entryAbs) },
      }, model));
      edges.push(implementationEdge(ref, modelRef('backend', 'StoragePort', 'record-store')));
    }
  }

  const serverAbs = path.join(repoRoot, 'platform/app/hosts/node-http/server.ts');
  const serverSource = fs.existsSync(serverAbs) ? fs.readFileSync(serverAbs, 'utf8') : '';
  const routes = scanHttpRouteRealizations(serverSource);
  for (const route of routes) {
    const slug = `${route.method.toLowerCase()}-${route.path.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` || 'root';
    const ref = modelRef('backend', 'HttpRoute', slug);
    const model: HttpRouteRealization = { ...route };
    nodes.push(realizationNode({
      ref, label: `现有 HTTP 路由 · ${route.method} ${route.path}`, summary: `${route.routeKind === 'business-api' ? '业务接口路由' : '静态/传输资源路由'}（代码中存在）`,
      businessMeaning: route.routeKind === 'business-api' ? '后端服务当前真实暴露的一个 HTTP 业务接口入口' : '前端脚本或静态资源的路由响应分支',
      useWhen: route.routeKind === 'business-api' ? '调用方按此地址与方法访问后端能力；须有对应 ApiOperationSpec 才算契约完备' : '浏览器加载静态资源内部使用',
      status: route.status, source: { path: 'platform/app/hosts/node-http/server.ts' },
    }, model));
    const matched = API_OPERATION_SPECS.find((op) => op.method === route.method && op.path === route.path);
    if (matched) edges.push(implementationEdge(ref, modelRef('backend', 'ApiOperation', matched.operationId)));
  }

  // 鉴权实现：检查 node-http 服务里是否有真实鉴权拦截（基于 session/authorization 拒绝未授权请求）。
  // 鉴权判据铁律：不用 capability-keys.json 键名关键词正则冒充 RBAC 引擎；仓库尚无业务级 RBAC/ABAC 策略拦截实现，如实标 reserved。

  const anonRef = modelRef('backend', 'AccessControl', 'local-anonymous');
  const anonModel: AccessControlRealization = { mechanism: 'loopback-no-auth', policyEngine: 'static-loopback-bypass', status: 'available' };
  nodes.push(realizationNode({
    ref: anonRef, label: '鉴权实现 · 本地回环免登', summary: '本地自用无鉴权拦截（仅限本机回环安全）',
    businessMeaning: '在自己电脑上跑起来就能直接用，不需要每次输密码',
    useWhen: '服务只绑定 127.0.0.1 不暴露公网时；一旦开公网即存在未授权访问风险',
    status: 'available', source: { path: 'platform/app/hosts/node-http/server.ts' },
  }, anonModel));
  edges.push(implementationEdge(anonRef, modelRef('backend', 'AuthzPolicy', 'loopback-anonymous-read')));

  const rbacRef = modelRef('backend', 'AccessControl', 'rbac-abac-engine');
  const rbacStatus: ModelStatus = 'reserved';
  const rbacModel: AccessControlRealization = { mechanism: 'rbac-abac', policyEngine: 'policy-table', status: rbacStatus };
  nodes.push(realizationNode({
    ref: rbacRef, label: '鉴权实现 · RBAC/ABAC 引擎', summary: 'node-http 宿主尚无按角色/租户判定允许或拒绝的策略拦截模块，实现位如实标为预留',
    businessMeaning: '按用户角色与团队归属判断“这个请求能不能执行”的安全引擎',
    useWhen: '开公网、多人协作或多租户 SaaS 上线前必须具备',
    status: rbacStatus, source: { path: 'platform/app/hosts/node-http/server.ts' },
  }, rbacModel));
  edges.push(implementationEdge(rbacRef, modelRef('backend', 'AuthzPolicy', 'authenticated-tenant-write')));

  // 事件绑定实现（PSM）：按真实模块源码中是否出现对应 topic 字符串/监听调用判定 available，未命中即 reserved。
  const eventBindingSources: ReadonlyArray<{ bindingId: string; contractId: string; direction: 'emit' | 'listen'; modulePath: string; mustInclude: string }> = [
    { bindingId: 'navigate-listener-shell-controller', contractId: 'shell-navigate', direction: 'listen', modulePath: 'platform/app/clients/shell-controller.ts', mustInclude: "addEventListener('kw:navigate'" },
    { bindingId: 'navigate-emitter-page-host', contractId: 'shell-navigate', direction: 'emit', modulePath: 'platform/app/clients/react/page-host.ts', mustInclude: "CustomEvent('kw:navigate'" },
    { bindingId: 'overlay-close-emitter-topnav-react', contractId: 'shell-overlay-close', direction: 'emit', modulePath: 'platform/frontend/shells/implementations/topnav/src/bindings/react.ts', mustInclude: "'kw:overlay-close'" },
    { bindingId: 'overlay-close-emitter-console-react', contractId: 'shell-overlay-close', direction: 'emit', modulePath: 'platform/frontend/shells/implementations/console/src/bindings/react.ts', mustInclude: "emitShellEvent('kw:overlay-close'" },
    { bindingId: 'overlay-close-listener-shell-controller', contractId: 'shell-overlay-close', direction: 'listen', modulePath: 'platform/app/clients/shell-controller.ts', mustInclude: "addEventListener('kw:overlay-close'" },
    { bindingId: 'tabs-close-emitter-console-react', contractId: 'shell-tabs-close', direction: 'emit', modulePath: 'platform/frontend/shells/implementations/console/src/bindings/react.ts', mustInclude: "emitShellEvent('kw:tabs-close'" },
    { bindingId: 'tabs-close-emitter-console-vue', contractId: 'shell-tabs-close', direction: 'emit', modulePath: 'platform/frontend/shells/implementations/console/src/bindings/vue.ts', mustInclude: "emitShellEvent('kw:tabs-close'" },
    { bindingId: 'tabs-close-listener-shell-controller', contractId: 'shell-tabs-close', direction: 'listen', modulePath: 'platform/app/clients/shell-controller.ts', mustInclude: "addEventListener('kw:tabs-close'" },
    { bindingId: 'page-changed-emitter-shell-controller', contractId: 'shell-page-changed', direction: 'emit', modulePath: 'platform/app/clients/shell-controller.ts', mustInclude: "CustomEvent('kw:page-changed'" },
  ];
  for (const src of eventBindingSources) {
    const evSpec = EVENT_CONTRACT_SPECS.find((e) => e.contractId === src.contractId)!;
    const absFile = path.join(repoRoot, src.modulePath);
    const content = fs.existsSync(absFile) ? fs.readFileSync(absFile, 'utf8') : '';
    const status: ModelStatus = content.includes(src.mustInclude) ? 'available' : 'reserved';
    const ref = modelRef('backend', 'EventBinding', src.bindingId);
    const model: EventBindingRealization = {
      bindingId: src.bindingId, topic: evSpec.topic, transport: evSpec.transport, direction: src.direction, modulePath: src.modulePath, status,
    };
    nodes.push(realizationNode({
      ref, label: `事件${src.direction === 'emit' ? '发送' : '监听'}实现 · ${evSpec.topic}（${src.direction === 'emit' ? 'emit' : 'listen'}）`,
      summary: `${src.modulePath} 中真实${src.direction === 'emit' ? '发出' : '监听'} ${evSpec.topic}（${status}）`,
      businessMeaning: `在代码里把 ${evSpec.topic} 事件${src.direction === 'emit' ? '发出去' : '接住处理'}的具体模块`,
      useWhen: status === 'available' ? '追踪该事件契约当前真实谁在发、谁在听时使用' : '事件代码位置尚未核到对应 topic 调用',
      status, source: { path: src.modulePath },
    }, model));
    edges.push(implementationEdge(ref, modelRef('backend', 'EventContract', evSpec.contractId)));
  }

  // 状态机实现（PSM）：把真实 reducer / 状态迁移函数模块挂到 WorkflowStateMachine 规范上。
  const smImplSources: ReadonlyArray<{ implementationId: string; machineId: string; modulePath: string; entryExport: string; mustIncludeAll: readonly string[] }> = [
    {
      implementationId: 'toast-reducer-visibility', machineId: 'toast-visibility-fsm',
      modulePath: 'platform/frontend/components/toast/src/state.ts', entryExport: 'toastReducer',
      mustIncludeAll: ['export function toastReducer', "'toast/open'", "'toast/close'"],
    },
    {
      implementationId: 'trigger-contract-state-machine', machineId: 'overlay-trigger-fsm',
      modulePath: 'platform/frontend/primitives/trigger-contract/index.ts', entryExport: 'decideTriggerClick',
      mustIncludeAll: ['initialTriggerState', 'decideTriggerClick', 'decideTriggerHover', 'decideDismiss'],
    },
  ];
  for (const sm of smImplSources) {
    const wfSpec = WORKFLOW_STATE_MACHINE_SPECS.find((w) => w.machineId === sm.machineId)!;
    const absFile = path.join(repoRoot, sm.modulePath);
    const content = fs.existsSync(absFile) ? fs.readFileSync(absFile, 'utf8') : '';
    const status: ModelStatus = sm.mustIncludeAll.every((token) => content.includes(token)) ? 'available' : 'reserved';
    const ref = modelRef('backend', 'StateMachineImplementation', sm.implementationId);
    const model: StateMachineImplementationRealization = {
      implementationId: sm.implementationId, machineId: wfSpec.machineId, modulePath: sm.modulePath, entryExport: sm.entryExport, status,
    };
    nodes.push(realizationNode({
      ref, label: `状态机实现 · ${wfSpec.title}（${sm.entryExport}）`,
      summary: `${sm.modulePath} 导出 ${sm.entryExport}（${status}）`,
      businessMeaning: `真实代码中实现 ${wfSpec.title} 状态与迁移规则的模块`,
      useWhen: status === 'available' ? '该业务状态流转已由代码承载，可执行真实迁移行为测试' : '状态机代码实现尚未就绪',
      status, source: { path: sm.modulePath },
    }, model));
    edges.push(implementationEdge(ref, modelRef('backend', 'WorkflowStateMachine', wfSpec.machineId)));
  }

  return { group: 'backend', nodes, edges };
}

function relPath(repoRoot: string, abs: string): string {
  return toPosix(path.relative(repoRoot, abs));
}
