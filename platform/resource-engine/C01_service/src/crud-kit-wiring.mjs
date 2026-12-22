/**
 * C01 通用资源用例 · 实例包装绑定（由 crud-kit.mjs 工厂调用）。
 * 把 helpers-1/2/3 中经 __ctx 注入依赖的 *Impl 纯函数，绑定为当前模块实例的方法；
 * 包装签名与原工厂内联 function 包装完全一致：(...args) => xxxImpl(__ctx, ...args)。
 */
import {
  stripVirtualImpl, assertWritableImpl, requireRelatedImpl, nowMsImpl, hasPermissionImpl,
  assertPermissionImpl, scopeOfImpl, rowInDataScopeImpl, scopeFilterBranchesImpl,
  deletedModeOfImpl, softDeleteFiltersImpl, filtersFromObjectImpl, matchFromKeywordImpl,
  sortOfImpl, parseIncludeImpl, projectRowImpl, assertFieldWritePermissionsImpl,
  assertFileReferencesImpl, assertRelationTargetsImpl, expandIncludesImpl, loadExistingImpl,
  assertUniqueImpl, runGuardsImpl, writeAuditImpl, emitEventImpl,
} from './crud-kit-helpers-1.mjs';
import {
  listImpl, pageImpl, addImpl, updateImpl, removeImpl, restoreImpl, purgeImpl,
  runWorkflowActionImpl, normalizeIdsImpl, batchUpdateImpl, batchRemoveImpl,
  importRowsImpl, exportRowsImpl, infoImpl,
} from './crud-kit-helpers-2.mjs';
import { dispatchImpl } from './crud-kit-helpers-3.mjs';

export function bindCrudWrappers(__ctx) {
  const wrap = (impl) => (...args) => impl(__ctx, ...args);
  return {
    stripVirtual: wrap(stripVirtualImpl),
    assertWritable: wrap(assertWritableImpl),
    requireRelated: wrap(requireRelatedImpl),
    nowMs: wrap(nowMsImpl),
    hasPermission: wrap(hasPermissionImpl),
    assertPermission: wrap(assertPermissionImpl),
    scopeOf: wrap(scopeOfImpl),
    rowInDataScope: wrap(rowInDataScopeImpl),
    scopeFilterBranches: wrap(scopeFilterBranchesImpl),
    deletedModeOf: wrap(deletedModeOfImpl),
    softDeleteFilters: wrap(softDeleteFiltersImpl),
    filtersFromObject: wrap(filtersFromObjectImpl),
    matchFromKeyword: wrap(matchFromKeywordImpl),
    sortOf: wrap(sortOfImpl),
    parseInclude: wrap(parseIncludeImpl),
    projectRow: wrap(projectRowImpl),
    assertFieldWritePermissions: wrap(assertFieldWritePermissionsImpl),
    assertFileReferences: wrap(assertFileReferencesImpl),
    assertRelationTargets: wrap(assertRelationTargetsImpl),
    expandIncludes: wrap(expandIncludesImpl),
    loadExisting: wrap(loadExistingImpl),
    assertUnique: wrap(assertUniqueImpl),
    runGuards: wrap(runGuardsImpl),
    writeAudit: wrap(writeAuditImpl),
    emitEvent: wrap(emitEventImpl),
    info: wrap(infoImpl),
    list: wrap(listImpl),
    page: wrap(pageImpl),
    add: wrap(addImpl),
    update: wrap(updateImpl),
    remove: wrap(removeImpl),
    restore: wrap(restoreImpl),
    purge: wrap(purgeImpl),
    runWorkflowAction: wrap(runWorkflowActionImpl),
    normalizeIds: wrap(normalizeIdsImpl),
    batchUpdate: wrap(batchUpdateImpl),
    batchRemove: wrap(batchRemoveImpl),
    importRows: wrap(importRowsImpl),
    exportRows: wrap(exportRowsImpl),
    dispatch: wrap(dispatchImpl),
  };
}
