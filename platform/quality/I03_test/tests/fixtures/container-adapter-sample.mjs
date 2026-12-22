// S46 容器适配器契约测试样例（仅测试用，不接生产页面）：
// 用内存 transport 模拟一个 iframe / Web Component 容器壳，响应宿主协议并维护焦点陷阱、主题、浮层与生命周期状态。
import { createContainerEnvelope, orderOverlays } from '#a01';

export function createSampleContainer({ kind = 'iframe', origin = 'https://legacy.example', autoReady = true } = {}) {
  const hostListeners = new Set();
  const inbox = [];
  const state = {
    mounted: false,
    ready: false,
    route: null,
    theme: null,
    a11y: null,
    overlays: [],
    focus: { slot: null, trapped: false, trapOrder: [] },
    destroyCount: 0,
  };

  const sendToHost = (type, payload) => {
    const message = createContainerEnvelope({ direction: 'container->host', type, payload });
    for (const listener of [...hostListeners]) listener({ origin, data: message });
  };

  const applyInit = (message) => {
    state.mounted = true;
    if (autoReady) queueMicrotask(() => { state.ready = true; sendToHost('ready', { kind, shellKind: message.payload.shellKind }); });
  };

  const handleFromHost = (message) => {
    switch (message.type) {
      case 'init': applyInit(message); break;
      case 'route.sync': state.route = message.payload.route; break;
      case 'theme.sync': state.theme = message.payload.theme; break;
      case 'a11y.sync': state.a11y = message.payload.a11y; break;
      case 'overlay.sync': state.overlays = orderOverlays(message.payload.overlays); break;
      case 'focus.request': {
        const modal = state.overlays.some((o) => o.modal === true);
        state.focus = { slot: message.payload.slot, trapped: modal, trapOrder: modal ? [`${message.payload.slot}:first`, `${message.payload.slot}:last`] : [] };
        break;
      }
      case 'destroy': state.mounted = false; state.destroyCount += 1; state.focus = { slot: null, trapped: false, trapOrder: [] }; break;
      default: break;
    }
  };

  const transport = {
    post(message, targetOrigin) {
      const copy = { message, targetOrigin };
      inbox.push(copy);
      handleFromHost(message);
    },
    subscribe(listener) {
      hostListeners.add(listener);
      return () => hostListeners.delete(listener);
    },
  };

  return {
    kind,
    origin,
    transport,
    state,
    inbox,
    listenerCount: () => hostListeners.size,
    touch() { state.touched = (state.touched ?? 0) + 1; },
    requestRoute(href) { sendToHost('route.change', { href }); },
    requestOverlayClose(id) { sendToHost('overlay.request', { action: 'close', id }); },
    emitError(message) { sendToHost('error', { message }); },
    emitRaw(data, eventOrigin = origin) { for (const listener of [...hostListeners]) listener({ origin: eventOrigin, data }); },
    pressTab() {
      if (!state.focus.trapped) return 'host';
      const order = state.focus.trapOrder;
      state.focus.trapIndex = typeof state.focus.trapIndex === 'number' ? (state.focus.trapIndex + 1) % order.length : 0;
      return order[state.focus.trapIndex];
    },
    pressEscape() {
      if (!state.focus.trapped) return 'host';
      const slot = state.focus.slot;
      state.focus = { slot: null, trapped: false, trapOrder: [] };
      sendToHost('focus.escape', { slot, reason: 'escape' });
      return 'host';
    },
  };
}
