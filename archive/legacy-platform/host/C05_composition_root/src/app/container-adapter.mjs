// C05 容器适配器桥接端口（Host Bridge）：Web Component / iframe 等容器壳与宿主之间的生命周期、协议校验、错误隔离。
// 契约唯一源：A10 shells/contract/container-adapter.contract.json；纯协议编解码在 A01 container-adapter.mjs。
// 本文件只提供宿主侧桥接端口，不注册任何生产壳适配器；生产启用必须走《壳接入规程》并过同一套契约测试。
import { CONTAINER_ADAPTER_CONTRACT } from '#a10';
import {
  createContainerEnvelope,
  validateContainerEnvelope,
  validateThemeTokens,
  validateOverlayList,
  orderOverlays,
} from '#a01';

const isPlainObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

export class ContainerAdapterError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ContainerAdapterError';
  }
}

function assertRoute(route, label = 'route') {
  if (!isPlainObject(route)) throw new ContainerAdapterError(`${label} 必须是对象`);
  if (typeof route.href !== 'string' || !route.href) throw new ContainerAdapterError(`${label}.href 须为非空字符串`);
  if (route.title !== undefined && typeof route.title !== 'string') throw new ContainerAdapterError(`${label}.title 须为字符串`);
  if (route.breadcrumb !== undefined && !Array.isArray(route.breadcrumb)) throw new ContainerAdapterError(`${label}.breadcrumb 须为数组`);
}

function assertTheme(theme) {
  if (!isPlainObject(theme)) throw new ContainerAdapterError('theme 必须是对象');
  if (theme.appearance !== undefined && (typeof theme.appearance !== 'string' || !theme.appearance)) {
    throw new ContainerAdapterError('theme.appearance 须为非空字符串');
  }
  const errs = validateThemeTokens(theme.tokens ?? {});
  if (errs.length) throw new ContainerAdapterError(`主题令牌不合法：${errs.join('；')}`);
}

function assertA11y(a11y) {
  if (!isPlainObject(a11y)) throw new ContainerAdapterError('a11y 必须是对象');
  if (typeof a11y.lang !== 'string' || !a11y.lang) throw new ContainerAdapterError('a11y.lang 须为非空字符串');
  if (a11y.dir !== undefined && !['ltr', 'rtl'].includes(a11y.dir)) throw new ContainerAdapterError('a11y.dir 须为 ltr 或 rtl');
  if (a11y.reduceMotion !== undefined && typeof a11y.reduceMotion !== 'boolean') throw new ContainerAdapterError('a11y.reduceMotion 须为布尔值');
  if (a11y.contrast !== undefined && typeof a11y.contrast !== 'string') throw new ContainerAdapterError('a11y.contrast 须为字符串');
  if (a11y.labels !== undefined) {
    if (!isPlainObject(a11y.labels)) throw new ContainerAdapterError('a11y.labels 须为对象');
    for (const [k, v] of Object.entries(a11y.labels)) {
      if (typeof v !== 'string' || !v) throw new ContainerAdapterError(`a11y.labels.${k} 须为非空字符串`);
    }
  }
}

function assertFocusRequest(req, capabilities) {
  if (!isPlainObject(req)) throw new ContainerAdapterError('焦点请求必须是对象');
  if (typeof req.slot !== 'string' || !req.slot) throw new ContainerAdapterError('焦点请求 slot 须为非空字符串');
  if (req.reason !== undefined && typeof req.reason !== 'string') throw new ContainerAdapterError('焦点请求 reason 须为字符串');
  const cap = capabilities?.slots?.[req.slot];
  if (cap && cap.state === 'unsupported') throw new ContainerAdapterError(`容器适配器不支持焦点目标槽位 ${req.slot}`);
}

function createContext({ origin, onError, onEvent, onNavigate, onOverlayRequest }) {
  const ctx = {
    origin, destroyed: false, ready: false, seq: 0, readyTimer: null,
    state: { route: null, theme: null, a11y: null, overlays: [] },
    reportError: null, emit: null,
  };
  ctx.reportError = (err) => {
    const error = err instanceof Error ? err : new Error(String(err));
    if (typeof onError !== 'function') return error;
    try { onError(error); } catch (reportingFailure) { return reportingFailure; }
    return error;
  };
  ctx.emit = (event, payload) => {
    try {
      if (typeof onEvent === 'function') onEvent(event, payload);
      if (event === 'route.change' && typeof onNavigate === 'function') onNavigate(payload.href, payload);
      if (event === 'overlay.request' && typeof onOverlayRequest === 'function') onOverlayRequest(payload);
    } catch (err) { ctx.reportError(err); }
  };
  return ctx;
}

function createPoster(ctx, transport, targetOrigin) {
  return (type, payload) => {
    if (ctx.destroyed) throw new ContainerAdapterError('容器适配器已销毁，禁止继续发送消息');
    const message = createContainerEnvelope({ id: `m${++ctx.seq}`, direction: 'host->container', type, payload });
    try {
      transport.post(message, targetOrigin);
    } catch (err) {
      ctx.reportError(err);
      throw new ContainerAdapterError(`发送容器消息 ${type} 失败：${err.message}`);
    }
    return message;
  };
}

