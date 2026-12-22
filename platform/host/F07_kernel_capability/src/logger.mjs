/**
 * F07 内核能力 · Logger 端口默认实现（契约：contracts/D08_port/contracts/logger.contract.md）。
 * 控制台日志适配器：无结构日志规范时直接落到 console；宿主可替换为任意实现 Logger 端口的适配器。
 */
export class ConsoleLogger {
  info(message, fields) {
    console.log('[info]', message, fields ?? '');
  }
  warn(message, fields) {
    console.warn('[warn]', message, fields ?? '');
  }
  error(message, fields) {
    console.error('[error]', message, fields ?? '');
  }
}
