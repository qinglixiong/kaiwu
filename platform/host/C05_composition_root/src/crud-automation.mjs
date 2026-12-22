/**
 * C05 装配根 · 声明式自动化引擎、连接器清单与 Outbox Worker（S29）
 * 只做编排与适配：条件/模板走 D01；通知走 F06；出站 Webhook 走 F03 安全客户端；
 * 白名单用例走 C01 use-case runtime；Outbox 投递与消费去重走 F01 relay/幂等消费。
 * 不内置任何供应商账号或凭据；连接器适配器由装配方注入。
 */
import { evaluateCondition, renderTemplateValue, renderTemplateString } from '#d01';
import { createOutboxRelay, createIdempotentConsumer, createMemoryCursorStore } from '#f01';

export const CONNECTOR_MANIFEST = Object.freeze([
  Object.freeze({ kind: 'email', title: '邮件', interface: 'send({to, subject, html?, text?})', note: '经 F06 通知服务/渠道适配器注入，不内置供应商账号' }),
  Object.freeze({ kind: 'sms', title: '短信', interface: 'send({to, text})', note: '供应商适配器由装配方注入，不内置账号' }),
  Object.freeze({ kind: 'storage', title: '对象存储', interface: 'send({key, body, contentType?})', note: '经 F05 适配器注入，不内置桶凭据' }),
  Object.freeze({ kind: 'payment', title: '支付', interface: 'send({orderId, amount, idempotencyKey})', note: '支付适配器由装配方注入，不内置商户密钥' }),
  Object.freeze({ kind: 'webhook', title: '出站 Webhook', interface: 'invoke({payload, idempotencyKey, event})', note: '经 F03 安全客户端：签名/SSRF/重定向上限/超时/幂等' }),
]);

/** 连接器注册表：清单化声明 + 已注入适配器判定；不暴露凭据/secret。 */
export function createConnectorRegistry({ adapters = {} } = {}) {
  if (adapters === null || typeof adapters !== 'object' || Array.isArray(adapters)) throw new TypeError('adapters 必须是 {名称: 适配器} 对象');
  const map = new Map();
  for (const [name, adapter] of Object.entries(adapters)) {
    if (!adapter || typeof adapter !== 'object') throw new TypeError(`连接器 ${name} 必须是对象`);
    if (typeof adapter.invoke !== 'function' && typeof adapter.send !== 'function') throw new TypeError(`连接器 ${name} 需要 invoke 或 send`);
    if (typeof adapter.kind !== 'string' || !adapter.kind) throw new TypeError(`连接器 ${name} 需要 kind`);
    map.set(name, adapter);
  }
  return Object.freeze({
    has: (name) => map.has(name),
    get: (name) => map.get(name) ?? null,
    names: () => [...map.keys()],
    async invoke(name, input, ctx = {}) {
      const adapter = map.get(name);
      if (!adapter) {
        const err = new Error(`未知连接器：${String(name)}`);
        err.code = 'CONNECTOR_UNKNOWN';
        throw err;
      }
      if (typeof adapter.invoke === 'function') return adapter.invoke(input, ctx);
      return adapter.send(input, ctx);
    },
    manifest() {
      return CONNECTOR_MANIFEST.map((m) => {
        const configured = [...map.values()].filter((a) => a.kind === m.kind).length;
        return { ...m, configured };
      });
    },
    describe() {
      return [...map.entries()].map(([name, a]) => ({ name, kind: a.kind, title: a.title ?? name }));
    },
  });
}

/** 把 F03 出站客户端包装成 webhook 连接器；secret 仅闭包持有，不出现在描述/错误。 */
export function createWebhookConnector({ name = 'erp', title = 'ERP Webhook', webhookClient, url, secret }) {
  if (!webhookClient || typeof webhookClient.send !== 'function') throw new TypeError('需要 F03 outbound webhook client');
  if (typeof url !== 'string' || !url) throw new TypeError('Webhook 连接器需要 url');
  if (typeof secret !== 'string' || !secret) throw new TypeError('Webhook 连接器需要 secret');
  return Object.freeze({
    kind: 'webhook', name, title,
    invoke: ({ payload, idempotencyKey, event } = {}) => webhookClient.send({ url, payload, secret, id: event?.id, idempotencyKey }),
  });
}