function applyContainerEvent(ctx, data) {
  if (data.type === 'ready') {
    ctx.ready = true;
    if (ctx.readyTimer) clearTimeout(ctx.readyTimer);
    ctx.readyTimer = null;
    ctx.emit('ready', data.payload);
  } else if (data.type === 'error') {
    ctx.reportError(new ContainerAdapterError(`容器报错：${data.payload.message || '未知错误'}`));
  } else if (data.type === 'route.change') {
    if (typeof data.payload.href !== 'string' || !data.payload.href) throw new ContainerAdapterError('route.change 缺 href');
    ctx.emit('route.change', data.payload);
  } else if (data.type === 'overlay.request') {
    ctx.emit('overlay.request', data.payload);
  } else {
    ctx.emit(data.type, data.payload);
  }
}

function createMessageHandler(ctx) {
  return (event) => {
    if (ctx.destroyed) return;
    if (ctx.origin && event?.origin !== undefined && event.origin !== ctx.origin) {
      ctx.reportError(new ContainerAdapterError(`拒绝来源 ${event.origin} 的容器消息（期望 ${ctx.origin}）`));
      return;
    }
    const data = event?.data !== undefined ? event.data : event;
    const errs = validateContainerEnvelope(data, { direction: 'container->host' });
    if (errs.length) {
      ctx.reportError(new ContainerAdapterError(`非法容器消息：${errs.join('；')}`));
      return;
    }
    try { applyContainerEvent(ctx, data); } catch (err) { ctx.reportError(err); }
  };
}

function createBridgeActions(ctx, post, unsubscribe, capabilities) {
  const ensureAlive = () => {
    if (ctx.destroyed) throw new ContainerAdapterError('容器适配器已销毁');
  };
  return {
    syncRoute(route) {
      ensureAlive();
      assertRoute(route);
      ctx.state.route = { ...route };
      return post('route.sync', { route: ctx.state.route });
    },
    syncTheme(theme) {
      ensureAlive();
      assertTheme(theme);
      ctx.state.theme = { ...theme, tokens: { ...(theme.tokens ?? {}) } };
      return post('theme.sync', { theme: ctx.state.theme });
    },
    syncA11y(a11y) {
      ensureAlive();
      assertA11y(a11y);
      ctx.state.a11y = { ...a11y, ...(a11y.labels ? { labels: { ...a11y.labels } } : {}) };
      return post('a11y.sync', { a11y: ctx.state.a11y });
    },
    requestFocus(req) {
      ensureAlive();
      assertFocusRequest(req, capabilities);
      return post('focus.request', { ...req });
    },
    syncOverlays(overlays) {
      ensureAlive();
      const errs = validateOverlayList(overlays);
      if (errs.length) throw new ContainerAdapterError(`浮层声明不合法：${errs.join('；')}`);
      ctx.state.overlays = orderOverlays(overlays);
      return { overlays: ctx.state.overlays, message: post('overlay.sync', { overlays: ctx.state.overlays }) };
    },
    destroy() {
      if (ctx.destroyed) return;
      try { post('destroy', { reason: 'host-unmount' }); } catch (err) { ctx.reportError(err); }
      try { if (typeof unsubscribe === 'function') unsubscribe(); } catch (err) { ctx.reportError(err); }
      if (ctx.readyTimer) clearTimeout(ctx.readyTimer);
      ctx.readyTimer = null;
      ctx.destroyed = true;
      ctx.ready = false;
    },
  };
}

export function createContainerBridge({
  kind,
  transport,
  origin,
  targetOrigin = '*',
  capabilities = null,
  timeoutMs = 1000,
  onEvent,
  onNavigate,
  onOverlayRequest,
  onError,
} = {}) {
  if (!CONTAINER_ADAPTER_CONTRACT.adapterKinds.includes(kind)) throw new ContainerAdapterError(`容器适配器类型非法：${String(kind)}`);
  if (!transport || typeof transport.post !== 'function' || typeof transport.subscribe !== 'function') {
    throw new ContainerAdapterError('容器桥接需要 transport.post 与 transport.subscribe');
  }
  const ctx = createContext({ origin, onError, onEvent, onNavigate, onOverlayRequest });
  const post = createPoster(ctx, transport, targetOrigin);
  const unsubscribe = transport.subscribe(createMessageHandler(ctx));
  if (timeoutMs > 0) {
    ctx.readyTimer = setTimeout(() => {
      ctx.readyTimer = null;
      if (!ctx.ready && !ctx.destroyed) ctx.reportError(new ContainerAdapterError('等待容器 ready 超时'));
    }, timeoutMs);
    ctx.readyTimer.unref?.();
  }
  const actions = createBridgeActions(ctx, post, unsubscribe, capabilities);
  const api = {
    kind,
    getState: () => ({
      kind, ready: ctx.ready, destroyed: ctx.destroyed,
      route: ctx.state.route, theme: ctx.state.theme, a11y: ctx.state.a11y, overlays: ctx.state.overlays.slice(),
    }),
    ...actions,
  };
  try {
    post('init', {
      shellKind: kind,
      contractVersion: CONTAINER_ADAPTER_CONTRACT.version,
      capabilities,
      route: null,
      theme: null,
      a11y: null,
      overlays: [],
    });
  } catch (err) {
    try { if (typeof unsubscribe === 'function') unsubscribe(); } catch (cleanupErr) { ctx.reportError(cleanupErr); }
    if (ctx.readyTimer) clearTimeout(ctx.readyTimer);
    ctx.destroyed = true;
    throw err;
  }
  return api;
}
