// A03 状态层 · 通用资源页 thunk（S26）：分页加载、新增、更新、删除。
// 数据访问对象（CrudClient 或同形状替身）从外部注入；不 import 具体适配器，不藏业务规则。
import { formActions, resourceActions } from './actions.mjs';

function keysOf(key, invalidates) {
  if (Array.isArray(invalidates)) return invalidates;
  return key ? [key] : [];
}

/** 加载分页资源：state 保留 total/page/pageSize/nextCursor/engine，供通用页翻页与总数展示 */
export function loadCrudPage({ key, client, query } = {}) {
  if (!client || typeof client.page !== 'function') throw new TypeError('loadCrudPage 需要 client.page()');
  return async (dispatch) => {
    dispatch(resourceActions.request(key));
    try {
      const page = await client.page(query ?? {});
      dispatch(resourceActions.success(key, page));
      return page;
    } catch (error) {
      dispatch(resourceActions.failure(key, error?.message ?? '加载失败'));
      throw error;
    }
  };
}

function submitCrud({ method, client, args, key, invalidates, onSuccess }) {
  return async (dispatch, getState) => {
    dispatch(formActions.submitStart());
    try {
      const result = await client[method](...args);
      dispatch(formActions.submitSuccess());
      const targets = keysOf(key, invalidates);
      if (targets.length) dispatch(resourceActions.invalidate(...targets));
      if (onSuccess) onSuccess(result, getState());
      return result;
    } catch (error) {
      if (error?.fields && typeof error.fields === 'object') dispatch(formActions.setErrors(error.fields));
      dispatch(formActions.submitFailure(error?.message ?? '提交失败'));
      throw error;
    }
  };
}

/** 新增资源：提交态 + 字段错误回填 + 成功后失效资源键 */
export function createCrudRecord({ client, values, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.add !== 'function') throw new TypeError('createCrudRecord 需要 client.add()');
  return submitCrud({ method: 'add', client, args: [values], key, invalidates, onSuccess });
}

/** 更新资源：values 为部分字段；version 可选（乐观锁） */
export function updateCrudRecord({ client, id, values, version, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.update !== 'function') throw new TypeError('updateCrudRecord 需要 client.update()');
  const options = version === undefined ? {} : { version };
  return submitCrud({ method: 'update', client, args: [id, values, options], key, invalidates, onSuccess });
}

/** 删除资源：成功后失效资源键，返回 { ok, id } */
export function deleteCrudRecord({ client, id, version, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.remove !== 'function') throw new TypeError('deleteCrudRecord 需要 client.remove()');
  return async (dispatch, getState) => {
    try {
      const options = version === undefined ? {} : { version };
      const result = await client.remove(id, options);
      const targets = keysOf(key, invalidates);
      if (targets.length) dispatch(resourceActions.invalidate(...targets));
      if (onSuccess) onSuccess(result, getState());
      return result;
    } catch (error) {
      if (error?.fields && typeof error.fields === 'object') dispatch(formActions.setErrors(error.fields));
      throw error;
    }
  };
}


function actionThunk({ method, client, args, key, invalidates, onSuccess }) {
  return async (dispatch, getState) => {
    dispatch(formActions.submitStart());
    try {
      const result = await client[method](...args);
      dispatch(formActions.submitSuccess());
      const targets = keysOf(key, invalidates);
      if (targets.length) dispatch(resourceActions.invalidate(...targets));
      if (onSuccess) onSuccess(result, getState());
      return result;
    } catch (error) {
      if (error?.fields && typeof error.fields === 'object') dispatch(formActions.setErrors(error.fields));
      dispatch(formActions.submitFailure(error?.message ?? '操作失败'));
      throw error;
    }
  };
}

/** 恢复软删除记录：成功后失效资源键 */
export function restoreCrudRecord({ client, id, version, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.restore !== 'function') throw new TypeError('restoreCrudRecord 需要 client.restore()');
  const options = version === undefined ? {} : { version };
  return actionThunk({ method: 'restore', client, args: [id, options], key, invalidates, onSuccess });
}

/** 彻底删除软删除记录 */
export function purgeCrudRecord({ client, id, version, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.purge !== 'function') throw new TypeError('purgeCrudRecord 需要 client.purge()');
  const options = version === undefined ? {} : { version };
  return actionThunk({ method: 'purge', client, args: [id, options], key, invalidates, onSuccess });
}

/** 批量更新：values 会应用到 ids 中每条记录 */
export function batchUpdateCrudRecords({ client, ids, values, versions, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.batchUpdate !== 'function') throw new TypeError('batchUpdateCrudRecords 需要 client.batchUpdate()');
  const options = versions === undefined ? {} : { versions };
  return actionThunk({ method: 'batchUpdate', client, args: [ids, values, options], key, invalidates, onSuccess });
}

/** 批量删除（软删除资源走软删除；否则物理删除） */
export function batchRemoveCrudRecords({ client, ids, versions, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.batchRemove !== 'function') throw new TypeError('batchRemoveCrudRecords 需要 client.batchRemove()');
  const options = versions === undefined ? {} : { versions };
  return actionThunk({ method: 'batchRemove', client, args: [ids, options], key, invalidates, onSuccess });
}

/** CSV/对象行导入：返回 {ok, created, failed, errors, ids} */
export function importCrudRecords({ client, payload, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.importRows !== 'function') throw new TypeError('importCrudRecords 需要 client.importRows()');
  return actionThunk({ method: 'importRows', client, args: [payload], key, invalidates, onSuccess });
}

/** 导出当前筛选结果为 {columns, rows, total, truncated, csv} */
export function exportCrudRecords({ client, query, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.exportRows !== 'function') throw new TypeError('exportCrudRecords 需要 client.exportRows()');
  return actionThunk({ method: 'exportRows', client, args: [query ?? {}], key, invalidates, onSuccess });
}

/** 执行流程业务动作（契约 workflow.actions 中的动作名） */
export function runCrudAction({ client, action, payload, key, invalidates, onSuccess } = {}) {
  if (!client || typeof client.runAction !== 'function') throw new TypeError('runCrudAction 需要 client.runAction()');
  return actionThunk({ method: 'runAction', client, args: [action, payload ?? {}], key, invalidates, onSuccess });
}
