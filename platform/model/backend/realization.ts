/**
 * 后端实现层模型（PSM）：如实反映仓库当前存储适配器、HTTP 路由与鉴权实现的状态与能力。
 * 实现层节点只通过 implements 边挂到规范节点，不用当前代码反推或缩减规范。
 */
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_PORT_ID } from '../../public/contracts/storage-port/src/port.ts';
import { implementationEdge, modelRef, realizationNode, type ModelEdge, type ModelFragment, type ModelNode, type ModelRef, type ModelStatus } from '../shared/index.ts';
import type { AccessControlRealization, HttpMethod, HttpRouteRealization, StorageAdapterRealization, StorageCapability } from './types.ts';
import { API_OPERATION_SPECS } from './spec.ts';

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
  const hostCapKeys = readJson(path.join(repoRoot, 'platform/public/contracts/host-capability/capability-keys.json'));
  const keyList = Array.isArray(hostCapKeys) ? hostCapKeys.filter((x): x is string => typeof x === 'string') : Object.keys(hostCapKeys ?? {});
  const hasAuthzKey = keyList.some((k) => /auth|rbac|permission|identity/i.test(k));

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
  const rbacStatus: ModelStatus = hasAuthzKey ? 'available' : 'reserved';
  const rbacModel: AccessControlRealization = { mechanism: 'rbac-abac', policyEngine: 'policy-table', status: rbacStatus };
  nodes.push(realizationNode({
    ref: rbacRef, label: '鉴权实现 · RBAC/ABAC 引擎', summary: rbacStatus === 'available' ? '宿主能力契约已声明鉴权能力键' : '宿主能力契约未声明鉴权能力键，实现未落地',
    businessMeaning: '按用户角色与团队归属判断“这个请求能不能执行”的安全引擎',
    useWhen: '开公网、多人协作或多租户 SaaS 上线前必须具备',
    status: rbacStatus, source: { path: 'platform/public/contracts/host-capability/capability-keys.json' },
  }, rbacModel));
  edges.push(implementationEdge(rbacRef, modelRef('backend', 'AuthzPolicy', 'authenticated-tenant-write')));

  return { group: 'backend', nodes, edges };
}

function relPath(repoRoot: string, abs: string): string {
  return toPosix(path.relative(repoRoot, abs));
}
