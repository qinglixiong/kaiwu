/**
 * 合规与调谐差距引擎（Conformance & Plan Engine，对齐 Desired State / Actual State / Plan 范式）：
 * 规范模型（specification）是期望状态（Desired State）；实现绑定（realization）是实际状态（Actual State）。
 * 本引擎纯函数对比两者，产出机器可读差距（issues）与有序整改计划（plan: PlanItem[]），
 * 供后续 Todo 逐批让代码向模型靠拢；引擎本身不修改任何代码、不充当默认门禁。
 */
import { modelRefKey, specificationsOf, implementationsOf, type ModelGraph, type ModelRef, type ModelNode } from '../shared/index.ts';
import type { ComponentBindingRealization, PageTemplateRealization } from '../frontend/types.ts';
import type { HttpRouteRealization, StorageAdapterRealization } from '../backend/types.ts';
import type { ConformanceIssue, ConformanceReport, PlanActionKind, PlanItem } from './types.ts';

export function evaluateConformance(graph: ModelGraph): ConformanceReport {
  const issues: ConformanceIssue[] = [];
  const plans: PlanItem[] = [];
  const planIds = new Set<string>();

  function addPlan(id: string, actionKind: PlanActionKind, priority: 'P1' | 'P2', targetRef: ModelRef, relatedRefs: readonly ModelRef[], title: string, why: string): void {
    if (planIds.has(id)) return;
    planIds.add(id);
    plans.push({ id, actionKind, priority, targetRef, relatedRefs, title, why });
  }

  const specificationNodes = graph.nodes.filter((n) => n.meta.layer === 'specification');
  const realizationNodes = graph.nodes.filter((n) => n.meta.layer === 'realization');

  for (const node of specificationNodes) {
    const ref = node.meta.ref;
    const impls = implementationsOf(graph, ref);

    // 1. 组件规范：应有 React 与 Vue 两个框架实现，以及检查实现 knownGaps。
    if (ref.group === 'frontend' && ref.kind === 'Component') {
      const frameworks = new Set(impls.map((i) => (i.model as ComponentBindingRealization).framework));
      for (const fw of ['react', 'vue']) {
        if (!frameworks.has(fw)) {
          issues.push({ code: 'COMPONENT_FRAMEWORK_BINDING_MISSING', severity: 'action-required', message: `组件规范 ${ref.name} 缺少 ${fw} 框架绑定位实现`, ref, relatedRefs: [] });
          addPlan(`comp-binding:${ref.name}:${fw}`, 'implement-realization', 'P1', ref, [], `补齐 ${ref.name} 组件的 ${fw} 绑定实现`, '组件规范要求支持平台并列的框架绑定，缺失意味着该框架消费者用不了此组件');
        }
      }
      const gapsSeen = new Set<string>();
      for (const impl of impls) {
        const m = impl.model as ComponentBindingRealization;
        for (const gap of m.knownGaps) {
          if (gapsSeen.has(gap)) continue;
          gapsSeen.add(gap);
          issues.push({ code: 'COMPONENT_KNOWN_GAP', severity: 'warning', message: `组件 ${ref.name} 实现自报已知差距：${gap}`, ref: impl.meta.ref, relatedRefs: [ref] });
          addPlan(`known-gap:${ref.name}`, 'resolve-known-gap', 'P1', ref, [impl.meta.ref], `消除 ${ref.name} 的已知能力差距`, `规范已声明完整能力，但组件 manifest 自报：${gap}（代码向模型对齐）`);
        }
      }
      continue;
    }

    // 2. 页面模板规范：当前有无 available 实现。
    if (ref.group === 'frontend' && ref.kind === 'PageTemplate') {
      const ready = impls.filter((i) => i.meta.status === 'available');
      if (ready.length === 0) {
        const slotInfo = impls.length === 0 ? '连预留实现位都尚未建目录' : '仅有预留实现位但实现未就绪';
        issues.push({ code: 'PAGE_TEMPLATE_UNIMPLEMENTED', severity: 'action-required', message: `页面模板规范 ${ref.name} 尚无可用实现（${slotInfo}）`, ref, relatedRefs: impls.map((i) => i.meta.ref) });
        addPlan(`page-template:${ref.name}`, 'implement-realization', impls.length === 0 ? 'P1' : 'P2', ref, impls.map((i) => i.meta.ref), `落地页面模板实现：${ref.name}`, `规范已定义模板契约，但当前模板实现不可用：${(impls[0]?.model as PageTemplateRealization | undefined)?.knownGaps.join('；') ?? '未创建对应模板包'}`);
      }
      continue;
    }

    // 3. 业务 HTTP 接口规范：是否有路由实现。
    if (ref.group === 'backend' && ref.kind === 'ApiOperation') {
      const routes = impls.filter((i) => i.meta.ref.kind === 'HttpRoute');
      if (routes.length === 0) {
        issues.push({ code: 'OPERATION_WITHOUT_ROUTE_IMPLEMENTATION', severity: 'action-required', message: `接口规范 ${ref.name} 已定义完整契约，但现有 HTTP 宿主尚未实现该路由`, ref, relatedRefs: [] });
        addPlan(`api-route-impl:${ref.name}`, 'implement-operation-route', 'P1', ref, [], `在后端宿主实现接口契约 ${ref.name}`, '模型已定义输入输出与状态码契约，后端代码需向契约靠拢实现对应 handler');
      }
      continue;
    }

    // 4. 授权策略规范：是否有可用鉴权实现支撑。
    if (ref.group === 'backend' && ref.kind === 'AuthzPolicy') {
      const hasAvailable = impls.some((i) => i.meta.status === 'available');
      if (!hasAvailable) {
        issues.push({ code: 'AUTHZ_POLICY_NOT_ENFORCED', severity: ref.name.includes('anonymous') ? 'info' : 'warning', message: `授权策略 ${ref.name} 尚无 available 鉴权引擎执行`, ref, relatedRefs: impls.map((i) => i.meta.ref) });
        if (!ref.name.includes('anonymous')) {
          addPlan(`authz-engine:${ref.name}`, 'implement-realization', 'P1', ref, impls.map((i) => i.meta.ref), `实现鉴权引擎以执行策略 ${ref.name}`, '开公网或多人协作前必须实现真实鉴权拦截，不能停留在本机免登');
        }
      }
      continue;
    }

    // 5. 其他核心规范（StoragePort / RenderFramework / RuntimeTopology 等）：区分“有位未实现”与“无位”。
    if (['StoragePort', 'RenderFramework', 'ExternalPort'].includes(ref.kind)) {
      const availableImpls = impls.filter((i) => i.meta.status === 'available');
      if (availableImpls.length === 0) {
        const isStorage = ref.kind === 'StoragePort';
        issues.push({
          code: impls.length === 0 ? 'SPEC_WITHOUT_REALIZATION_SLOT' : 'SPEC_REALIZATIONS_ALL_RESERVED',
          severity: ref.kind === 'RenderFramework' ? 'info' : 'warning',
          message: impls.length === 0
            ? `规范 ${ref.name} 在实现层连预留位节点都还没有`
            : `规范 ${ref.name} 的现有实现位全部为 reserved（${impls.map((i) => i.meta.ref.name).join('、')}）`,
          ref, relatedRefs: impls.map((i) => i.meta.ref),
        });
        if (ref.kind !== 'RenderFramework') {
          addPlan(`realization-gap:${ref.group}:${ref.kind}:${ref.name}`, 'implement-realization', isStorage ? 'P1' : 'P2', ref, impls.map((i) => i.meta.ref), `补齐规范 ${ref.name} 的实现适配器`, '目标态规范已立住，但实现层没有可用落地适配器');
        }
      }
    }
  }

  // 6. 反向检查：现有代码开了业务 HTTP 路由但未挂任何 ApiOperationSpec。
  for (const node of realizationNodes) {
    if (node.meta.ref.group === 'backend' && node.meta.ref.kind === 'HttpRoute') {
      const r = node.model as HttpRouteRealization;
      if (r.routeKind !== 'business-api') continue;
      const specs = specificationsOf(graph, node.meta.ref);
      if (specs.length === 0) {
        issues.push({
          code: 'ROUTE_WITHOUT_OPERATION_CONTRACT',
          severity: 'warning',
          message: `现有业务路由 ${r.method} ${r.path} 未在 OpenAPI 风格接口规范（ApiOperationSpec）中声明请求/响应契约`,
          ref: node.meta.ref, relatedRefs: [],
        });
        addPlan(`route-contract:${r.method}:${r.path}`, 'define-operation-contract', 'P1', node.meta.ref, [], `为现有接口 ${r.method} ${r.path} 补写接口契约规范`, '接口只有代码实现没有规范契约时，类型检查、Schema 代码生成和文档都无法自动派生');
      }
      continue;
    }

    // 7. 存储适配器：自身能力声明与所实现 StoragePortSpec 能力是否匹配（能力不足预警）。
    if (node.meta.ref.kind === 'StorageAdapter') {
      const adapter = node.model as StorageAdapterRealization;
      for (const spec of specificationsOf(graph, node.meta.ref)) {
        const specCaps = (spec.model as { capabilities?: readonly string[] }).capabilities ?? [];
        const missing = specCaps.filter((c) => !(adapter.capabilities as readonly string[]).includes(c));
        if (missing.length > 0) {
          issues.push({ code: 'ADAPTER_CAPABILITY_MISSING', severity: 'warning', message: `适配器 ${adapter.adapterId} 实现 ${spec.meta.ref.name} 但缺少能力：${missing.join(', ')}`, ref: node.meta.ref, relatedRefs: [spec.meta.ref] });
          addPlan(`adapter-cap:${adapter.adapterId}:${spec.meta.ref.name}`, 'implement-realization', 'P2', node.meta.ref, [spec.meta.ref], `扩展适配器 ${adapter.adapterId} 缺失能力`, `适配器声明实现端口 ${spec.meta.ref.name}，但未满足其声明的能力集合`);
        }
      }
    }
  }

  // 稳定排序：P1 在前、再按 actionKind 与目标 key 字典序，保证多次执行结果一致可比较（Git 友好）。
  plans.sort((a, b) => (a.priority === b.priority ? (a.actionKind.localeCompare(b.actionKind) || modelRefKey(a.targetRef).localeCompare(modelRefKey(b.targetRef))) : a.priority === 'P1' ? -1 : 1));
  issues.sort((a, b) => modelRefKey(a.ref).localeCompare(modelRefKey(b.ref)));

  const summary = {
    totalNodes: graph.nodes.length,
    specificationNodes: specificationNodes.length,
    realizationNodes: realizationNodes.length,
    availableRealizations: realizationNodes.filter((n: ModelNode) => n.meta.status === 'available').length,
    reservedRealizations: realizationNodes.filter((n: ModelNode) => n.meta.status === 'reserved').length,
    issueCount: issues.length,
    planItemCount: plans.length,
  };
  return { summary, issues, plan: plans };
}
