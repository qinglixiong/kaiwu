/**
 * CSV 导入纯模型 · planCsvImport 拆分出的辅助函数（表头映射、全局问题、单行解析校验）。
 * 仅被 table-import.mjs 使用；不碰 DOM、不读文件，行为与原内联逻辑逐条对齐。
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

/** 表头归一化、列映射（标题/key/别名），并计算必填缺失与未映射表头。 */
export function mapImportColumns(matrix, columns) {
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
    return { headers, mappedColumns, mappedIndexes, columnByKey, hasHeader, missingRequired, unknownHeaders };
}

/** 汇总全局错误/问题（空文件、缺表头、缺必填列、无数据行、超上限），严格保持原始添加顺序。 */
export function collectGlobalImportIssues({ matrix, hasHeader, missingRequired, dataRows, maxRows }) {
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
    if (hasHeader && dataRows.length === 0)
        addGlobal('CSV 没有数据行');
    if (dataRows.length > maxRows)
        addGlobal(`数据行数 ${dataRows.length} 超过上限 ${maxRows} 行`);
    return { globalErrors, globalIssues };
}

/** 解析并校验单行：先逐列 parse，再对通过解析的列跑 validate；问题直接追加到共享 issues 数组。 */
export function parseImportRow(item, mappedColumns, columnByKey, issues) {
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
    return { rowNumber: item.rowNumber, raw: item.raw, rawValues, values, errors };
}