function automationDefinitionsOf(contracts) {
  const defs = new Map();
  for (const contract of contracts) {
    for (const auto of contract.automations ?? []) {
      const key = `${contract.name}.${auto.name}`;
      if (defs.has(key)) throw new TypeError(`自动化重复：${key}`);
      defs.set(key, { contract, auto, key });
    }
  }
  return defs;
}

function buildContext(event) {
  const data = event?.data ?? {};
  const after = data.after ?? null;
  const before = data.before ?? null;
  const meta = { id: event.id, type: event.type, source: event.source, subject: event.subject, time: event.time, tenant: data.tenant ?? null };
  return {
    ...data,
    ...(after && typeof after === 'object' ? after : {}),
    event: meta,
    data,
    after: after ?? {},
    before: before ?? {},
  };
}

async function withTransactions(sources, work) {
  const unique = [];
  const seen = new Set();
  for (const s of sources) if (s && typeof s.transaction === 'function' && !seen.has(s)) { seen.add(s); unique.push(s); }
  let chain = work;
  for (const s of unique) { const next = chain; chain = () => s.transaction(next); }
  return chain();
}

/**
 * @param {{
 *   contracts: object[],
 *   source: object,
 *   ids: { newId: () => string },
 *   clock?: { now: () => number },
 *   connectors?: ReturnType<typeof createConnectorRegistry>,
 *   notificationService?: object,
 *   inboxSource?: object,
 *   useCaseRuntime?: { run: Function, listDeclarations?: Function },
 *   allowedUseCases?: string[],
 *   useCaseActor?: object,
 *   audit?: Function | { record: Function },
 * }} options
 */
async function recordAuditImpl(__ctx, entry) {
  const { audit } = __ctx;

    if (!audit) return;
    if (typeof audit === 'function') await audit(entry);
    else await audit.record(entry);

}

async function readAllRunsImpl(__ctx) {
  const { source } = __ctx;

    const result = await source.list({});
    return Array.isArray(result?.rows) ? result.rows : [];

}

async function saveRunImpl(__ctx, run) {
  const { source } = __ctx;

    const current = await source.get(run.id);
    await source.save(run, current && current.version !== undefined ? { expectVersion: current.version } : {});
    return (await source.get(run.id)) ?? run;

}

async function handleEventImpl(__ctx, event) {
  const { defs, nowMs, clone, source, ids, readAllRuns, saveRun, handleEvent } = __ctx;

    if (!event || typeof event.type !== 'string' || !event.type) throw new TypeError('handleEvent 需要事件对象');
    const eventId = event.id ?? `${event.type}:${nowMs()}`;
    const created = [];
    for (const { contract, auto, key } of defs.values()) {
      if (!auto.enabled) continue;
      if (auto.event !== event.type) continue;
      const eventKey = `${contract.name}.${auto.name}\u0000${event.source ?? ''}\u0000${eventId}`;
      const existing = (await readAllRuns()).find((r) => r.eventKey === eventKey);
      if (existing) { created.push({ run: clone(existing), duplicate: true }); continue; }
      const ctx = buildContext(event);
      if (!evaluateCondition(auto.when, ctx)) continue;
      const now = nowMs();
      const run = {
        id: ids.newId(), automation: key, contract: contract.name, autoName: auto.name,
        eventKey, event: clone({ id: eventId, source: event.source ?? `crud:${contract.name}`, type: event.type, subject: event.subject, time: event.time, data: event.data ?? null }),
        tenant: event.data?.tenant ?? null,
        status: 'pending', attempts: 0, stepIndex: 0, steps: [], error: null,
        nextRunAt: now, createdAt: now, updatedAt: now,
      };
      await saveRun(run);
      created.push({ run: clone(run), duplicate: false });
    }
    return { created };

}

