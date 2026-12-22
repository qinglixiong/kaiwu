/**
 * E05 读模型层 · 投影定义与纯折叠（CQRS 读侧）
 * 层内标准：J_governance/J02_docs/层内结构/E05_读模型层层内结构标准.md
 * 契约锚：D_domain/D08_port/contracts/consistency.md（跨源查询走 ReadModel，由事件投影，读侧可短暂滞后）
 *
 * 语义（对标 Azure Event Sourcing / EventStoreDB projections / Estoria checkpoint）：
 *  - 事件信封只要求 `{ position: 全局递增整数 >= 1, type: 非空字符串 }`，其余字段（data/streamId/...）由业务投影自读；
 *  - `apply(state, event)` 是纯 reducer：拿到 state 的深拷贝草稿，可返回新状态，也可就地修改草稿后返回 undefined；
 *  - 折叠失败绝不污染上一状态（先克隆再应用）；位置严格递增由 fold 校验，重复位点按幂等跳过。
 */

export class ProjectionError extends Error {
  constructor(code, message, details) {
    super(message);
    this.name = 'ProjectionError';
    this.code = code;
    if (details !== undefined) this.details = details;
  }
}

const NAME = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

export function assertEvent(event) {
  if (!event || typeof event !== 'object' || Array.isArray(event)) {
    throw new ProjectionError('EVENT_INVALID', '事件必须是对象');
  }
  if (!Number.isInteger(event.position) || event.position < 1) {
    throw new ProjectionError('EVENT_POSITION_INVALID', `事件 position 必须是 >=1 的整数：${String(event.position)}`);
  }
  if (typeof event.type !== 'string' || event.type.trim() === '') {
    throw new ProjectionError('EVENT_TYPE_INVALID', '事件 type 必须是非空字符串');
  }
  return event;
}

/**
 * 定义投影：名字 + 版本决定投影 ID（换 reducer 逻辑必须升版本，旧读模型可并行重建）。
 * @param {{ name: string, version?: number, apply: (state: object, event: object) => object | void, initialState?: object }} params
 */
export function createProjection({ name, version = 1, apply, initialState = {} } = {}) {
  if (typeof name !== 'string' || !NAME.test(name)) {
    throw new ProjectionError('PROJECTION_NAME_INVALID', `投影名不合法：${String(name)}（字母/数字/下划线/点/连字符）`);
  }
  if (!Number.isInteger(version) || version < 1) {
    throw new ProjectionError('PROJECTION_VERSION_INVALID', `投影版本必须是 >=1 的整数：${String(version)}`);
  }
  if (typeof apply !== 'function') {
    throw new ProjectionError('PROJECTION_APPLY_INVALID', '投影必须提供 apply(state, event) 函数');
  }
  if (!initialState || typeof initialState !== 'object' || Array.isArray(initialState)) {
    throw new ProjectionError('PROJECTION_STATE_INVALID', 'initialState 必须是普通对象');
  }
  const baseState = structuredClone(initialState);
  return Object.freeze({
    id: `${name}@v${version}`,
    name,
    version,
    initialState: () => structuredClone(baseState),
    applyEvent(state, event) {
      assertEvent(event);
      const draft = structuredClone(state);
      let next;
      try {
        next = apply(draft, event);
      } catch (error) {
        throw new ProjectionError('APPLY_FAILED', `投影 apply 处理事件 #${event.position} 失败：${error.message}`, { cause: error, position: event.position });
      }
      const resolved = next === undefined ? draft : next;
      if (!resolved || typeof resolved !== 'object' || Array.isArray(resolved)) {
        throw new ProjectionError('APPLY_RESULT_INVALID', `投影 apply 必须返回对象状态：事件 #${event.position}`);
      }
      return resolved;
    },
  });
}

/**
 * 纯折叠：从 from 之后（不含）按位点升序折叠事件。
 * 事件必须严格按 position 升序（重复位点跳过；倒退视为乱序报错）。
 * @returns {{ state: object, checkpoint: number, applied: number, skipped: number }}
 */
export function foldEvents(projection, events, { from = 0, state } = {}) {
  if (!projection || typeof projection.applyEvent !== 'function') {
    throw new ProjectionError('PROJECTION_INVALID', 'foldEvents 需要 createProjection 产出的投影');
  }
  let current = state === undefined ? projection.initialState() : state;
  let checkpoint = from;
  let applied = 0;
  let skipped = 0;
  let previous = null;
  for (const event of events) {
    assertEvent(event);
    if (previous !== null && event.position < previous) {
      throw new ProjectionError('EVENT_ORDER_INVALID', `事件未按 position 升序：${event.position} < ${previous}`, { position: event.position, previous });
    }
    previous = event.position;
    if (event.position <= checkpoint) {
      skipped += 1;
      continue;
    }
    current = projection.applyEvent(current, event);
    checkpoint = event.position;
    applied += 1;
  }
  return { state: current, checkpoint, applied, skipped };
}
