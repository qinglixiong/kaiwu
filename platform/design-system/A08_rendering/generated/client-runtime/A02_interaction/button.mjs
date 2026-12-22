// A02 交互层 · Button 声明式组件的无头交互控制器（WAI-ARIA APG Button 模式）
// 行为只依赖 A03 状态模型与传入 props，不碰 DOM / 框架：
//   - 禁用或加载中阻止激活，但加载中不移除焦点；
//   - Enter 在 keydown 激活；Space 在 keydown 进入按压、keyup 激活（对齐 APG Button 键盘语义）；
//   - 受控 loading 变化经 setProps 同步，不复制状态源。
import { buttonActions, buttonReducer, initialButtonState, selectButtonBusy } from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';

export function createButtonController(props = {}) {
  const initial = () => buttonReducer(initialButtonState, buttonActions.loading(Boolean(props.loading)));
  return defineController(
    'button',
    props,
    initial,
    (state, ev, p) => {
      const fire = (source) => {
        p.onClick?.({ id: p.id, source });
        return { handled: true };
      };
      const blocked = () => selectButtonBusy(state, p);
      switch (ev.type) {
        case 'press': {
          if (blocked()) return { handled: true };
          const next = buttonReducer(state, buttonActions.press());
          return next === state ? { handled: true } : { state: next, handled: true };
        }
        case 'release': {
          const wasPressed = state.pressed;
          const nextState = buttonReducer(state, buttonActions.release());
          if (blocked() || !wasPressed) return nextState === state ? { handled: true } : { state: nextState, handled: true };
          p.onClick?.({ id: p.id, source: ev.source ?? 'pointer' });
          return nextState === state ? { handled: true } : { state: nextState, handled: true };
        }
        case 'button.activate':
        case 'activate': {
          if (blocked()) return { handled: true };
          return fire(ev.source ?? 'pointer');
        }
        case 'keydown': {
          const key = String(ev.key ?? '');
          if (key === 'Enter') return blocked() ? { handled: true } : fire('keyboard');
          if (key === ' ' || key === 'Spacebar') {
            if (blocked()) return { handled: true };
            const next = buttonReducer(state, buttonActions.press());
            return next === state ? { handled: true } : { state: next, handled: true };
          }
          return null;
        }
        case 'keyup': {
          const key = String(ev.key ?? '');
          if (key !== ' ' && key !== 'Spacebar') return null;
          const wasPressed = state.pressed;
          const nextState = buttonReducer(state, buttonActions.release());
          if (blocked() || !wasPressed) return nextState === state ? { handled: true } : { state: nextState, handled: true };
          p.onClick?.({ id: p.id, source: 'keyboard' });
          return nextState === state ? { handled: true } : { state: nextState, handled: true };
        }
        case 'blur': {
          const nextState = buttonReducer(state, buttonActions.release());
          return nextState === state ? null : { state: nextState };
        }
        default:
          return null;
      }
    },
    {
      sync: (state, p) => {
        const next = buttonReducer(state, buttonActions.loading(Boolean(p.loading)));
        return next === state ? null : next;
      },
    },
  );
}