async function executeActionImpl(__ctx, action, run, stepIndex, now) {
  const { allowed, ids, connectors, notificationService, inboxSource, useCaseRuntime, useCaseActor } = __ctx;

    const ctx = buildContext(run.event);
    const idempotencyKey = `${run.id}:${stepIndex}`;
    if (action.type === 'inbox') {
      if (!inboxSource) throw Object.assign(new Error('自动化 inbox 动作缺少 inboxSource'), { code: 'AUTOMATION_CONFIG_INVALID' });
      const row = {
        id: ids.newId(), tenantId: run.tenant, kind: action.kind ?? 'inbox',
        to: renderTemplateString(action.to, ctx),
        title: renderTemplateString(action.title, ctx),
        body: action.body ? renderTemplateString(action.body, ctx) : '',
        status: 'unread', sourceRunId: run.id, createdAt: now,
      };
      await inboxSource.save(row);
      return { type: action.type, id: row.id };
    }
    if (action.type === 'notify') {
      if (!notificationService || typeof notificationService.send !== 'function') {
        throw Object.assign(new Error('自动化 notify 动作缺少 F06 notificationService'), { code: 'AUTOMATION_CONFIG_INVALID' });
      }
      const channel = action.channel ?? 'email';
      const vars = action.vars ? renderTemplateValue(action.vars, ctx, { escapeHtml: false }) : { ...ctx, ...(ctx.after && typeof ctx.after === 'object' ? ctx.after : {}) };
      const sent = await notificationService.send({
        channel, template: action.template, to: renderTemplateString(action.to, ctx), vars, idempotencyKey,
      });
      return { type: action.type, channel, id: sent?.id ?? null, status: sent?.status ?? 'sent' };
    }
    if (action.type === 'webhook') {
      const payload = action.payload !== undefined ? renderTemplateValue(action.payload, ctx) : { event: run.event };
      const headers = action.headers ? renderTemplateValue(action.headers, ctx) : undefined;
      const result = await connectors.invoke(action.connector, { payload, headers, idempotencyKey, event: run.event, runId: run.id }, { tenant: run.tenant });
      return { type: action.type, connector: action.connector, status: result?.status ?? 'ok', replayed: result?.replayed === true };
    }
    if (action.type === 'useCase') {
      if (!useCaseRuntime || typeof useCaseRuntime.run !== 'function') {
        throw Object.assign(new Error('自动化 useCase 动作缺少 useCaseRuntime'), { code: 'AUTOMATION_CONFIG_INVALID' });
      }
      if (!allowed.has(action.useCase)) throw Object.assign(new Error(`用例未在白名单：${action.useCase}`), { code: 'AUTOMATION_USE_CASE_FORBIDDEN' });
      const payload = action.payload ? renderTemplateValue(action.payload, ctx) : { ...ctx.data };
      const result = await useCaseRuntime.run({ useCase: action.useCase, actor: useCaseActor, tenant: run.tenant, payload, idempotencyKey });
      return { type: action.type, useCase: action.useCase, result };
    }
    throw Object.assign(new Error(`未知自动化动作：${action.type}`), { code: 'AUTOMATION_ACTION_UNKNOWN' });

}

async function processRunImpl(__ctx, runId, now) {
  const { defs, running, clone, source, inboxSource, saveRun, executeAction } = __ctx;

    if (running.has(runId)) return null;
    running.add(runId);
    try {
      let run = await source.get(runId);
      if (!run || run.status !== 'pending' || run.nextRunAt > now) return run;
      const found = defs.get(run.automation);
      if (!found) { run.status = 'dead'; run.error = '自动化定义不存在'; run.updatedAt = now; return saveRun(run); }
      const { auto } = found;
      while (run.stepIndex < auto.actions.length) {
        const index = run.stepIndex;
        const action = auto.actions[index];
        try {
          let result;
          if (action.type === 'inbox') {
            // 纯数据库步骤：放入 savepoint（source/inboxSource 事务）内执行并一起提交步骤位点。
            result = await withTransactions([source, inboxSource], async () => {
              const res = await executeAction(action, run, index, now);
              run.steps.push({ index, type: action.type, status: 'ok', at: now, summary: res });
              run.stepIndex += 1;
              run.attempts = 0;
              await saveRun(run);
              return res;
            });
          } else {
            result = await executeAction(action, run, index, now);
            run.steps.push({ index, type: action.type, status: 'ok', at: now, summary: result });
            run.stepIndex += 1;
            run.attempts = 0;
          }
          run.updatedAt = now;
          if (run.stepIndex >= auto.actions.length) {
            run.status = 'completed'; run.finishedAt = now; run.error = null;
          }
          run = await saveRun(run);
          if (run.status === 'completed') break;
        } catch (error) {
          run.attempts += 1;
          const code = error?.code ?? 'AUTOMATION_STEP_FAILED';
          const message = error?.message ?? String(error);
          run.steps.push({ index, type: action.type, status: 'failed', at: now, attempt: run.attempts, errorCode: code, message });
          run.error = { step: index, code, message };
          run.updatedAt = now;
          if (run.attempts >= auto.maxAttempts) {
            run.status = 'dead'; run.deadAt = now;
          } else {
            run.nextRunAt = now + auto.backoffMs * 2 ** (run.attempts - 1);
          }
          run = await saveRun(run);
          break; // 默认失败即停，后续步骤不执行
        }
      }
      return clone(run);
    } finally {
      running.delete(runId);
    }

}

