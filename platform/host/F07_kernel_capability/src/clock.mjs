/**
 * F07 内核能力 · Clock 端口实现（契约：contracts/D08_port/contracts/clock.md）。
 * 时间口径统一为 UTC 毫秒整数；now() 只读、无副作用、不保证单调。
 */

/** 系统时钟（默认件） */
export class SystemClock {
  /** @returns {number} UTC 毫秒整数 */
  now() {
    return Date.now();
  }
}

/** 测试假时钟：可拨动、可冻结；不读系统时间 */
export class FakeClock {
  /** @param {number} [start] 初始毫秒（UTC） */
  constructor(start = 0) {
    if (!Number.isSafeInteger(start)) throw new TypeError('FakeClock 初始值必须是整数毫秒');
    this._now = start;
  }

  /** @returns {number} */
  now() {
    return this._now;
  }

  /**
   * 向前/向后拨动时钟。
   * @param {number} ms 整数毫秒（可为负，测试回拨场景）
   */
  advance(ms) {
    if (!Number.isSafeInteger(ms)) throw new TypeError('advance 参数必须是整数毫秒');
    this._now += ms;
    return this._now;
  }

  /** @param {number} ms 直接设置当前毫秒 */
  set(ms) {
    if (!Number.isSafeInteger(ms)) throw new TypeError('set 参数必须是整数毫秒');
    this._now = ms;
    return this._now;
  }
}
