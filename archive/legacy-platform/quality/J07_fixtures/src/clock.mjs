/**
 * J07 测试夹具 · 固定时钟（D08 clock 端口测试假件）。
 * 契约：contracts/D08_port/contracts/clock.md —— now() 返回 UTC 毫秒整数，只读、无副作用。
 * 测试可拨动/冻结时间；不读系统时间，保证用例确定性。
 */
export class FixedClock {
  /**
   * @param {number} [start] 初始 UTC 毫秒（安全整数）
   */
  constructor(start = 0) {
    if (!Number.isSafeInteger(start)) throw new TypeError('FixedClock 初始值必须是整数毫秒');
    this._now = start;
  }

  /** @returns {number} 当前固定毫秒 */
  now() {
    return this._now;
  }

  /**
   * 向前/向后拨动时钟（可为负，用于回拨场景）。
   * @param {number} ms 整数毫秒
   * @returns {number} 拨动后的毫秒
   */
  advance(ms) {
    if (!Number.isSafeInteger(ms)) throw new TypeError('advance 参数必须是整数毫秒');
    this._now += ms;
    return this._now;
  }

  /**
   * 直接设置当前毫秒。
   * @param {number} ms 整数毫秒
   * @returns {number} 设置后的毫秒
   */
  set(ms) {
    if (!Number.isSafeInteger(ms)) throw new TypeError('set 参数必须是整数毫秒');
    this._now = ms;
    return this._now;
  }
}
