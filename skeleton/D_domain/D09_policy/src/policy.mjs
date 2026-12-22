/**
 * D09 权限策略内核 · 策略数据（policy-as-data）。
 * 策略行（p）与角色继承（g）都是可注入的纯数据，可冻结、可复制；
 * 不碰 IO、不碰框架、不碰全局状态。
 *
 * 角色继承：g 边表达「subject 继承 role」。支持多级继承与环检测（环上访问过的节点不再展开）。
 * domain 模型下 g 边带第三元（domain），继承只在同 domain 内生效。
 */

/**
 * 创建策略集合。入参：
 *   params = { domain: boolean }
 * 返回带 addPolicy/removePolicy/hasPolicy/addRoleEdge/removeRoleEdge/rolesOf/snapshot 的纯对象。
 */

function roleClosure(edges, domain, dom, subject) {
  const out = [];
  const seen = new Set();
  const stack = [subject];
  while (stack.length) {
    const cur = stack.pop();
    if (seen.has(cur)) continue;
    seen.add(cur);
    out.push(cur);
    for (const e of edges) {
      if (e.child !== cur) continue;
      if (domain && e.dom !== dom) continue;
      if (!seen.has(e.parent)) stack.push(e.parent);
    }
  }
  return out;
}

function policyRow(domain, sub, domOrObj, objOrAct, actMaybe) {
  return domain
    ? { sub, dom: domOrObj, obj: objOrAct, act: actMaybe }
    : { sub, dom: null, obj: domOrObj, act: objOrAct };
}

export function createPolicySet({ domain = false } = {}) {
  /** @type {Array<{sub,dom,obj,act}>} p 行；非 domain 模型 dom=null */
  const policies = [];
  /** @type {Array<{child,parent,dom}>} g 边；非 domain 模型 dom=null */
  const edges = [];

  const domKey = (d) => (domain ? d : null);

  function samePolicy(a, b) {
    return a.sub === b.sub && a.dom === b.dom && a.obj === b.obj && a.act === b.act;
  }

  return {
    /** 添加策略行；返回是否发生新增（幂等：重复添加返回 false） */
    addPolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      if (policies.some((p) => samePolicy(p, row))) return false;
      policies.push(row);
      return true;
    },

    /** 删除策略行；返回是否删除成功 */
    removePolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      const i = policies.findIndex((p) => samePolicy(p, row));
      if (i < 0) return false;
      policies.splice(i, 1);
      return true;
    },

    /** 是否存在完全相同的策略行 */
    hasPolicy(sub, domOrObj, objOrAct, actMaybe) {
      const row = policyRow(domain, sub, domOrObj, objOrAct, actMaybe);
      return policies.some((p) => samePolicy(p, row));
    },

    /** 添加角色继承边 child → parent（child 继承 parent 的权限）；幂等 */
    addRoleEdge(child, parent, dom) {
      const d = domKey(dom);
      if (edges.some((e) => e.child === child && e.parent === parent && e.dom === d)) return false;
      edges.push({ child, parent, dom: d });
      return true;
    },

    /** 删除角色继承边 */
    removeRoleEdge(child, parent, dom) {
      const d = domKey(dom);
      const i = edges.findIndex((e) => e.child === child && e.parent === parent && e.dom === d);
      if (i < 0) return false;
      edges.splice(i, 1);
      return true;
    },

    /**
     * 求 subject 的所有角色（含自身），沿 g 边向上闭包；环安全。
     * domain 模型下只沿同 domain 的边。
     */
    rolesOf(subject, dom) {
      return roleClosure(edges, domain, domKey(dom), subject);
    },

    /** 当前策略行快照（防御性拷贝，外部改不动内部） */
    snapshotPolicies() {
      return policies.map((p) => ({ ...p }));
    },

    /** 当前角色边快照 */
    snapshotEdges() {
      return edges.map((e) => ({ ...e }));
    },

    /** 策略行数 */
    size() {
      return policies.length;
    },
  };
}
