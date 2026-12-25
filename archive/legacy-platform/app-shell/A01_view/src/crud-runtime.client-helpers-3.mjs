// 由 crud-runtime.client.mjs 拆分出的挂载期装配 helper：
// 1) bindCrudRuntimeWrappers：把 helpers-1/2 的 *Impl 经 __ctx 绑定为运行时短名包装；
// 2) mountCrudRuntimeShell：注入主区 DOM 外壳并取回元素引用；
// 3) createCrudRuntimeA02：A02 行为接线（意图校验 / 焦点策略 / 键盘路由 / 对话框状态机）。
import {
  liveImpl, topDialogImpl, pushDialogImpl, popDialogImpl, renderTableImpl, syncTableOnlySelectionImpl,
  loadPageImpl, showFormErrorsImpl, renderFormDialogImpl, hydrateReferenceSelectsImpl, loadRelatedSectionsImpl,
  openFormImpl, closeFormDialogImpl, askConfirmImpl, openSimpleDialogImpl, rowByIdImpl, selectedIdsImpl,
  runActionImpl, refreshAfterWriteImpl, openBatchDialogImpl, openImportDialogImpl, exportCsvImpl,
  replaceDialogWithMessageImpl, openEditDialogImpl,
} from './crud-runtime.client-helpers-1.mjs';
import { submitMainFormImpl, uploadFileImpl, submitSubFormImpl, handleSubEditImpl } from './crud-runtime.client-helpers-2.mjs';
import {
  createDispatcher, createKeyboardRouter, createFocusPolicy, createDialog,
} from '../../../design-system/A02_interaction/behaviors/index.mjs';

/** 把单个 *Impl 绑定为闭包持有 __ctx 的包装函数（与原 mount 内联箭头语义一致）。 */
function wrapImpl(__ctx, impl) {
  return (...args) => impl(__ctx, ...args);
}

/** 生成 mountCrudRuntime 内使用的全部短名包装；返回映射供主函数解构与 Object.assign。 */
export function bindCrudRuntimeWrappers(__ctx) {
  return {
    live: wrapImpl(__ctx, liveImpl),
    topDialog: wrapImpl(__ctx, topDialogImpl),
    pushDialog: wrapImpl(__ctx, pushDialogImpl),
    popDialog: wrapImpl(__ctx, popDialogImpl),
    renderTable: wrapImpl(__ctx, renderTableImpl),
    syncTableOnlySelection: wrapImpl(__ctx, syncTableOnlySelectionImpl),
    loadPage: wrapImpl(__ctx, loadPageImpl),
    showFormErrors: wrapImpl(__ctx, showFormErrorsImpl),
    renderFormDialog: wrapImpl(__ctx, renderFormDialogImpl),
    hydrateReferenceSelects: wrapImpl(__ctx, hydrateReferenceSelectsImpl),
    loadRelatedSections: wrapImpl(__ctx, loadRelatedSectionsImpl),
    openForm: wrapImpl(__ctx, openFormImpl),
    closeFormDialog: wrapImpl(__ctx, closeFormDialogImpl),
    askConfirm: wrapImpl(__ctx, askConfirmImpl),
    openSimpleDialog: wrapImpl(__ctx, openSimpleDialogImpl),
    rowById: wrapImpl(__ctx, rowByIdImpl),
    selectedIds: wrapImpl(__ctx, selectedIdsImpl),
    runAction: wrapImpl(__ctx, runActionImpl),
    refreshAfterWrite: wrapImpl(__ctx, refreshAfterWriteImpl),
    openBatchDialog: wrapImpl(__ctx, openBatchDialogImpl),
    openImportDialog: wrapImpl(__ctx, openImportDialogImpl),
    exportCsv: wrapImpl(__ctx, exportCsvImpl),
    replaceDialogWithMessage: wrapImpl(__ctx, replaceDialogWithMessageImpl),
    openEditDialog: wrapImpl(__ctx, openEditDialogImpl),
    submitMainForm: wrapImpl(__ctx, submitMainFormImpl),
    uploadFile: wrapImpl(__ctx, uploadFileImpl),
    submitSubForm: wrapImpl(__ctx, submitSubFormImpl),
    handleSubEdit: wrapImpl(__ctx, handleSubEditImpl),
  };
}

/** 注入主区静态外壳（表格/关联区/三个 dialog/实时播报），返回元素引用；无 #main 时返回 null。 */
export function mountCrudRuntimeShell(doc) {
  const main = doc.getElementById('main');
  if (!main) return null;
  main.innerHTML = [
    '<div data-role="table-host"></div>',
    '<div data-role="related-host"></div>',
    '<dialog class="crud-dialog" data-role="crud-dialog" aria-labelledby="crud-dialog-title"></dialog>',
    '<dialog class="crud-dialog crud-dialog--sub" data-role="sub-dialog" aria-labelledby="sub-dialog-title"></dialog>',
    '<dialog class="crud-dialog crud-dialog--confirm" data-role="confirm-dialog" aria-labelledby="confirm-dialog-title"></dialog>',
    '<div class="crud-live" data-role="live" role="status" aria-live="polite"></div>',
  ].join('');
  return {
    main,
    tableHost: main.querySelector('[data-role="table-host"]'),
    relatedHost: main.querySelector('[data-role="related-host"]'),
    dialogEl: main.querySelector('[data-role="crud-dialog"]'),
    subDialogEl: main.querySelector('[data-role="sub-dialog"]'),
    confirmEl: main.querySelector('[data-role="confirm-dialog"]'),
    liveEl: main.querySelector('[data-role="live"]'),
  };
}

/** A02 行为接线：意图校验 + 焦点策略 + 键盘路由（Esc 关最上层对话框）+ 对话框状态机。 */
export function createCrudRuntimeA02(boot, doc, dialogStack) {
  const a02 = boot.a02 ?? {};
  const focusDoc = a02.focus ?? { surfaces: [{ id: 'dialog', order: 'managed', initial: 'first-focusable-unless-destructive', trap: 'cycle', restore: 'trigger', visible: 'always', inertBackground: true, closeKeys: ['escape'] }] };
  const focusPolicy = createFocusPolicy(focusDoc);
  const dispatcher = createDispatcher(a02.intents ?? { intents: [] }, null);
  const keyboardRouter = createKeyboardRouter({
    keys: a02.keys ?? { scopes: [] },
    conditions: {
      dialogOpen: () => dialogStack.length > 0,
      focusPrimary: () => Boolean(doc.activeElement && doc.activeElement.matches && doc.activeElement.matches('form .crud-form__actions button[type="submit"]')),
      focusNotInInput: () => !(doc.activeElement && doc.activeElement.matches && doc.activeElement.matches('input,textarea,select')),
    },
  });
  const dialogA02 = createDialog({ id: 'crud-dialog', dispatcher, focusPolicy, dismissible: true });
  return { a02, focusDoc, focusPolicy, dispatcher, keyboardRouter, dialogA02 };
}
