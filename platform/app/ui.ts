/** 页面数据表的只读列描述：只读展示不启用排序、列宽拖拽与筛选控件。 */
import type { TableColumn } from '../frontend/components/table/index.ts';

export function staticColumn(field: string, headerName: string): TableColumn {
  return { field, headerName, sortable: false, resizable: false, filterable: false };
}
