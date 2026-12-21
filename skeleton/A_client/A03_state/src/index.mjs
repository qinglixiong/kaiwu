// A03 状态层 · 统一出口
import { combineReducers, createStore } from './store.mjs';
import { formReducer, resourcesReducer, selectionReducer, sessionReducer } from './slices.mjs';

export { createStore, combineReducers, createSelector } from './store.mjs';
export { selectionActions, formActions, sessionActions, resourceActions } from './actions.mjs';
export {
  selectionReducer,
  formReducer,
  sessionReducer,
  resourcesReducer,
  initialSelection,
  initialForm,
  initialSession,
  resourceEntry,
} from './slices.mjs';
export * from './selectors.mjs';
export { intentToActions, connectIntents, STATE_INTENT_IDS } from './intents.mjs';
export { loadResource, saveEntity, removeEntity, submitForm } from './resources.mjs';
export {
  loadCrudPage, createCrudRecord, updateCrudRecord, deleteCrudRecord,
  restoreCrudRecord, purgeCrudRecord, batchUpdateCrudRecords, batchRemoveCrudRecords,
  importCrudRecords, exportCrudRecords, runCrudAction,
} from './crud.mjs';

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
}export { createImportWizardState, reduceImportWizard, createReportFilterState } from './data-ops-state.mjs';
export { createOfflineState, reduceOffline, pendingCountOf, openConflictCountOf } from './offline-state.mjs';
// S41 Button 标准组件内部状态模型（声明式 API 的状态层实现）
export { initialButtonState, buttonReducer, buttonActions, selectButtonBusy } from './button-state.mjs';
// S42 Table 标准组件状态模型（受控/非受控切片 + 纯 reducer）
export {
  initialTableState,
  createTableStateFromProps,
  tableReducer,
  tableActions,
  syncTableStateWithProps,
} from './table-state.mjs';

// 标准组件基础补齐 · 内部状态模型（Select/Dialog/Tabs/Tooltip/Toast）
export { initialSelectState, selectReducer, selectActions, moveSelectActive } from './select-state.mjs';
export { initialDialogState, dialogReducer, dialogActions } from './dialog-state.mjs';
export { initialTabsState, tabsReducer, tabsActions, resolveTabsTarget } from './tabs-state.mjs';
export { initialTooltipState, tooltipReducer, tooltipActions } from './tooltip-state.mjs';
export { initialToastState, toastReducer, toastActions } from './toast-state.mjs';
