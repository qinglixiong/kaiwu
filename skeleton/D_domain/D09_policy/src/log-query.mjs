/**
 * D09 监控日志套 · 纯函数内核（规格重实现自 scaffold-master MonitorStatsService + 日志查询）。
 * 过滤/分页/概览/趋势/热力/泳道，零 IO、零框架、零全局状态；时间由入参 now 注入（确定性，不读系统时钟）。
 * 日志时间格式 'yyyy-MM-dd HH:mm:ss'，按 UTC 解析为 epoch 秒以保证跨环境逐字节一致。
 */

/* ── 时间工具（纯，UTC）── */
function daysFromCivil(y, m, d) {
  y -= m <= 2 ? 1 : 0;
  const era = Math.floor(y / 400);
  const yoe = y - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}
/** 'yyyy-MM-dd HH:mm:ss' → epoch 秒（UTC）。 */
export function parseTime(s) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/);
  if (!m) return 0;
  const [, y, mo, d, h, mi, se] = m.map(Number);
  return daysFromCivil(y, mo, d) * 86400 + h * 3600 + mi * 60 + se;
}
const pad = (n) => String(n).padStart(2, '0');
function fmtTime(sec) {
  const days = Math.floor(sec / 86400);
  let rem = sec - days * 86400;
  const h = Math.floor(rem / 3600); rem -= h * 3600;
  const mi = Math.floor(rem / 60); const se = rem - mi * 60;
  // civil from days
  const z = days + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const y = yoe + era * 400;
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const mo = mp + (mp < 10 ? 3 : -9);
  const yy = y + (mo <= 2 ? 1 : 0);
  return `${yy}-${pad(mo)}-${pad(d)} ${pad(h)}:${pad(mi)}:${pad(se)}`;
}
const dayStart = (sec) => Math.floor(sec / 86400) * 86400;
const hourLabel = (sec) => `${pad(Math.floor((sec % 86400) / 3600))}:00`;
const dayLabel = (sec) => fmtTime(sec).slice(5, 10);

/* ── 分页 ── */
export function normalizePage(query) {
  const pageNum = Math.max(1, Number(query?.pageNum) || 1);
  const pageSize = Math.min(100, Math.max(1, Number(query?.pageSize) || 10));
  return { pageNum, pageSize, offset: (pageNum - 1) * pageSize };
}
export function paginate(rows, query) {
  const { pageNum, pageSize, offset } = normalizePage(query);
  return { rows: rows.slice(offset, offset + pageSize), total: rows.length, pageNum, pageSize };
}

/* ── 过滤 ── */
const like = (v, kw) => String(v ?? '').toLowerCase().includes(kw);
export function filterOperLogs(logs, { keyword, result } = {}) {
  const kw = String(keyword ?? '').trim().toLowerCase();
  return logs.filter((l) => {
    if (result != null && result !== '' && Number(l.result) !== Number(result)) return false;
    if (!kw) return true;
    return like(l.module, kw) || like(l.action, kw) || like(l.operName, kw) || like(l.requestUrl, kw) || like(l.ip, kw);
  }).sort((a, b) => parseTime(b.operTime) - parseTime(a.operTime) || b.id - a.id);
}
export function filterLoginLogs(logs, { keyword, status } = {}) {
  const kw = String(keyword ?? '').trim().toLowerCase();
  return logs.filter((l) => {
    if (status != null && status !== '' && Number(l.status) !== Number(status)) return false;
    if (!kw) return true;
    return like(l.username, kw) || like(l.ip, kw) || like(l.location, kw) || like(l.browser, kw) || like(l.msg, kw);
  }).sort((a, b) => parseTime(b.loginTime) - parseTime(a.loginTime) || b.id - a.id);
}

