/**
 * H01 可观测性 · Logger 端口实现（契约：D_domain/D08_port/contracts/logger.md）。
 * 行为条款：三级别 info/warn/error；同步调用不返回 Promise；失败不得抛错打断业务；
 * 结构化字段走 fields；凭据（token/password/API Key）不得写入日志，无例外。
 * 输出：一行一条 JSON（12-Factor XI），字段先经 H04 脱敏。
 */
import { redactObject, redactText } from '../../H04_security/src/secrets.mjs';

export const LOG_LEVELS = Object.freeze({ debug: 10, info: 20, warn: 30, error: 40 });

function safeNow(clock) {
  try {
    const ms = clock && typeof clock.now === 'function' ? clock.now() : Date.now();
    return new Date(Number.isFinite(ms) ? ms : Date.now()).toISOString();
  } catch {
    return new Date(0).toISOString();
  }
}

function defaultConsoleSink(line, record) {
  try {
    if (record.level === 'warn') console.warn(line);
    else if (record.level === 'error') console.error(line);
    else console.log(line);
  } catch {
    /* 输出通道坏了也不能打断业务 */
  }
}

/**
 * 结构化日志器工厂。
 * @param {{
 *   sink?: (line: string, record: object) => void,
 *   level?: 'debug'|'info'|'warn'|'error',
 *   name?: string,
 *   clock?: {now: () => number},
 *   baseFields?: Record<string, unknown>,
 *   secrets?: string[],
 * }} [opts]
 */
export function createLogger(opts = {}) {
  const sink = typeof opts.sink === 'function' ? opts.sink : defaultConsoleSink;
  const threshold = LOG_LEVELS[opts.level] ?? LOG_LEVELS.info;
  const clock = opts.clock;
  const secrets = opts.secrets || [];

  function buildLogger(name, baseFields) {
    const emit = (level, message, fields) => {
      if (LOG_LEVELS[level] < threshold) return;
      try {
        const merged = {
          ...(baseFields ? redactObject(baseFields, { secrets }) : {}),
          ...(fields && typeof fields === 'object' ? redactObject(fields, { secrets }) : {}),
        };
        // 保留字段先于业务字段写入，业务字段不得伪造 time/level/name/msg
        delete merged.time;
        delete merged.level;
        delete merged.name;
        delete merged.msg;
        const record = {
          time: safeNow(clock),
          level,
          ...(name ? { name } : {}),
          msg: redactText(typeof message === 'string' ? message : String(message ?? ''), secrets),
          ...merged,
        };
        let line;
        try {
          line = JSON.stringify(record);
        } catch {
          line = JSON.stringify({ time: record.time, level, msg: record.msg, fieldsError: '序列化失败' });
        }
        sink(line, record);
      } catch {
        /* 契约：失败不得抛错打断业务 */
      }
    };

    return {
      info(message, fields) { emit('info', message, fields); },
      warn(message, fields) { emit('warn', message, fields); },
      error(message, fields) { emit('error', message, fields); },
      debug(message, fields) { emit('debug', message, fields); },
      child(extra = {}) {
        return buildLogger(name, { ...(baseFields || {}), ...(extra && typeof extra === 'object' ? extra : {}) });
      },
      isEnabled(level) { return (LOG_LEVELS[level] ?? 0) >= threshold; },
    };
  }

  return buildLogger(opts.name, opts.baseFields);
}

/** 测试假件：内存日志器，保存结构化记录便于断言；同样执行脱敏与不抛错契约 */
export function createMemoryLogger(opts = {}) {
  const records = [];
  const logger = createLogger({
    ...opts,
    sink: (line, record) => {
      try {
        records.push(JSON.parse(line));
      } catch {
        records.push(record);
      }
    },
  });
  return {
    ...logger,
    records,
    clear() { records.length = 0; },
    last() { return records[records.length - 1]; },
  };
}

/** 静音日志器：显式需要"什么都不写"时使用 */
export function createNoopLogger() {
  const noop = () => {};
  const logger = { info: noop, warn: noop, error: noop, debug: noop, child() { return logger; }, isEnabled() { return false; } };
  return logger;
}