/**
 * CSV 导入纯模型：表头映射（标题/key/别名）→ 逐列解析 → 逐行校验 → 预览与错误行。
 * 不碰 DOM、不读文件：文件读取与弹层在配方层，业务只声明列与提交回调。
 * rowNumber 使用 CSV 原始行号（表头为第 1 行，首条数据为第 2 行），方便对照 Excel/编辑器。
 */
function normalizeHeader(value) {
    return value.replace(/^\uFEFF/, '').trim().toLowerCase();
}
function failureMessageOf(value) {
    if (value && typeof value === 'object' && 'ok' in value && value.ok === false) {
        const error = value.error;
        return typeof error === 'string' && error.trim() !== '' ? error : '格式不正确';
    }
    return null;
}
function errorTextOf(error) {
    return error instanceof Error && error.message ? error.message : String(error);
}
/** 解析并校验 CSV 矩阵（首行表头，其余数据行）；预览、错误行与提交有效行共用这一份计划。 */
export function planCsvImport(matrix, columns, options = {}) {
    const allowPartial = options.allowPartial !== false;
    const maxRows = options.maxRows ?? 5000;
    const headers = matrix.length > 0 ? [...(matrix[0] ?? [])] : [];
    const normalizedHeaderIndex = new Map();
    headers.forEach((header, index) => {
        const key = normalizeHeader(header);
        if (key && !normalizedHeaderIndex.has(key))
            normalizedHeaderIndex.set(key, index);
    });
    const mappedColumns = columns.map((column) => {
        const candidates = [column.title, column.key, ...(column.aliases ?? [])].map(normalizeHeader).filter(Boolean);
        let index = null;
        for (const candidate of candidates) {
            const hit = normalizedHeaderIndex.get(candidate);
            if (hit !== undefined) {
                index = hit;
                break;
            }
        }
        return { key: column.key, title: column.title, index };
    });
    const mappedIndexes = new Set(mappedColumns.map((item) => item.index).filter((index) => index !== null));
    const columnByKey = new Map(columns.map((column) => [column.key, column]));
    const hasHeader = matrix.length > 0 && headers.some((header) => header.trim() !== '');
    const missingRequired = hasHeader
        ? mappedColumns
            .filter((item) => item.index === null && columnByKey.get(item.key)?.required)
            .map((item) => item.title)
        : [];
    const unknownHeaders = headers
        .map((header, index) => ({ header: header.trim(), index }))
        .filter((item) => item.header !== '' && !mappedIndexes.has(item.index))
        .map((item) => item.header);
    const globalErrors = [];
    const globalIssues = [];
    const addGlobal = (message) => {
        globalErrors.push(message);
        globalIssues.push({ row: 0, message });
    };
    if (matrix.length === 0)
        addGlobal('CSV 文件为空');
    else if (!hasHeader)
        addGlobal('CSV 缺少表头');
    if (hasHeader && missingRequired.length > 0)
        addGlobal(`缺少必填列：${missingRequired.join('、')}`);
    const dataRows = matrix.slice(1).map((raw, index) => ({ raw: [...raw], rowNumber: index + 2 }))
        .filter((item) => item.raw.some((cell) => cell.trim() !== ''));
    if (hasHeader && dataRows.length === 0)
        addGlobal('CSV 没有数据行');
    if (dataRows.length > maxRows)
        addGlobal(`数据行数 ${dataRows.length} 超过上限 ${maxRows} 行`);
    const issues = [...globalIssues];
    const rows = [];
    for (const item of dataRows) {
        const values = {};
        const rawValues = {};
        const errors = [];
        const failedKeys = new Set();
        const pushIssue = (column, message) => {
            const text = `${column.title}：${message}`;
            errors.push(text);
            issues.push({ row: item.rowNumber, column: column.key, columnLabel: column.title, message });
        };
        for (const mapped of mappedColumns) {
            if (mapped.index === null)
                continue;
            const column = columnByKey.get(mapped.key);
            const raw = (item.raw[mapped.index] ?? '').trim();
            rawValues[column.key] = raw;
            if (raw === '') {
                if (column.required) {
                    failedKeys.add(column.key);
                    pushIssue(column, '不能为空');
                }
                else {
                    values[column.key] = null;
                }
                continue;
            }
            if (!column.parse) {
                values[column.key] = raw;
                continue;
            }
            try {
                const parsed = column.parse(raw, item.rowNumber);
                const failure = failureMessageOf(parsed);
                if (failure !== null) {
                    failedKeys.add(column.key);
                    pushIssue(column, failure);
                }
                else {
                    values[column.key] = parsed;
                }
            }
            catch (error) {
                failedKeys.add(column.key);
                pushIssue(column, errorTextOf(error));
            }
        }
        for (const mapped of mappedColumns) {
            if (mapped.index === null)
                continue;
            const column = columnByKey.get(mapped.key);
            if (!column.validate || failedKeys.has(column.key))
                continue;
            try {
                const message = column.validate(values[column.key], values, item.rowNumber);
                if (typeof message === 'string' && message.trim() !== '') {
                    failedKeys.add(column.key);
                    pushIssue(column, message);
                }
            }
            catch (error) {
                failedKeys.add(column.key);
                pushIssue(column, errorTextOf(error));
            }
        }
        rows.push({ rowNumber: item.rowNumber, raw: item.raw, rawValues, values, errors });
    }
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
