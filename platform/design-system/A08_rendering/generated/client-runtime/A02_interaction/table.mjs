// A02 交互层 · Table 无头交互控制器
// 行为只依赖 A05 纯计算与 A03 状态模型，不碰 DOM / 框架。
// 受控/非受控：props 传入的切片（sorting/columnFilters/globalFilter/pagination/rowSelection/
// columnVisibility/columnOrder/columnSizing/columnPinning）视为受控，事件只回调不自行改源；
// 未传入的切片由控制器内部维护，并同时触发对应 onChange 回调。
import { normalizeColumns } from '../A05_compute/index.mjs';
import {
  createTableStateFromProps,
  syncTableStateWithProps,
} from '../A03_state/index.mjs';
import { defineController } from './headless/core.mjs';
import { handleTableEvent } from './table-controller-helpers.mjs';

export function createTableController(props = {}) {
  const columns = normalizeColumns(props.columns || [{ field: '_' }]);
  const withColumns = { ...props, columns };
  return defineController(
    'table',
    withColumns,
    () => createTableStateFromProps(withColumns),
    (state, ev, p, helpers) => {
      const emit = (name, ...args) => helpers.emit(name, ...args);
      return handleTableEvent({ columns, state, ev, p, helpers, emit });
    },
    {
      sync: (state, p) => syncTableStateWithProps(state, { ...p, columns }),
    },
  );
}
