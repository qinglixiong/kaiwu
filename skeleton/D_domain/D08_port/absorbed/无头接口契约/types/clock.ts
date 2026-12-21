/**
 * Clock 端口：时间只从这一个插座取，业务不直接调 Date.now()。
 * 好处：测试可注入假时钟，时间口径统一为 UTC 毫秒整数。
 */

export interface Clock {
  now(): number
}
