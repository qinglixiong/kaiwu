/**
 * 合规与调谐差距引擎（Conformance & Plan Engine，对齐 Desired State / Actual State / Plan 范式）：
 * 规范模型（specification）是期望状态（Desired State）；实现绑定（realization）是实际状态（Actual State）。
 * 本引擎纯函数对比两者，产出机器可读诊断（issues）与统一整改计划（plan: PlanItem[]，与求解引擎共用 shared/plan.ts 契约）。
 * 覆盖保证：任何没有任何 available 实现挂接的规范节点，都必定在 plan 中有以它为 targetRef 的整改项（不靠白名单漏项）。
 */
import {
  compareCodePoints, createPlanItem, implementationsOf, modelRefKey, normalizePlanItems, planTargetKey,
  specificationsOf, type ModelGraph, type ModelNode, type ModelRef, type PlanActionKind, type PlanItem,
} from '../shared/index.ts';
import type { ComponentBindingRealization, PageTemplateRealization } from '../frontend/types.ts';
import type { HttpRouteRealization, StorageAdapterRealization } from '../backend/types.ts';
import type { ConformanceIssue, ConformanceReport } from './types.ts';

/** 规范自身完全无可用实现时的默认优先级：数据结构/存储/鉴权属于系统底座（P1），其余 P2。 */
const BASELINE_P1_SPEC_KINDS = new Set(['DataEntity', 'StoragePort', 'Migration']);

