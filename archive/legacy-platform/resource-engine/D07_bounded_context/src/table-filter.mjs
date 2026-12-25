/**
 * 表格筛选纯模型（内核域，不碰 DOM / React）：
 * 字段声明（单选 / 多选 / 开关 / 文本 / 数字 / 日期）、操作符（等于/包含/区间/为空）、
 * 条件组组合（字段间 AND 或 OR）、取值清洗、选项计数、按值 chips、人话描述、客户端行匹配、
 * 以及服务端查询下推（与 query.ts 的 Filter/QuerySpec 同语义）。
 */
export const FILTER_OPERATORS = ['is', 'isNot', 'contains', 'notContains', 'between', 'isEmpty', 'isNotEmpty'];
export const FILTER_OPERATOR_LABELS = {
    is: '等于',
    isNot: '不等于',
    contains: '包含',
    notContains: '不包含',
    between: '区间',
    isEmpty: '为空',
    isNotEmpty: '不为空',
};
function fieldValue(row, key) {
    return String(row[key] ?? '');
}
function rawFieldValue(field, row) {
    if (field.valueOf)
        return field.valueOf(row);
    return row[field.key];
}
function textOf(value) {
    if (value === undefined || value === null)
        return '';
    if (Array.isArray(value))
        return value.map(String).join(',');
    return String(value);
}
function isEmptyValue(value) {
    if (value === undefined || value === null)
        return true;
    if (typeof value === 'string')
        return value === '';
    if (Array.isArray(value))
        return value.length === 0;
    return false;
}
export function isFilterCondition(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value) && typeof value.op === 'string';
}
function isOperator(value) {
    return typeof value === 'string' && FILTER_OPERATORS.includes(value);
}
const DEFAULT_OPERATORS = {
    select: ['is', 'isEmpty', 'isNotEmpty'],
    multi: ['is', 'contains', 'isEmpty', 'isNotEmpty'],
    toggle: [],
    text: ['contains', 'notContains', 'isEmpty', 'isNotEmpty'],
    number: ['between', 'is', 'isEmpty', 'isNotEmpty'],
    date: ['between', 'is', 'isEmpty', 'isNotEmpty'],
};
/** 字段实际可用操作符（显式声明优先，否则按 kind 缺省） */
export function filterOperators(field) {
    if (field.kind === 'toggle')
        return [];
    return field.operators && field.operators.length > 0 ? field.operators : DEFAULT_OPERATORS[field.kind];
}
function cleanCondition(raw) {
    if (!isOperator(raw.op))
        return undefined;
    if (raw.op === 'isEmpty' || raw.op === 'isNotEmpty')
        return { op: raw.op };
    if (raw.op === 'between') {
        const from = typeof raw.from === 'string' ? raw.from.trim() : '';
        const to = typeof raw.to === 'string' ? raw.to.trim() : '';
        if (!from && !to)
            return undefined;
        return { op: 'between', ...(from ? { from } : {}), ...(to ? { to } : {}) };
    }
    const value = typeof raw.value === 'string' ? raw.value.trim() : '';
    if (!value)
        return undefined;
    return { op: raw.op, value };
}
/** 泛化克隆/清洗：不依赖字段声明（视图快照持久化解析也用它） */
export function cloneFilterValues(values) {
    const out = {};
    if (!values)
        return out;
    if (values.__logic === 'or')
        out.__logic = 'or';
    for (const [key, raw] of Object.entries(values)) {
        if (key === '__logic' || raw === undefined)
            continue;
        if (isFilterCondition(raw)) {
            const clean = cleanCondition(raw);
            if (clean)
                out[key] = clean;
            continue;
        }
        if (Array.isArray(raw)) {
            const list = [...new Set(raw.filter((item) => typeof item === 'string' && item !== ''))];
            if (list.length > 0)
                out[key] = list;
            continue;
        }
        if (typeof raw === 'string') {
            if (raw !== '')
                out[key] = raw;
            continue;
        }
        if (raw === true)
            out[key] = true;
    }
    return out;
}
/** 按字段声明清洗取值：空串 / 空数组 / false / 空条件一律视为未启用 */
export function normalizeFilterValues(fields, values) {
    const out = {};
    if (!values)
        return out;
    let active = 0;
    for (const field of fields) {
        const raw = values[field.key];
        if (raw === undefined)
            continue;
        if (field.kind === 'toggle') {
            if (raw === true) {
                out[field.key] = true;
                active += 1;
            }
            continue;
        }
        if (isFilterCondition(raw)) {
            const clean = cleanCondition(raw);
            if (clean) {
                out[field.key] = clean;
                active += 1;
            }
            continue;
        }
        if (field.kind === 'multi') {
            const list = Array.isArray(raw) ? [...new Set(raw.map(String).filter((item) => item !== ''))] : typeof raw === 'string' && raw !== '' ? [raw] : [];
            if (list.length > 0) {
                out[field.key] = list;
                active += 1;
            }
            continue;
        }
        if (typeof raw === 'string' && raw !== '') {
            out[field.key] = raw;
            active += 1;
        }
    }
    if (values.__logic === 'or' && active > 0)
        out.__logic = 'or';
    return out;
}
function activeValue(field, value) {
    if (field.kind === 'toggle')
        return value === true;
    if (isFilterCondition(value))
        return cleanCondition(value) !== undefined;
    if (field.kind === 'multi')
        return Array.isArray(value) ? value.length > 0 : typeof value === 'string' && value !== '';
    return typeof value === 'string' && value !== '';
}
/** 已生效筛选条件数：按 chips 数量计（multi 每个选中值算一条） */
export function activeFilterCount(fields, values) {
    const normalized = normalizeFilterValues(fields, values);
    let count = 0;
    for (const field of fields) {
        const value = normalized[field.key];
        if (value === undefined)
            continue;
        if (field.kind === 'multi' && Array.isArray(value))
            count += value.length;
        else
            count += 1;
    }
    return count;
}
function optionLabel(field, value) {
    return field.options?.find((option) => option.value === value)?.label ?? (value || '（空）');
}
function describeCondition(field, condition) {
    switch (condition.op) {
        case 'isEmpty': return '为空';
        case 'isNotEmpty': return '不为空';
        case 'between': return `${condition.from || '不限'} ~ ${condition.to || '不限'}`;
        case 'is': return optionLabel(field, condition.value ?? '');
        case 'isNot': return `不等于 ${optionLabel(field, condition.value ?? '')}`;
        case 'contains': return `包含「${condition.value ?? ''}」`;
        case 'notContains': return `不包含「${condition.value ?? ''}」`;
        default: return '';
    }
}
/** 取值的人话描述（FacetBar 条件条与选中态用） */
export function describeFilterValue(field, value) {
    if (field.kind === 'toggle')
        return field.label;
    if (isFilterCondition(value))
        return describeCondition(field, value);
    const labelOf = (v) => optionLabel(field, v);
    if (field.kind === 'multi')
        return Array.isArray(value) ? value.map(String).map(labelOf).join('、') : '';
    return typeof value === 'string' ? labelOf(value) : '';
}
/**
 * 已生效筛选 → FacetBar 条目：按字段声明顺序、空值已清洗；
 * multi 多选按每个选中值拆成一条 chip（可逐值移除），条件按操作符生成人话描述。
 */
