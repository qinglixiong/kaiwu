/**
 * Bottom 全局状态聚合（纯函数）。
 * Bottom 只显示摘要与入口：运行模式、Runtime 连接、同步、任务、部署健康与安全事件。
 * 状态必须同时给出 level + iconId + label + detail，不允许只靠颜色表达；连接状态不等同于同步状态。
 */
export type ShellMode = 'local' | 'hosted' | 'hybrid';

export type StatusLevel = 'normal' | 'attention' | 'warning' | 'critical';
export type RuntimeConnection = 'online' | 'connecting' | 'offline' | 'unknown';
export type SyncState = 'synced' | 'syncing' | 'queued' | 'conflict' | 'stale' | 'offline';

export interface RuntimeStatusInput {
  connection: RuntimeConnection;
  lastSeenAt?: string;
}

export interface SyncStatusInput {
  state: SyncState;
  lastSyncedAt?: string;
  pendingChanges?: number;
}

export interface TaskStatusInput {
  running: number;
  failed: number;
  pendingConfirmations: number;
  topTaskId?: string;
}

export interface ServiceHealthInput {
  state: 'healthy' | 'degraded' | 'down';
}

export interface BottomStatusInput {
  mode: ShellMode;
  runtime: RuntimeStatusInput;
  sync: SyncStatusInput;
  tasks: TaskStatusInput;
  health?: ServiceHealthInput;
  securityEvent?: boolean;
}

export type BottomStatusId = 'mode' | 'runtime' | 'sync' | 'tasks' | 'health' | 'security';

export interface BottomStatusItem {
  id: BottomStatusId;
  level: StatusLevel;
  iconId: string;
  label: string;
  detail: string;
  /** 点击后跳转/打开的面板标识；null 表示仅展示。 */
  action: string | null;
  /** 数据是否可能过期（离线/断连后保留的最后已知快照）。 */
  stale: boolean;
}

export interface BottomStatusSummary {
  items: readonly BottomStatusItem[];
  overall: StatusLevel;
}

const LEVEL_RANK: Record<StatusLevel, number> = { normal: 0, attention: 1, warning: 2, critical: 3 };

export function maxLevel(a: StatusLevel, b: StatusLevel): StatusLevel {
  return LEVEL_RANK[a] >= LEVEL_RANK[b] ? a : b;
}

function modeItem(mode: ShellMode): BottomStatusItem {
  if (mode === 'local') return { id: 'mode', level: 'normal', iconId: 'laptop', label: 'Local', detail: '本机模式 · 无需云端账号', action: null, stale: false };
  if (mode === 'hosted') return { id: 'mode', level: 'normal', iconId: 'cloud', label: 'Hosted', detail: '云端模式 · 统一账号与组织', action: null, stale: false };
  return { id: 'mode', level: 'normal', iconId: 'link', label: 'Hybrid', detail: '混合模式 · 云端界面 + 本地节点', action: null, stale: false };
}

function runtimeItem(runtime: RuntimeStatusInput): BottomStatusItem {
  switch (runtime.connection) {
    case 'online':
      return { id: 'runtime', level: 'normal', iconId: 'plug-connected', label: 'Runtime 在线', detail: runtime.lastSeenAt ? `最后心跳 ${runtime.lastSeenAt}` : '节点连接正常', action: 'runtime.details', stale: false };
    case 'connecting':
      return { id: 'runtime', level: 'attention', iconId: 'plug-connecting', label: 'Runtime 连接中', detail: '正在建立与本地节点的连接', action: 'runtime.details', stale: false };
    case 'offline':
      return { id: 'runtime', level: 'warning', iconId: 'plug-offline', label: 'Runtime 离线', detail: runtime.lastSeenAt ? `最后在线 ${runtime.lastSeenAt} · 本地执行不可用` : '本地节点未连接 · 本地执行不可用', action: 'runtime.connect', stale: true };
    default:
      return { id: 'runtime', level: 'attention', iconId: 'plug-unknown', label: 'Runtime 状态未知', detail: '尚未收到节点状态', action: 'runtime.details', stale: true };
  }
}

