/**
 * C04 调度器 · 五字段 cron 解析与匹配（纯函数，无 IO/定时器）。
 *
 * 字段顺序：分 时 日 月 周（minute hour day-of-month month day-of-week）。
 * 取值：分 0-59，时 0-23，日 1-31，月 1-12，周 0-6（0=周日）。
 * 支持：星号全选、步长（星号斜杠 n）、单值、逗号列表、a-b 区间；不支持命名与秒级字段。
 * 行业对标：Quartz / cron 五字段语义的最小子集。
 */

const FIELDS = Object.freeze([
  { name: 'minute', min: 0, max: 59 },
  { name: 'hour', min: 0, max: 23 },
  { name: 'day', min: 1, max: 31 },
  { name: 'month', min: 1, max: 12 },
  { name: 'dow', min: 0, max: 6 },
]);

function parseField(expr, min, max) {
  const set = new Set();
  for (const part of expr.split(',')) {
    const token = part.trim();
    if (token === '*') {
      for (let v = min; v <= max; v += 1) set.add(v);
    } else if (token.startsWith('*/')) {
      const step = Number(token.slice(2));
      if (!Number.isSafeInteger(step) || step <= 0) throw new Error(`非法 cron 步长：${token}`);
      for (let v = min; v <= max; v += step) set.add(v);
    } else if (token.includes('-')) {
      const [lo, hi] = token.split('-').map(Number);
      if (!Number.isSafeInteger(lo) || !Number.isSafeInteger(hi) || lo < min || hi > max || lo > hi) {
        throw new Error(`非法 cron 区间：${token}`);
      }
      for (let v = lo; v <= hi; v += 1) set.add(v);
    } else if (/^\d+$/.test(token)) {
      const v = Number(token);
      if (v < min || v > max) throw new Error(`cron 值越界：${token}`);
      set.add(v);
    } else {
      throw new Error(`非法 cron 字段：${token}`);
    }
  }
  return set;
}

/**
 * 解析 cron 表达式为五个字段集合。
 * @param {string} expr
 * @returns {{ minute: Set<number>, hour: Set<number>, day: Set<number>, month: Set<number>, dow: Set<number> }}
 */
export function parseCron(expr) {
  if (typeof expr !== 'string') throw new TypeError('cron 表达式必须是字符串');
  const fields = expr.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error('cron 表达式必须是五字段：分 时 日 月 周');
  const [minute, hour, day, month, dow] = fields;
  return {
    minute: parseField(minute, FIELDS[0].min, FIELDS[0].max),
    hour: parseField(hour, FIELDS[1].min, FIELDS[1].max),
    day: parseField(day, FIELDS[2].min, FIELDS[2].max),
    month: parseField(month, FIELDS[3].min, FIELDS[3].max),
    dow: parseField(dow, FIELDS[4].min, FIELDS[4].max),
  };
}

/**
 * 判定给定 UTC 毫秒时间是否命中 cron。
 * @param {string} expr
 * @param {number} ts UTC 毫秒整数
 * @returns {boolean}
 */
export function matchesCron(expr, ts) {
  const cron = parseCron(expr);
  const date = new Date(ts);
  return (
    cron.minute.has(date.getUTCMinutes())
    && cron.hour.has(date.getUTCHours())
    && cron.day.has(date.getUTCDate())
    && cron.month.has(date.getUTCMonth() + 1)
    && cron.dow.has(date.getUTCDay())
  );
}
