/**
 * C05 装配根 · 生命周期（初始化 → 就绪 → 优雅退出；只编排钩子，不做业务）
 *
 * 迁移源/行业口径：Composition Root + Graceful Shutdown——按依赖顺序 init 与 start，
 * 反序 stop 再 dispose，尽力清完所有组件（单个钩子失败不阻断其余清理），失败启动要回滚已启动组件。
 * 状态迁移复用 D06 状态机守卫：created → starting → running → stopping → stopped，异常进 failed。
 */
import { createStateMachine } from '#d06';
import { CompositionError } from './errors.mjs';

export const LIFECYCLE_TRANSITIONS = Object.freeze({
  created: ['starting', 'stopping'],
  starting: ['running', 'failed'],
  running: ['stopping'],
  stopping: ['stopped', 'failed'],
  failed: ['stopping', 'stopped'],
  stopped: [],
});

const HOOKS = ['init', 'start', 'stop', 'dispose'];

function normalizeLifecycleComponents(components) {
  if (!Array.isArray(components)) throw new TypeError('Lifecycle components 必须是数组');
  return components.map((raw, i) => {
    if (!raw || typeof raw !== 'object') throw new TypeError(`第 ${i + 1} 个生命周期组件必须是对象`);
    const component = { name: raw.name ?? `component-${i + 1}` };
    for (const hook of HOOKS) {
      if (raw[hook] !== undefined && typeof raw[hook] !== 'function') {
        throw new TypeError(`组件 ${component.name} 的 ${hook} 钩子必须是函数`);
      }
      if (typeof raw[hook] === 'function') component[hook] = raw[hook].bind(raw);
    }
    return Object.freeze(component);
  });
}

async function safeLifecycleHook(component, hook, errors) {
  if (typeof component[hook] !== 'function') return;
  try {
    await component[hook]();
  } catch (error) {
    errors.push({ component: component.name, hook, message: error instanceof Error ? error.message : String(error) });
  }
}

async function rollbackLifecycle({ initialized, started, disposed }, errors) {
  for (const component of [...started].reverse()) {
    if (!disposed.has(component)) await safeLifecycleHook(component, 'stop', errors);
  }
  for (const component of [...started].reverse()) {
    if (!disposed.has(component)) { await safeLifecycleHook(component, 'dispose', errors); disposed.add(component); }
  }
  for (const component of [...initialized].reverse()) {
    if (!disposed.has(component)) { await safeLifecycleHook(component, 'dispose', errors); disposed.add(component); }
  }
  initialized.length = 0;
  started.length = 0;
}

export function createLifecycle({ name = 'app', components = [] } = {}) {
  const list = normalizeLifecycleComponents(components);
  const machine = createStateMachine({ transitions: LIFECYCLE_TRANSITIONS, initial: 'created', label: `生命周期(${name})` });
  const runtime = { initialized: [], started: [], disposed: new Set() };
  const rollback = (errors) => rollbackLifecycle(runtime, errors);

  const api = {
    get state() { return machine.state; },
    isReady() { return machine.state === 'running'; },
    status() {
      return {
        name,
        state: machine.state,
        ready: machine.state === 'running',
        components: list.map((c) => c.name),
      };
    },
    /** 启动：init 全部 → start 全部 → running；任一步失败则回滚已启动/已初始化组件并进 failed。 */
    async start() {
      if (machine.state === 'running') return api;
      machine.transition('starting');
      const cleanupErrors = [];
      try {
        for (const component of list) {
          runtime.initialized.push(component);
          if (typeof component.init === 'function') await component.init();
        }
        for (const component of list) {
          runtime.started.push(component);
          if (typeof component.start === 'function') await component.start();
        }
        machine.transition('running');
      } catch (error) {
        await rollback(cleanupErrors);
        machine.transition('failed');
        if (error && typeof error === 'object' && cleanupErrors.length) {
          try { error.cleanupErrors = cleanupErrors; } catch { /* 冻结错误对象时忽略附加信息 */ }
        }
        throw error;
      }
      return api;
    },
    /** 优雅退出：反序 stop → 反序 dispose；全部尝试后才报错，状态始终收敛到 stopped。 */
    async stop() {
      if (machine.state === 'stopped') return api;
      if (machine.state === 'failed') {
        machine.transition('stopped');
        return api;
      }
      machine.transition('stopping');
      const errors = [];
      await rollback(errors);
      machine.transition('stopped');
      if (errors.length) {
        throw new CompositionError('SHUTDOWN_FAILED', `优雅退出有 ${errors.length} 个钩子失败`, { errors });
      }
      return api;
    },
  };
  return Object.freeze(api);
}
