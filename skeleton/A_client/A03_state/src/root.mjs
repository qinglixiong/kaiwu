// A03 状态层根 reducer 与端侧 store 工厂（由 index.mjs 纯桶重导出）。
import { combineReducers, createStore } from './store.mjs';
import { formReducer, resourcesReducer, selectionReducer, sessionReducer } from './slices.mjs';

/** 根 reducer：四个切片合并，单 store 单一状态树 */
export const rootReducer = combineReducers({
  selection: selectionReducer,
  form: formReducer,
  session: sessionReducer,
  resources: resourcesReducer,
});

/** 创建带四个切片的端侧 store */
export function createAppStore(preloadedState) {
  return createStore(rootReducer, preloadedState);
}
