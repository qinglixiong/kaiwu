/**
 * J07 测试夹具 · 固定 ID 生成器（D08 id 端口测试假件）。
 * 契约：contracts/D08_port/contracts/id.md —— newId() 返回字符串；算法归适配器，
 * 业务不得依赖 ID 内部格式。本假件给出确定性递增 ID，便于断言与复现。
 */
export class FixedIdGenerator {
  /**
   * @param {{prefix?: string, start?: number}} [opts]
   *   prefix：ID 前缀；start：起始序号（生成的第一个 ID 序号为 start+1）
   */
  constructor({ prefix = 'id', start = 0 } = {}) {
    if (typeof prefix !== 'string' || !prefix) throw new TypeError('prefix 必须是非空字符串');
    if (!Number.isSafeInteger(start) || start < 0) throw new TypeError('start 必须是非负整数');
    this._prefix = prefix;
    this._seq = start;
  }

  /** @returns {string} 递增确定性 ID（如 id-1） */
  newId() {
    this._seq += 1;
    return `${this._prefix}-${this._seq}`;
  }
}