export function activeFilterFacets(fields, values) {
    const normalized = normalizeFilterValues(fields, values);
    const facets = [];
    for (const field of fields) {
        const value = normalized[field.key];
        if (value === undefined || !activeValue(field, value))
            continue;
        if (field.kind === 'multi' && Array.isArray(value)) {
            for (const item of value) {
                const optionValue = String(item);
                facets.push({
                    key: `${field.key}::${optionValue}`,
                    fieldKey: field.key,
                    optionValue,
                    label: field.label,
                    value: optionLabel(field, optionValue),
                });
            }
            continue;
        }
        facets.push({ key: field.key, fieldKey: field.key, label: field.label, value: describeFilterValue(field, value) });
    }
    return facets;
}
/** 从当前筛选值移除一个已生效 chip（按 activeFilterFacets 的 key；multi 只移除该值） */
export function removeFilterFacet(fields, values, key) {
    const normalized = normalizeFilterValues(fields, values);
    const facet = activeFilterFacets(fields, normalized).find((item) => item.key === key);
    if (!facet)
        return normalized;
    const fieldKey = facet.fieldKey ?? facet.key;
    if (facet.optionValue !== undefined) {
        const current = normalized[fieldKey];
        if (Array.isArray(current)) {
            const remaining = current.map(String).filter((item) => item !== facet.optionValue);
            if (remaining.length > 0)
                normalized[fieldKey] = remaining;
            else
                delete normalized[fieldKey];
        }
        else {
            delete normalized[fieldKey];
        }
    }
    else {
        delete normalized[fieldKey];
    }
    return normalizeFilterValues(fields, normalized);
}
function matchOne(field, row, value) {
    if (field.match)
        return field.match(row, value);
    return fieldValue(row, field.key) === value;
}
function coerceComparable(field, value) {
    if (field.kind === 'number') {
        const num = Number(value);
        if (Number.isFinite(num))
            return num;
    }
    return value;
}
function compareCondition(field, raw, bound) {
    const left = field.kind === 'number' ? Number(raw) : String(raw ?? '');
    const right = coerceComparable(field, bound);
    if (typeof left === 'number' && typeof right === 'number') {
        if (!Number.isFinite(left))
            return -1;
        return left < right ? -1 : left > right ? 1 : 0;
    }
    const a = String(left ?? '');
    const b = String(right);
    return a < b ? -1 : a > b ? 1 : 0;
}
/** 单条件匹配（客户端）：与 filtersToQuerySpec 下推服务端查询语义一致 */
export function matchFilterCondition(field, row, condition) {
    const raw = rawFieldValue(field, row);
    if (condition.op === 'isEmpty')
        return isEmptyValue(raw);
    if (condition.op === 'isNotEmpty')
        return !isEmptyValue(raw);
    if (condition.op === 'between') {
        if (isEmptyValue(raw))
            return false;
        if (condition.from) {
            if (compareCondition(field, raw, condition.from) < 0)
                return false;
        }
        if (condition.to) {
            if (compareCondition(field, raw, condition.to) > 0)
                return false;
        }
        return true;
    }
    if (condition.op === 'is' || condition.op === 'isNot') {
        const target = condition.value ?? '';
        const hit = field.match ? field.match(row, target) : fieldValue(row, field.key) === target;
        return condition.op === 'is' ? hit : !hit;
    }
    const text = textOf(raw).toLowerCase();
    const needle = (condition.value ?? '').toLowerCase();
    const hit = text.includes(needle);
    return condition.op === 'contains' ? hit : !hit;
}
function matchField(field, row, value) {
    if (field.kind === 'toggle') {
        return value === true && field.match ? field.match(row, true) : true;
    }
    if (isFilterCondition(value))
        return matchFilterCondition(field, row, value);
    if (field.kind === 'multi') {
        const list = Array.isArray(value) ? value.map(String) : [String(value)];
        return list.some((item) => matchOne(field, row, item));
    }
    return matchOne(field, row, String(value));
}
/** 客户端模式行过滤：默认字段间 AND，`__logic: 'or'` 时字段间 OR；multi 字段内部 OR；toggle 按 match(row, true) 判 */
export function rowMatchesFilters(fields, values, row) {
    const normalized = normalizeFilterValues(fields, values);
    const activeFields = fields.filter((field) => {
        const value = normalized[field.key];
        return value !== undefined && activeValue(field, value);
    });
    if (activeFields.length === 0)
        return true;
    const test = (field) => matchField(field, row, normalized[field.key]);
    return normalized.__logic === 'or' ? activeFields.some(test) : activeFields.every(test);
}
/**
 * 选项计数（与当前查询语义一致）：
 * 对某字段的每个选项，把该字段条件替换为该选项后，用同一套 rowMatchesFilters 在候选行上计数
 * （候选行应已过视图固定谓词与关键字搜索；其它字段的已生效条件照常参与）。
 */
