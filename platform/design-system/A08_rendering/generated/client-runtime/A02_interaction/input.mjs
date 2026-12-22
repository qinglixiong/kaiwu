// A02 交互层 · Input 标准声明式组件的无头交互控制器（受控/非受控 value + commit/clear）
// 行为只依赖 props 与 A03 契约，不碰 DOM / 框架：
//   - props.value 给出即受控（只回调不自行改源）；未给出由控制器持有内部值；
//   - Enter / blur 触发 onCommit；clear 触发 onClear 并清空值。
import { defineController } from './headless/core.mjs';

export function createInputController(props = {}) {
  const initial = (p) => ({ value: String(p.value ?? '') });
  return defineController(
    'input',
    props,
    initial,
    (state, ev, p) => {
      const emit = (name, ...args) => { if (typeof p[name] === 'function') p[name](...args); };
      const controlled = p.value !== undefined;
      switch (ev.type) {
        case 'input':
        case 'input.change': {
          const value = String(ev.value ?? '');
          emit('onChange', { value, source: ev.source ?? 'input' });
          if (controlled || value === state.value) return { handled: true };
          return { state: { value }, handled: true };
        }
        case 'input.clear': {
          emit('onClear');
          emit('onChange', { value: '', source: 'clear' });
          if (controlled || state.value === '') return { handled: true };
          return { state: { value: '' }, handled: true };
        }
        case 'input.commit': {
          emit('onCommit', { value: controlled ? String(p.value ?? '') : state.value, source: ev.source ?? 'enter' });
          return { handled: true };
        }
        case 'keydown': {
          if (String(ev.key ?? '') === 'Enter') {
            emit('onCommit', { value: controlled ? String(p.value ?? '') : state.value, source: 'keyboard' });
            return { handled: true };
          }
          return null;
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        if (p.value === undefined) return null;
        const value = String(p.value ?? '');
        return state.value === value ? null : { value };
      },
    },
  );
}
