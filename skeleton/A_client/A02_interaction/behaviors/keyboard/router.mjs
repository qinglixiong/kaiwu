// 键盘路由：把一次按键翻译成契约里的意图。
// 裁决顺序：作用域优先级高的先接；同作用域内按键位顺序；条件不满足则跳过。
// 本模块不读 DOM，事件对象由 A08/A09 适配成 {key, mod, alt, shift}。

const NAMED = new Set([
  'enter', 'escape', 'tab', 'space', 'backspace', 'delete',
  'arrowup', 'arrowdown', 'arrowleft', 'arrowright',
  'home', 'end', 'pageup', 'pagedown',
]);

const ALIAS = { ' ': 'space', esc: 'escape', del: 'delete', spacebar: 'space' };

export function normalizeEvent(event) {
  const raw = String(event.key ?? '');
  const lower = raw.toLowerCase();
  const base = ALIAS[lower] || lower;
  const isChar = base.length === 1;
  const parts = [];
  if (event.mod) parts.push('mod');
  if (event.alt) parts.push('alt');
  // 可打印字符已含 Shift 结果（如 ? 本身就是 Shift+/），不重复叠加
  if (event.shift && (!isChar || NAMED.has(base))) parts.push('shift');
  parts.push(base);
  return parts.join('+');
}

// 输入法判定：Safari 在 compositionend 后才派发 keydown，isComposing 已为 false，
// 但 keyCode 仍是 229；两个条件都要看（MDN keydown 文档）。
export function isImeKey(event) {
  return event?.isComposing === true || event?.keyCode === 229;
}

export function createKeyboardRouter({ keys, conditions = {}, scopes = keys.scopes, stack = null }) {
  const active = [...scopes].sort((a, b) => b.priority - a.priority);

  function conditionsMet(list = []) {
    return list.every((name) => {
      const probe = conditions[name];
      return typeof probe === 'function' ? probe() === true : probe === true;
    });
  }

  function handle(event) {
    if (isImeKey(event)) return null;
    // 有覆盖层打开时，只有最上层作用域能接键（模态语义）
    const topScope = stack ? stack.topScope() : null;
    if (topScope) {
      const scope = active.find((s) => s.id === topScope);
      if (!scope) return null;
      const hit = matchScope(scope, event);
      return hit;
    }
    const combo = normalizeEvent(event);
    for (const scope of active) {
      const hit = matchScope(scope, event, combo);
      if (hit) return hit;
    }
    return null;
  }

  function matchScope(scope, event, combo = normalizeEvent(event)) {
    for (const binding of scope.bindings) {
      if (binding.key !== combo) continue;
      if (!conditionsMet(binding.when)) continue;
      return {
        scope: scope.id,
        priority: scope.priority,
        key: combo,
        intent: binding.intent,
        payload: { ...(binding.payload || {}) },
        preventDefault: binding.preventDefault === true,
      };
    }
    return null;
  }

  return { handle, normalizeEvent };
}

export function createConditionSet(initial = {}) {
  const state = { ...initial };
  return {
    set(name, value) {
      state[name] = value;
    },
    snapshot() {
      return { ...state };
    },
    get(name) {
      return state[name] === true;
    },
  };
}