export function optionCounts(fields, values, rows, fieldKey) {
    const field = fields.find((item) => item.key === fieldKey);
    const counts = {};
    if (!field || !field.options || field.options.length === 0)
        return counts;
    for (const option of field.options) {
        const trial = { ...values, [fieldKey]: field.kind === 'multi' ? [option.value] : option.value };
        let matched = 0;
        for (const row of rows) {
            if (rowMatchesFilters(fields, trial, row))
                matched += 1;
        }
        counts[option.value] = matched;
    }
    return counts;
}
function toQueryFilter(field, value) {
    const target = field.queryField ?? field.key;
    if (field.kind === 'toggle')
        return value === true ? { field: target, op: 'eq', value: true } : undefined;
    if (isFilterCondition(value)) {
        const condition = cleanCondition(value);
        if (!condition)
            return undefined;
        switch (condition.op) {
            case 'is': return { field: target, op: 'eq', value: coerceComparable(field, condition.value ?? '') };
            case 'isNot': return { field: target, op: 'ne', value: coerceComparable(field, condition.value ?? '') };
            case 'contains': return { field: target, op: 'like', value: condition.value ?? '' };
            case 'notContains': return { field: target, op: 'notLike', value: condition.value ?? '' };
            case 'isEmpty': return { field: target, op: 'isEmpty' };
            case 'isNotEmpty': return { field: target, op: 'isNotEmpty' };
            case 'between': {
                if (condition.from && condition.to) {
                    return { field: target, op: 'between', value: [coerceComparable(field, condition.from), coerceComparable(field, condition.to)] };
                }
                if (condition.from)
                    return { field: target, op: 'gte', value: coerceComparable(field, condition.from) };
                if (condition.to)
                    return { field: target, op: 'lte', value: coerceComparable(field, condition.to) };
                return undefined;
            }
            default: return undefined;
        }
    }
    if (field.kind === 'multi') {
        const list = Array.isArray(value) ? value.map(String) : [String(value)];
        return list.length > 0 ? { field: target, op: 'in', value: list } : undefined;
    }
    return typeof value === 'string' && value !== '' ? { field: target, op: 'eq', value: value } : undefined;
}
/**
 * 表格筛选 → 服务端查询条件（与客户端 rowMatchesFilters 同语义）：
 * AND 组合放 filters，OR 组合放 orFilters；可直接展开进 QuerySpec。
 */
export function filtersToQuerySpec(fields, values) {
    const normalized = normalizeFilterValues(fields, values);
    const list = [];
    for (const field of fields) {
        const value = normalized[field.key];
        if (value === undefined || !activeValue(field, value))
            continue;
        const filter = toQueryFilter(field, value);
        if (filter)
            list.push(filter);
    }
    if (list.length === 0)
        return {};
    return normalized.__logic === 'or' ? { orFilters: list } : { filters: list };
}