export function evaluateConformance(graph: ModelGraph): ConformanceReport {
  const issues: ConformanceIssue[] = [];
  const rawPlans: PlanItem[] = [];
  const planIds = new Set<string>();

  function addPlan(id: string, actionKind: PlanActionKind, priority: 'P1' | 'P2', targetRef: ModelRef, relatedRefs: readonly ModelRef[], title: string, why: string): void {
    if (planIds.has(id)) return;
    planIds.add(id);
    rawPlans.push(createPlanItem({ id, actionKind, priority, targetRef, relatedRefs, title, why }));
  }

  const specificationNodes = graph.nodes.filter((n) => n.meta.layer === 'specification');
  const realizationNodes = graph.nodes.filter((n) => n.meta.layer === 'realization');
  const availableCountBySpec = new Map<string, number>();
  for (const spec of specificationNodes) {
    const impls = implementationsOf(graph, spec.meta.ref);
    availableCountBySpec.set(modelRefKey(spec.meta.ref), impls.filter((i) => i.meta.status === 'available').length);
  }

  for (const node of specificationNodes) {
    const ref = node.meta.ref;
    const impls = implementationsOf(graph, ref);

    // 1. 组件规范：React 与 Vue 都必须有 available 绑定（仅 reserved 绑定位不算已实现），并处理 knownGaps。
    if (ref.group === 'frontend' && ref.kind === 'Component') {
      const availableFrameworks = new Set(impls.filter((i) => i.meta.status === 'available').map((i) => (i.model as ComponentBindingRealization).framework));
      for (const fw of ['react', 'vue']) {
        if (!availableFrameworks.has(fw)) {
          issues.push({ code: 'COMPONENT_FRAMEWORK_BINDING_MISSING', severity: 'action-required', message: `组件规范 ${ref.name} 缺少可用的 ${fw} 框架绑定实现`, ref, relatedRefs: [] });
          addPlan(`comp-binding:${ref.name}:${fw}`, 'implement-realization', 'P1', ref, impls.map((i) => i.meta.ref), `补齐 ${ref.name} 组件的 ${fw} 可用绑定实现`, '组件规范要求平台并列框架均有可用绑定；仅有 reserved 绑定位或未建目录都意味着该框架消费者用不了此组件');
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
        addPlan(`page-template:${ref.name}`, 'implement-realization', impls.length === 0 ? 'P1' : 'P2', ref, impls.map((i) => i.meta.ref), `落地页面模板实现：${ref.name}`, `规范已定义模板契约，但当前模板实现不可用：${(impls[0]?.model as PageTemplateRealization | undefined)?.knownGaps.join('；') || '未创建对应模板包'}`);
      }
      continue;
    }

    // 3. 业务 HTTP 接口规范：是否有 available 路由实现。
    if (ref.group === 'backend' && ref.kind === 'ApiOperation') {
      const routes = impls.filter((i) => i.meta.ref.kind === 'HttpRoute');
      if (!routes.some((r) => r.meta.status === 'available')) {
        issues.push({ code: 'OPERATION_WITHOUT_ROUTE_IMPLEMENTATION', severity: 'action-required', message: `接口规范 ${ref.name} 已定义完整契约，但现有 HTTP 宿主尚未实现该路由`, ref, relatedRefs: [] });
        addPlan(`api-route-impl:${ref.name}`, 'implement-operation-route', 'P1', ref, [], `在后端宿主实现接口契约 ${ref.name}`, '模型已定义输入输出与状态码契约，后端代码需向契约靠拢实现对应 handler');
      }
      continue;
    }

    // 4. 授权策略规范：是否有可用鉴权实现支撑（本机匿名策略缺失同样属于风险，按 P1/P2 如实入 Plan）。
    if (ref.group === 'backend' && ref.kind === 'AuthzPolicy') {
      const hasAvailable = impls.some((i) => i.meta.status === 'available');
      if (!hasAvailable) {
        issues.push({ code: 'AUTHZ_POLICY_NOT_ENFORCED', severity: ref.name.includes('anonymous') ? 'info' : 'warning', message: `授权策略 ${ref.name} 尚无 available 鉴权引擎执行`, ref, relatedRefs: impls.map((i) => i.meta.ref) });
        addPlan(`authz-engine:${ref.name}`, 'implement-realization', 'P1', ref, impls.map((i) => i.meta.ref), `实现鉴权引擎以执行策略 ${ref.name}`, ref.name.includes('anonymous') ? '声明的匿名访问策略缺少对应落地执行证据' : '开公网或多人协作前必须实现真实鉴权拦截，不能停留在本机免登');
      }
      continue;
    }

    // 5. 端口与框架规范差距（预留位存在但全不可用，或连预留位都没建）。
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
        addPlan(`realization-gap:${ref.group}:${ref.kind}:${ref.name}`, 'implement-realization', isStorage ? 'P1' : 'P2', ref, impls.map((i) => i.meta.ref),
          ref.kind === 'RenderFramework' ? `落地 ${ref.name} 整页渲染器或预留说明` : `补齐规范 ${ref.name} 的实现适配器`,
          ref.kind === 'RenderFramework' ? '组件绑定可用不代表整页渲染器可用；未选用该框架前可作为并列预留位跟踪' : '目标态规范已立住，但实现层没有可用落地适配器');
      }
    }
  }

  // 6. 兜底全覆盖规则：任何 0 个 available 实现的规范节点若上面特定规则未给它 targetRef 的 PlanItem，统一在此补齐。
  for (const spec of specificationNodes) {
    const key = modelRefKey(spec.meta.ref);
    if (availableCountBySpec.get(key) !== 0) continue;
    const alreadyPlanned = rawPlans.some((p) => planTargetKey(p) === key);
    if (alreadyPlanned) continue;
    const impls = implementationsOf(graph, spec.meta.ref);
    const priority = BASELINE_P1_SPEC_KINDS.has(spec.meta.ref.kind) ? 'P1' : 'P2';
    issues.push({
      code: impls.length === 0 ? 'SPEC_WITHOUT_REALIZATION_SLOT' : 'SPEC_REALIZATIONS_ALL_RESERVED',
      severity: priority === 'P1' ? 'action-required' : 'warning',
      message: `规范 ${spec.meta.ref.kind}/${spec.meta.ref.name} 当前 ${impls.length === 0 ? '没有任何实现投影节点' : '全部实现投影均为 reserved'}`,
      ref: spec.meta.ref, relatedRefs: impls.map((i) => i.meta.ref),
    });
    addPlan(
      `spec-realization:${key}`, 'implement-realization', priority, spec.meta.ref, impls.map((i) => i.meta.ref),
      `为规范 ${spec.meta.ref.kind}「${spec.meta.label}」落地可用实现`,
      impls.length === 0
        ? '模型规范已定义目标态，代码实现层还没有对应实现投影；补齐代码与实现投影后此处自动转为已覆盖'
        : `已有实现位（${impls.map((i) => i.meta.ref.name).join('、')}）但均未达到 available 标准，代码需向规范靠拢`,
    );
  }

  // 7. 反向检查：现有代码开了业务 HTTP 路由但未挂任何 ApiOperationSpec。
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

    // 8. 存储适配器：自身能力声明与所实现 StoragePortSpec 能力是否匹配（能力不足预警）。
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

  const plans = normalizePlanItems(rawPlans);
  issues.sort((a, b) => compareCodePoints(`${modelRefKey(a.ref)}|${a.code}`, `${modelRefKey(b.ref)}|${b.code}`));

  const specsWithoutAvailableRealization = [...availableCountBySpec.values()].filter((c) => c === 0).length;
  const summary = {
    totalNodes: graph.nodes.length,
    specificationNodes: specificationNodes.length,
    realizationNodes: realizationNodes.length,
    availableRealizations: realizationNodes.filter((n: ModelNode) => n.meta.status === 'available').length,
    reservedRealizations: realizationNodes.filter((n: ModelNode) => n.meta.status === 'reserved').length,
    issueCount: issues.length,
    planItemCount: plans.length,
    specsWithoutAvailableRealization,
  };
  return { summary, issues, plan: plans };
}
