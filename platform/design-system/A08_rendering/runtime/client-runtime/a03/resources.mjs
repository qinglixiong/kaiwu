// A03 状态层 · 资源加载/保存 thunk（内置异步入口；数据访问对象从外部注入，不 import 具体适配器）
// 这保证了：换后端实现（mock → remote）只换注入的 source 对象，store 与 thunk 一行不动。
import { formActions, resourceActions } from './actions.mjs';

/** 通用的资源读取 thunk：状态机 idle → loading → success | error */
export function loadResource({ key, source, query }) {
  return async (dispatch) => {
    dispatch(resourceActions.request(key));
    try {
      const page = await source.list(query ?? {});
      dispatch(resourceActions.success(key, page));
      return page;
    } catch (error) {
      dispatch(resourceActions.failure(key, error?.message ?? '加载失败'));
      throw error;
    }
  };
}

/** 保存实体 thunk：成功后就地失效相关资源（下次读取自动刷新）；冲突等错误原样抛出供表单展示 */
export function saveEntity({ source, entity, options, invalidates = [] }) {
  return async (dispatch) => {
    await source.save(entity, options);
    if (invalidates.length) dispatch(resourceActions.invalidate(...invalidates));
    return entity;
  };
}

/** 删除实体 thunk：成功后失效相关资源 */
export function removeEntity({ source, id, invalidates = [] }) {
  return async (dispatch) => {
    await source.remove(id);
    if (invalidates.length) dispatch(resourceActions.invalidate(...invalidates));
  };
}

/** 表单提交编排：提交中 → 调用例 → 成功/失败；不写业务规则，只驱动状态 */
export function submitForm({ submit, onSuccess, invalidates = [] }) {
  return async (dispatch, getState) => {
    dispatch(formActions.submitStart());
    try {
      const result = await submit(getState());
      dispatch(formActions.submitSuccess());
      if (invalidates.length) dispatch(resourceActions.invalidate(...invalidates));
      if (onSuccess) onSuccess(result);
      return result;
    } catch (error) {
      dispatch(formActions.submitFailure(error?.message ?? '提交失败'));
      throw error;
    }
  };
}