function syncItem(sync: SyncStatusInput): BottomStatusItem {
  const pending = sync.pendingChanges && sync.pendingChanges > 0 ? ` · ${sync.pendingChanges} 项待同步` : '';
  switch (sync.state) {
    case 'synced':
      return { id: 'sync', level: 'normal', iconId: 'sync-done', label: '已同步', detail: sync.lastSyncedAt ? `上次同步 ${sync.lastSyncedAt}` : '项目元数据已同步', action: 'sync.details', stale: false };
    case 'syncing':
      return { id: 'sync', level: 'attention', iconId: 'sync-running', label: '同步中', detail: `正在同步元数据${pending}`, action: 'sync.details', stale: false };
    case 'queued':
      return { id: 'sync', level: 'attention', iconId: 'sync-queued', label: '同步排队', detail: `等待同步${pending}`, action: 'sync.details', stale: false };
    case 'conflict':
      return { id: 'sync', level: 'warning', iconId: 'sync-conflict', label: '同步冲突', detail: '存在冲突需要处理，保留双方快照', action: 'sync.conflicts', stale: false };
    case 'stale':
      return { id: 'sync', level: 'warning', iconId: 'sync-stale', label: '同步已过期', detail: sync.lastSyncedAt ? `最后同步 ${sync.lastSyncedAt} · 当前为缓存快照` : '当前为最后已知快照', action: 'sync.details', stale: true };
    default:
      return { id: 'sync', level: 'warning', iconId: 'sync-offline', label: '同步离线', detail: '无法同步，显示最后已知状态', action: 'sync.details', stale: true };
  }
}

function taskItem(tasks: TaskStatusInput): BottomStatusItem {
  const detailParts: string[] = [];
  if (tasks.running > 0) detailParts.push(`${tasks.running} 个任务执行中`);
  if (tasks.pendingConfirmations > 0) detailParts.push(`${tasks.pendingConfirmations} 项待确认`);
  if (tasks.failed > 0) detailParts.push(`${tasks.failed} 个任务失败`);
  const detail = detailParts.length ? detailParts.join(' · ') : '没有运行中的任务';
  const level: StatusLevel = tasks.failed > 0 ? 'warning' : tasks.pendingConfirmations > 0 ? 'attention' : 'normal';
  const iconId = tasks.failed > 0 ? 'task-failed' : tasks.pendingConfirmations > 0 ? 'task-pending' : tasks.running > 0 ? 'task-running' : 'task-idle';
  const label = tasks.failed > 0 ? '任务失败' : tasks.pendingConfirmations > 0 ? '待确认' : tasks.running > 0 ? '任务执行中' : '无运行任务';
  return { id: 'tasks', level, iconId, label, detail, action: 'tasks.open', stale: false };
}

function healthItem(health: ServiceHealthInput): BottomStatusItem {
  if (health.state === 'healthy') return { id: 'health', level: 'normal', iconId: 'health-ok', label: '服务健康', detail: '当前部署环境运行正常', action: 'delivery.health', stale: false };
  if (health.state === 'degraded') return { id: 'health', level: 'attention', iconId: 'health-degraded', label: '服务降级', detail: '部分能力降级运行', action: 'delivery.health', stale: false };
  return { id: 'health', level: 'critical', iconId: 'health-down', label: '服务不可用', detail: '部署环境不可用，需要立即处理', action: 'delivery.health', stale: false };
}

/** 聚合 Bottom 状态项：每项都有 level/icon/label/detail，overall 取最高级别。 */
export function deriveBottomStatus(input: BottomStatusInput): BottomStatusSummary {
  const items: BottomStatusItem[] = [modeItem(input.mode), runtimeItem(input.runtime), syncItem(input.sync), taskItem(input.tasks)];
  if (input.health) items.push(healthItem(input.health));
  if (input.securityEvent === true) {
    items.push({ id: 'security', level: 'critical', iconId: 'security-alert', label: '安全事件', detail: '存在需要立即处理的身份或权限安全事件', action: 'security.events', stale: false });
  }
  const overall = items.reduce<StatusLevel>((acc, item) => maxLevel(acc, item.level), 'normal');
  return { items, overall };
}