async function runOnceImpl(__ctx, { now, max = 100 } = {}) {
  const { nowMs, readAllRuns, processRun } = __ctx;

    const at = now ?? nowMs();
    const runs = (await readAllRuns())
      .filter((r) => r.status === 'pending' && r.nextRunAt <= at)
      .sort((a, b) => a.createdAt - b.createdAt || String(a.id).localeCompare(String(b.id)))
      .slice(0, max);
    const processed = [];
    for (const r of runs) {
      const out = await processRun(r.id, at);
      if (out) processed.push(out);
    }
    return { processed, count: processed.length };

}

async function listDeadImpl(__ctx) {
  const { clone, readAllRuns } = __ctx;

    return (await readAllRuns()).filter((r) => r.status === 'dead').map(clone);

}

async function getRunImpl(__ctx, id) {
  const { clone, source } = __ctx;

    const run = await source.get(id);
    return run ? clone(run) : null;

}

async function replayDeadImpl(__ctx, id, { now, actor } = {}) {
  const { nowMs, clone, source, recordAudit, saveRun } = __ctx;

    const at = now ?? nowMs();
    const run = await source.get(id);
    if (!run) throw Object.assign(new Error(`自动化运行不存在：${id}`), { status: 404, code: 'AUTOMATION_RUN_NOT_FOUND' });
    if (run.status !== 'dead') throw Object.assign(new Error('只允许重放死信运行'), { status: 409, code: 'AUTOMATION_NOT_DEAD' });
    run.status = 'pending';
    run.attempts = 0;
    run.error = null;
    run.deadAt = null;
    run.nextRunAt = at;
    run.updatedAt = at;
    if (actor) run.replayedBy = actor.id ?? String(actor);
    const saved = await saveRun(run);
    await recordAudit({ resource: 'automations', action: 'replay', id: run.id, user: actor?.id ?? actor ?? 'system', tenant: run.tenant, at, before: null, after: clone(saved) });
    return clone(saved);

}

async function listRunsImpl(__ctx) {
  const { clone, readAllRuns } = __ctx;
 return (await readAllRuns()).map(clone);
}

