// A04 端侧用例层 · 离线队列 / 重放 / 冲突处理
// 职责：把用户任务级命令编排成对 DataSource 端口的调用——先入队持久化，联网后按序重放，
// 比较写冲突登记为开放冲突并交回调用方裁决。本层只编排，不藏业务规则；存储与远端均为注入端口。
import { UseCaseError } from './errors.mjs';

const COMMAND_KIND = 'offline-command';
const OPS = new Set(['create', 'update', 'delete']);
// 内置冲突策略（示例）：server 采纳远端、local 本地覆盖、merge 调用方给合并结果。
// 平台不预设默认冲突结论；未声明策略时不得猜测 LWW，未知策略显式报错。
const BUILTIN_STRATEGIES = new Set(['server', 'local', 'merge']);

function defaultNewId() {
  return `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 命令形状校验：只做结构校验，不写业务规则。 */
function assertCommand(command = {}) {
  if (!OPS.has(command.op)) throw new UseCaseError(`离线命令 op 必须是 ${[...OPS].join('/')}`);
  if (!command.idempotencyKey || typeof command.idempotencyKey !== 'string') {
    throw new UseCaseError('离线命令缺少 idempotencyKey');
  }
  if ((command.op === 'update' || command.op === 'delete') && !command.recordId) {
    throw new UseCaseError(`${command.op} 命令必须带 recordId`);
  }
  if (command.payload != null && (typeof command.payload !== 'object' || Array.isArray(command.payload))) {
    throw new UseCaseError('离线命令 payload 必须是对象');
  }
}

/**
 * @param {{
 *   queueStore: import('#a07').DataSource,
 *   remote: import('#a07').DataSource,
 *   now?: () => number,
 *   newId?: () => string,
 * }} deps
 */
export class OfflineUseCaseQueue {
  constructor({ queueStore, remote, now = () => Date.now(), newId = defaultNewId, conflictResolver } = {}) {
    if (!queueStore || typeof queueStore.save !== 'function') throw new UseCaseError('queueStore 必须实现 DataSource 端口');
    if (!remote || typeof remote.save !== 'function') throw new UseCaseError('remote 必须实现 DataSource 端口');
    if (conflictResolver !== undefined && (typeof conflictResolver !== 'object' || typeof conflictResolver.resolve !== 'function')) {
      throw new UseCaseError('conflictResolver 必须提供 resolve 函数');
    }
    this.queueStore = queueStore;
    this.remote = remote;
    this.now = now;
    this.newId = newId;
    this.conflictResolver = conflictResolver;
  }

  /** 入队一条离线命令（按 idempotencyKey 去重），持久化后返回命令。 */
  async submit(command) {
    assertCommand(command);
    const existing = await this.queueStore.list({ where: { idempotencyKey: command.idempotencyKey } });
    const dup = existing.rows[0];
    if (dup) return dup;

    const id = command.id ?? this.newId();
    const record = {
      id,
      kind: COMMAND_KIND,
      op: command.op,
      recordId: command.recordId ?? null,
      payload: command.payload ?? {},
      baseVersion: command.baseVersion ?? null,
      idempotencyKey: command.idempotencyKey,
      status: 'pending',
      createdAt: this.now(),
      updatedAt: this.now(),
    };
    await this.queueStore.save(record);
    return record;
  }

  /** 全部排队命令（pending / error / conflict）。 */
  async list() {
    const page = await this.queueStore.list({ where: { kind: COMMAND_KIND } });
    return page.rows;
  }

  /** 待重放命令数（pending / error）。 */
  async pendingCount() {
    const commands = await this.list();
    return commands.filter((c) => c.status === 'pending' || c.status === 'error').length;
  }

  /** 未解决冲突数。 */
  async openConflictCount() {
    return (await this.openConflicts()).length;
  }

  /** 按 FIFO 顺序把排队命令重放到 remote：成功出队；冲突登记开放冲突；其余失败标记 error。 */
  async replay() {
    const commands = await this.list();
    const pending = commands.filter((c) => c.status === 'pending' || c.status === 'error');
    const applied = [];
    const conflicts = [];
    const failed = [];

    for (const command of pending) {
      try {
        await this._replayOne(command);
        applied.push(command.id);
        await this.queueStore.remove(command.id);
      } catch (error) {
        const isConflict = error?.status === 409;
        const next = {
          ...command,
          status: isConflict ? 'conflict' : 'error',
          error: error?.message ?? String(error),
          updatedAt: this.now(),
        };
        await this.queueStore.save(next);
        if (isConflict) conflicts.push({ conflictId: command.id, recordId: command.recordId, idempotencyKey: command.idempotencyKey });
        else failed.push({ commandId: command.id, message: error?.message ?? String(error) });
      }
    }

    return { applied, conflicts, failed };
  }

  async _replayOne(command) {
    const expectVersion = command.baseVersion == null ? undefined : command.baseVersion;
    if (command.op === 'delete') {
      await this.remote.remove(command.recordId);
      return;
    }
    if (command.op === 'create') {
      const record = { id: command.recordId ?? this.newId(), ...command.payload };
      await this.remote.save(record, { expectVersion });
      return;
    }
    const record = { ...command.payload, id: command.recordId };
    await this.remote.save(record, { expectVersion });
  }

  /** 失败命令重置为待重放。 */
  async retryFailed() {
    const commands = await this.list();
    let retried = 0;
    for (const command of commands) {
      if (command.status !== 'error') continue;
      await this.queueStore.save({ ...command, status: 'pending', updatedAt: this.now() });
      retried += 1;
    }
    return retried;
  }

  /**
   * 裁决开放冲突：
   *  - 内置策略：'server' 采纳远端现状；'local' 以本地 payload 覆盖远端；'merge' 用调用方给的合并结果回写；
   *  - 注入 conflictResolver 插件时，由插件裁决返回 { strategy, record }；策略名仍必须落在 server/local/merge。
   * 平台不预设 LWW 等默认结论；未知策略显式报错。裁决成功后命令出队；冲突未解决前保留在队列。
   */
  async resolveConflict({ conflictId, strategy = 'server', payload } = {}) {
    const commands = await this.list();
    const command = commands.find((c) => c.id === conflictId);
    if (!command) throw new UseCaseError(`开放冲突不存在：${conflictId}`);

    let chosenStrategy;
    let record;
    if (this.conflictResolver) {
      const remoteRecord = await this.remote.get(command.recordId).catch(() => null);
      const decision = await this.conflictResolver.resolve({
        command,
        remoteRecord,
        localPayload: command.payload,
        baseVersion: command.baseVersion,
        payload,
      });
      if (!decision || !BUILTIN_STRATEGIES.has(decision.strategy)) {
        throw new UseCaseError('冲突策略必须是 server/local/merge');
      }
      chosenStrategy = decision.strategy;
      record = decision.record;
    } else {
      if (!BUILTIN_STRATEGIES.has(strategy)) {
        throw new UseCaseError('冲突策略必须是 server/local/merge');
      }
      chosenStrategy = strategy;
      if (chosenStrategy !== 'server') {
        const merged = chosenStrategy === 'merge' ? payload : { ...command.payload, ...(payload ?? {}) };
        record = { ...merged, id: command.recordId };
      }
    }

    if (chosenStrategy !== 'server') {
      if (!record) throw new UseCaseError(`策略 ${chosenStrategy} 必须提供回写记录`);
      await this.remote.save(record, { expectVersion: command.baseVersion == null ? undefined : command.baseVersion });
    }
    await this.queueStore.remove(command.id);
    return { conflictId, strategy: chosenStrategy, recordId: command.recordId, resolved: true };
  }

  /** 清空队列（丢弃全部待重放/冲突命令）；返回清除条数。 */
  async clear() {
    const commands = await this.list();
    for (const command of commands) await this.queueStore.remove(command.id);
    return commands.length;
  }

  /** 未解决冲突列表。 */
  async openConflicts() {
    const commands = await this.list();
    return commands.filter((c) => c.status === 'conflict').map((c) => ({
      conflictId: c.id,
      recordId: c.recordId,
      idempotencyKey: c.idempotencyKey,
      baseVersion: c.baseVersion,
    }));
  }
}

/** 工厂：注入队列存储（本地/内存）与远端数据源。 */
export function createOfflineUseCaseQueue(deps) {
  return new OfflineUseCaseQueue(deps);
}
