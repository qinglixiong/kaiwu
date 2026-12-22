
// 由 crud-kit.mjs 拆分出的纯函数实现（经 __ctx 注入依赖）
export async function dispatchImpl(__ctx, ctx, action, payload = {}) {
  const { workflow, info, list, page, add, update, remove, restore, purge, runWorkflowAction, batchUpdate, batchRemove, importRows, exportRows } = __ctx;

    switch (action) {
      case 'list': return list(ctx, payload);
      case 'page': return page(ctx, payload);
      case 'info': return info(ctx, payload);
      case 'add': return add(ctx, payload);
      case 'update': return update(ctx, payload);
      case 'remove':
      case 'delete': return remove(ctx, payload);
      case 'restore': return restore(ctx, payload);
      case 'purge': return purge(ctx, payload);
      case 'batchUpdate': return batchUpdate(ctx, payload);
      case 'batchRemove': return batchRemove(ctx, payload);
      case 'import': return importRows(ctx, payload);
      case 'export': return exportRows(ctx, payload);
      default: {
        if (workflow?.actions?.[action]) return runWorkflowAction(ctx, action, payload);
        const error = new Error(`不支持的 CRUD 动作：${String(action)}`);
        error.status = 404;
        error.code = 'ACTION_UNKNOWN';
        throw error;
      }
    }

}