/* ── 窗口与趋势 ── */
function windowOf(range, nowSec) {
  const r = range === '7d' || range === '30d' ? range : '24h';
  const hourly = r === '24h';
  const spanSec = r === '24h' ? 86400 : r === '7d' ? 7 * 86400 : 30 * 86400;
  const since = hourly ? nowSec - spanSec : dayStart(nowSec) - (spanSec - 86400);
  return { range: r, hourly, since, now: nowSec };
}
function series(win, points, valueOf) {
  const buckets = [];
  if (win.hourly) {
    const startHour = Math.floor(win.since / 3600) * 3600;
    for (let t = startHour; t <= win.now; t += 3600) buckets.push({ label: hourLabel(t), start: t, end: t + 3600, total: 0, failed: 0 });
  } else {
    const days = win.range === '7d' ? 7 : 30;
    const startDay = dayStart(win.now) - (days - 1) * 86400;
    for (let t = startDay; t <= dayStart(win.now); t += 86400) buckets.push({ label: dayLabel(t), start: t, end: t + 86400, total: 0, failed: 0 });
  }
  for (const p of points) {
    const sec = parseTime(p.time);
    if (sec < win.since || sec > win.now) continue;
    const b = buckets.find((x) => sec >= x.start && sec < x.end);
    if (b) { b.total += 1; if (valueOf(p) === 0) b.failed += 1; }
  }
  return buckets.map(({ label, total, failed }) => ({ label, total, failed }));
}
const successRate = (total, failed) => (total === 0 ? 100 : Math.round(((total - failed) / total) * 1000) / 10);

export function operStats(logs, { range, now } = {}) {
  const nowSec = parseTime(now);
  const win = windowOf(range, nowSec);
  const inWin = logs.filter((l) => { const s = parseTime(l.operTime); return s >= win.since && s <= win.now; });
  const total = inWin.length;
  const failed = inWin.filter((l) => Number(l.result) === 0).length;
  const costs = inWin.map((l) => Number(l.cost) || 0).filter((c) => c > 0).sort((a, b) => a - b);
  const avgCost = costs.length ? Math.round(costs.reduce((a, b) => a + b, 0) / costs.length) : 0;
  const p95Cost = costs.length ? costs[Math.min(costs.length - 1, Math.ceil(costs.length * 0.95) - 1)] : 0;
  const activeUsers = new Set(inWin.map((l) => l.operName).filter(Boolean)).size;
  return {
    range: win.range, total, failed, successRate: successRate(total, failed), avgCost, p95Cost, activeUsers,
    series: series(win, inWin.map((l) => ({ time: l.operTime, result: l.result })), (p) => Number(p.result)),
  };
}

export function loginStats(logs, { range, now } = {}) {
  const nowSec = parseTime(now);
  const win = windowOf(range, nowSec);
  const inWin = logs.filter((l) => { const s = parseTime(l.loginTime); return s >= win.since && s <= win.now; });
  const total = inWin.length;
  const failed = inWin.filter((l) => Number(l.status) === 0).length;
  const users = new Set(inWin.map((l) => l.username).filter(Boolean)).size;
  const ips = new Set(inWin.map((l) => l.ip).filter(Boolean)).size;
  return {
    range: win.range, total, failed, successRate: successRate(total, failed), users, ips,
    series: series(win, inWin.map((l) => ({ time: l.loginTime, status: l.status })), (p) => Number(p.status)),
  };
}