export function createAutomationEngine(options = {}) {
  const __ctx = {};
  const {
    contracts = [], source, ids, clock = { now: Date.now },
    connectors = createConnectorRegistry(), notificationService, inboxSource, useCaseRuntime,
    allowedUseCases, useCaseActor = { id: 'system:automation', perms: ['*'], allScope: true },
    audit,
  } = options;
  if (!source || typeof source.get !== 'function' || typeof source.list !== 'function' || typeof source.save !== 'function') {
    throw new TypeError('createAutomationEngine 需要 DataSource');
  }
  if (!ids || typeof ids.newId !== 'function') throw new TypeError('需要 ids.newId');
  if (!clock || typeof clock.now !== 'function') throw new TypeError('需要 clock.now');
  if (!connectors || typeof connectors.invoke !== 'function') throw new TypeError('需要 connectors 注册表');
  const defs = automationDefinitionsOf(contracts);
  const allowed = new Set(allowedUseCases ?? (typeof useCaseRuntime?.listDeclarations === 'function'
    ? useCaseRuntime.listDeclarations().map((d) => d.name) : []));
  // 自动化的 useCase 动作必须指向已声明且在白名单内的用例；未提供白名单时按运行时声明校验。
  for (const { auto, key } of defs.values()) {
    for (const action of auto.actions) {
      if (action.type === 'useCase' && !allowed.has(action.useCase)) {
        throw new TypeError(`自动化 ${key} 引用了未在白名单的用例：${action.useCase}`);
      }
    }
  }
  const running = new Set();
  const nowMs = () => clock.now();
  const clone = (v) => (v === undefined ? undefined : structuredClone(v));

  const recordAudit = (...args) => recordAuditImpl(__ctx, ...args);
  const readAllRuns = (...args) => readAllRunsImpl(__ctx, ...args);
  const saveRun = (...args) => saveRunImpl(__ctx, ...args);

  /** 接收一个业务事件（CloudEvents）：按资源+事件+条件订阅并创建自动化运行记录（同一事件幂等）。 */
  const handleEvent = (...args) => handleEventImpl(__ctx, ...args);

  const executeAction = (...args) => executeActionImpl(__ctx, ...args);

  const processRun = (...args) => processRunImpl(__ctx, ...args);

  /** 处理到期的 pending 运行（含到期重试）。 */
  const runOnce = (...args) => runOnceImpl(__ctx, ...args);

  const listDead = (...args) => listDeadImpl(__ctx, ...args);
  const getRun = (...args) => getRunImpl(__ctx, ...args);
  /** 手动重放死信：保留已完成步骤位点与外部幂等键，从失败步骤继续，不从头重放。 */
  const replayDead = (...args) => replayDeadImpl(__ctx, ...args);
  const listRuns = (...args) => listRunsImpl(__ctx, ...args);

  Object.assign(__ctx, { options, defs, allowed, running, nowMs, clone, contracts, source, ids, clock, connectors, notificationService, inboxSource, useCaseRuntime, allowedUseCases, useCaseActor, audit, recordAudit, readAllRuns, saveRun, handleEvent, executeAction, processRun, runOnce, listDead, getRun, replayDead, listRuns });
  return Object.freeze({
    handleEvent, runOnce, processRun, listDead, replayDead, getRun, listRuns,
    definitions: () => [...defs.values()].map(({ key, auto }) => ({ key, event: auto.event, actions: auto.actions.length, maxAttempts: auto.maxAttempts })),
  });
}

/**
 * Outbox Worker：F01 relay 把 outbox 投到 bus；消费组逐条幂等处理（按 source+id 去重），
 * 消费失败不提交位点，下次继续重投；游标存储可替换以模拟崩溃重启。
 */
export function createOutboxWorker({
  outbox, bus, topic = 'domain-events', relayName = topic, cursorStore = createMemoryCursorStore(),
  group = 'crud-consumers', seenStore, handler, batchSize = 100, maxBatches = Infinity, relayMax = Infinity,
} = {}) {
  if (!outbox || typeof outbox.read !== 'function') throw new TypeError('createOutboxWorker 需要 outbox');
  if (!bus || typeof bus.publish !== 'function' || typeof bus.subscribe !== 'function') throw new TypeError('createOutboxWorker 需要 bus');
  if (typeof handler !== 'function') throw new TypeError('createOutboxWorker 需要 handler(event, message)');
  const idempotent = createIdempotentConsumer({ store: seenStore });
  let relay = null;
  function relayOf() {
    if (!relay) relay = createOutboxRelay({ outbox, bus, topic, name: relayName, cursorStore, batchSize });
    return relay;
  }
  async function pump({ consumeMax = 100, consumeBatches = Infinity } = {}) {
    const relayed = await relayOf().run({ max: relayMax });
    const subscription = bus.subscribe(topic, { group, from: 'earliest' });
    let processed = 0;
    let duplicates = 0;
    const consumed = await subscription.consume({
      max: consumeMax, maxBatches: consumeBatches,
      handler: async (message) => {
        const outcome = await idempotent(message.event, (event) => handler(event, message));
        if (outcome.status === 'duplicate') duplicates += 1;
        else processed += 1;
      },
    });
    return { relayed, processed, duplicates, cursor: relayOf().cursor, committedOffset: consumed.committedOffset };
  }
  return Object.freeze({ pump, relay: () => relayOf(), cursor: () => relayOf().cursor });
}
