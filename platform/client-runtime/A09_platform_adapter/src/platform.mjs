// A09 平台适配层 · 运行环境识别端口
// 能力检测（feature detection），不做 UA 嗅探：按全局对象上的能力判定 browser / node / edge / unknown；
// globals 可注入，测试与多端适配不依赖真实运行时。本层只识别与暴露能力，不藏业务规则。

function detectTouch(g) {
  const nav = g.navigator;
  const maxTouch = Number(nav?.maxTouchPoints) ?? 0;
  const coarsePointer = typeof g.matchMedia === 'function'
    ? g.matchMedia('(pointer: coarse)').matches
    : false;
  return maxTouch > 0 || coarsePointer;
}

/**
 * @param {object} [globals] 形如 globalThis 的全局对象；缺省取运行时 globalThis
 * @returns {{ kind: 'browser'|'node'|'edge'|'unknown', features: { dom:boolean, fetch:boolean, storage:boolean, indexedDB:boolean, node:boolean, online:boolean|null, touch:boolean }, source: string }}
 */
export function detectPlatform(globals = globalThis) {
  const g = globals ?? globalThis;
  const nav = g.navigator;

  const features = {
    dom: typeof g.document !== 'undefined' && typeof g.document.createElement === 'function',
    fetch: typeof g.fetch === 'function',
    storage: typeof g.localStorage !== 'undefined',
    indexedDB: typeof g.indexedDB !== 'undefined',
    node: typeof g.process !== 'undefined' && !!g.process.versions && !!g.process.versions.node,
    online: nav && typeof nav.onLine === 'boolean' ? nav.onLine : null,
    touch: detectTouch(g),
  };

  let kind;
  if (features.node) {
    kind = 'node';
  } else if (features.dom) {
    kind = 'browser';
  } else if (
    typeof g.EdgeRuntime !== 'undefined' ||
    (typeof g.Request === 'function' && typeof g.Response === 'function')
  ) {
    kind = 'edge';
  } else {
    kind = 'unknown';
  }

  return { kind, features, source: 'feature-detection' };
}

/** 平台适配端口：识别当前运行环境并暴露能力清单。 */
export class PlatformAdapter {
  /** @param {object} [globals] 可注入全局对象（测试替身/多端适配） */
  constructor(globals = globalThis) {
    this.globals = globals;
  }

  detect() {
    return detectPlatform(this.globals);
  }

  isBrowser() {
    return this.detect().kind === 'browser';
  }

  isNode() {
    return this.detect().kind === 'node';
  }

  isEdge() {
    return this.detect().kind === 'edge';
  }

  /** 在线状态；无法判定的环境返回 false（online=null 视为不在线）。 */
  isOnline() {
    return this.detect().features.online === true;
  }

  /** 触屏/粗指针设备（手机/平板/触屏本）。 */
  isTouch() {
    return this.detect().features.touch === true;
  }
}