export const DEFAULT_ALERT_THRESHOLD = 5;
export function loginHeatmap(logs, { days, now, threshold } = {}) {
  const span = Number(days) >= 30 ? 30 : 7;
  const nowSec = parseTime(now);
  const since = dayStart(nowSec) - (span - 1) * 86400;
  const th = Math.max(1, Number(threshold) || DEFAULT_ALERT_THRESHOLD);
  const inWin = logs.filter((l) => { const s = parseTime(l.loginTime); return s >= since && s <= nowSec; });
  const cellMap = new Map();
  for (const l of inWin) {
    const s = parseTime(l.loginTime);
    const dow = Math.floor(s / 86400 + 4) % 7; // 1970-01-01 是星期四(4)；0=周日
    const hour = Math.floor((s % 86400) / 3600);
    const key = `${dow}-${hour}`;
    const c = cellMap.get(key) || { dow, hour, total: 0, failed: 0 };
    c.total += 1; if (Number(l.status) === 0) c.failed += 1;
    cellMap.set(key, c);
  }
  const cells = [...cellMap.values()].sort((a, b) => a.dow - b.dow || a.hour - b.hour);
  const anomaly = (kind, keyFn) => {
    const g = new Map();
    for (const l of inWin) {
      const key = keyFn(l); if (!key) continue;
      const a = g.get(key) || { kind, key, failed: 0, total: 0, users: new Set(), first: null, last: null };
      a.total += 1; if (Number(l.status) === 0) a.failed += 1;
      if (l.username) a.users.add(l.username);
      const s = parseTime(l.loginTime);
      if (a.first == null || s < a.first) a.first = s;
      if (a.last == null || s > a.last) a.last = s;
      g.set(key, a);
    }
    return [...g.values()].filter((a) => a.failed >= th).map((a) => ({
      kind: a.kind, key: a.key, failed: a.failed, total: a.total, spread: a.users.size,
      firstTime: fmtTime(a.first), lastTime: fmtTime(a.last),
    }));
  };
  const anomalies = [...anomaly('ip', (l) => l.ip), ...anomaly('user', (l) => l.username)].sort((a, b) => b.failed - a.failed);
  return { days: span, since: fmtTime(since), threshold: th, cells, anomalies };
}

export const MERGE_GAP_SECONDS = 15 * 60;
export const BLOCK_ID_LIMIT = 50;
export function operTimeline(logs, { date, now } = {}) {
  const nowSec = parseTime(now);
  const day = date ? parseTime(`${date} 00:00:00`) : dayStart(nowSec);
  const dayEnd = day + 86400;
  const points = logs.filter((l) => { const s = parseTime(l.operTime); return s >= day && s < dayEnd; })
    .map((l) => ({ ...l, sec: parseTime(l.operTime) - day }))
    .sort((a, b) => a.sec - b.sec || a.id - b.id);
  const lanes = new Map();
  const open = new Map();
  for (const p of points) {
    const module = String(p.module);
    let block = open.get(module);
    if (!block || p.sec - block.endSec > MERGE_GAP_SECONDS) {
      block = { startSec: p.sec, endSec: p.sec, count: 0, failed: 0, maxCost: 0, ids: [] };
      if (!lanes.has(module)) lanes.set(module, []);
      lanes.get(module).push(block);
      open.set(module, block);
    }
    block.endSec = p.sec;
    block.count += 1;
    if (Number(p.result) === 0) block.failed += 1;
    block.maxCost = Math.max(block.maxCost, Number(p.cost) || 0);
    if (block.ids.length < BLOCK_ID_LIMIT) block.ids.push(p.id);
  }
  const laneRows = [...lanes.entries()].map(([module, blocks]) => ({
    module, count: blocks.reduce((a, b) => a + b.count, 0), blocks,
  })).sort((a, b) => b.count - a.count);
  const isToday = day === dayStart(nowSec);
  return { date: fmtTime(day).slice(0, 10), nowSec: isToday ? nowSec - day : null, lanes: laneRows };
}

/** CSV 导出（操作日志）。 */
export function operLogsCsv(logs) {
  const head = ['ID', '模块', '操作', '请求方法', '请求地址', '操作人', '部门', 'IP', '地点', '耗时ms', '结果', '错误信息', '操作时间'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.join(',')];
  for (const l of logs) lines.push([l.id, l.module, l.action, l.requestMethod, l.requestUrl, l.operName, l.deptName, l.ip, l.location, l.cost, Number(l.result) === 1 ? '成功' : '失败', l.errorMsg, l.operTime].map(esc).join(','));
  return lines.join('\n');
}
export function loginLogsCsv(logs) {
  const head = ['ID', '账号', 'IP', '地点', '浏览器', '操作系统', '状态', '提示消息', '登录时间'];
  const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
  const lines = [head.join(',')];
  for (const l of logs) lines.push([l.id, l.username, l.ip, l.location, l.browser, l.os, Number(l.status) === 1 ? '成功' : '失败', l.msg, l.loginTime].map(esc).join(','));
  return lines.join('\n');
}