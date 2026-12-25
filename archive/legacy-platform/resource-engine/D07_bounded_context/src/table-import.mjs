/**
 * CSV 导入纯模型：表头映射（标题/key/别名）→ 逐列解析 → 逐行校验 → 预览与错误行。
 * 不碰 DOM、不读文件：文件读取与弹层在配方层，业务只声明列与提交回调。
 * rowNumber 使用 CSV 原始行号（表头为第 1 行，首条数据为第 2 行），方便对照 Excel/编辑器。
 */
import { collectGlobalImportIssues, mapImportColumns, parseImportRow } from './table-import-helpers.mjs';

/** 解析并校验 CSV 矩阵（首行表头，其余数据行）；预览、错误行与提交有效行共用这一份计划。 */
export function planCsvImport(matrix, columns, options = {}) {
    const allowPartial = options.allowPartial !== false;
    const maxRows = options.maxRows ?? 5000;
    const { headers, mappedColumns, columnByKey, hasHeader, missingRequired, unknownHeaders } = mapImportColumns(matrix, columns);
    const dataRows = matrix.slice(1).map((raw, index) => ({ raw: [...raw], rowNumber: index + 2 }))
        .filter((item) => item.raw.some((cell) => cell.trim() !== ''));
    const { globalErrors, globalIssues } = collectGlobalImportIssues({ matrix, hasHeader, missingRequired, dataRows, maxRows });
    const issues = [...globalIssues];
    const rows = dataRows.map((item) => parseImportRow(item, mappedColumns, columnByKey, issues));
    const validRows = rows.filter((row) => row.errors.length === 0);
    const errorRows = rows.filter((row) => row.errors.length > 0);
    const canImport = globalErrors.length === 0 && validRows.length > 0 && (errorRows.length === 0 || allowPartial);
    return {
        headers,
        mappedColumns,
        missingRequired,
        unknownHeaders,
        rows,
        validRows,
        errorRows,
        globalErrors,
        issues,
        totalRows: rows.length,
        validCount: validRows.length,
        errorCount: errorRows.length,
        canImport,
    };
}
