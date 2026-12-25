/**
 * Table 的纯计算模型：排序比较器＋行窗口化切片。
 * 无 JSX 无 DOM：node --test 可直接跑（tests/table.test.ts）；UI 只订阅+派发。
 */
function validSortRule(raw) {
    if (!raw || typeof raw !== 'object')
        return null;
    const value = raw;
    if (typeof value.key !== 'string' || value.key === '')
        return null;
    if (value.dir !== 'asc' && value.dir !== 'desc')
        return null;
    return { key: value.key, dir: value.dir };
}
/** 归一为多键规则列表：兼容旧单对象，去重 key（保留首次出现），丢弃脏项。 */
export function normalizeSort(input) {
    if (!input)
        return [];
    const raw = Array.isArray(input) ? input : [input];
    const seen = new Set();
    const out = [];
    for (const item of raw) {
        const rule = validSortRule(item);
        if (!rule || seen.has(rule.key))
            continue;
        seen.add(rule.key);
        out.push(rule);
    }
    return out;
}
export function sortRulesEqual(a, b) {
    const left = normalizeSort(a);
    const right = normalizeSort(b);
    return left.length === right.length && left.every((rule, index) => rule.key === right[index].key && rule.dir === right[index].dir);
}
/**
 * 表头排序交互：
 * - 普通点击：只看该列（同列已是唯一排序时 asc → desc → 取消）；
 * - Shift 点击：多键追加/切换（已存在则 asc → desc → 移除；不存在追加到末尾 asc）。
 */
export function toggleSort(rules, key, multi = false) {
    const current = normalizeSort(rules);
    const index = current.findIndex((rule) => rule.key === key);
    if (!multi) {
        // 普通点击只看这一列：点主排序键直接翻转方向（多键时收拢为单键），否则以升序成为唯一排序
        if (index === 0) {
            return current[0].dir === 'asc' ? [{ key, dir: 'desc' }] : [];
        }
        return [{ key, dir: 'asc' }];
    }
    if (index >= 0) {
        const rule = current[index];
        if (rule.dir === 'asc')
            return current.map((item, i) => (i === index ? { ...item, dir: 'desc' } : item));
        return current.filter((_, i) => i !== index);
    }
    return [...current, { key, dir: 'asc' }];
}
export function toggleSortDir(rules, key) {
    return normalizeSort(rules).map((rule) => (rule.key === key ? { ...rule, dir: rule.dir === 'asc' ? 'desc' : 'asc' } : rule));
}
export function removeSortRule(rules, key) {
    return normalizeSort(rules).filter((rule) => rule.key !== key);
}
/** 多键排序规则上移/下移一位；越界或不存在保持原序。 */
export function moveSortRule(rules, key, dir) {
    const current = normalizeSort(rules);
    const index = current.findIndex((rule) => rule.key === key);
    const target = dir === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= current.length)
        return current;
    const next = [...current];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
}
/** 多键稳定排序（相等保持原序），null 排最后；accessor 可选：列自定义排序值（sortValue）。 */
export function sortRows(rows, sort, accessor) {
    const rules = normalizeSort(sort);
    if (rules.length === 0)
        return [...rows];
    const val = (row, key) => (accessor ? accessor(row, key) : row[key]);
    return [...rows]
        .map((row, i) => ({ row, i }))
        .sort((a, b) => {
        for (const rule of rules) {
            const av = val(a.row, rule.key);
            const bv = val(b.row, rule.key);
            if (av == null && bv == null)
                continue;
            if (av == null)
                return 1;
            if (bv == null)
                return -1;
            if (av === bv)
                continue;
            const sign = rule.dir === 'asc' ? 1 : -1;
            const cmp = typeof av === 'number' && typeof bv === 'number'
                ? av - bv
                : String(av).localeCompare(String(bv), 'zh-Hans-CN');
            if (cmp !== 0)
                return cmp * sign;
        }
        return a.i - b.i;
    })
        .map((x) => x.row);
}
/** 按字段值分组：保持首次出现顺序，空值归入「（空）」组。 */
export function groupRows(rows, valueOf) {
    const groups = new Map();
    for (const row of rows) {
        const raw = valueOf(row);
        const key = raw == null ? '' : String(raw);
        const existing = groups.get(key);
        if (existing) {
            existing.rows.push(row);
            existing.count += 1;
        }
        else {
            groups.set(key, { key, label: key || '（空）', rows: [row], count: 1 });
        }
    }
    return [...groups.values()];
}
/** 组内小计：sum 求和 / avg 平均；无有效数值返回 null；空值与非数值跳过。 */
export function summarizeGroup(rows, metrics) {
    const out = {};
    for (const metric of metrics) {
        let total = 0;
        let count = 0;
        for (const row of rows) {
            const value = metric.value(row);
            if (typeof value === 'number' && Number.isFinite(value)) {
                total += value;
                count += 1;
            }
        }
        out[metric.key] = count === 0 ? null : metric.kind === 'avg' ? total / count : total;
    }
    return out;
}
/** 窗口化切片：只渲染视口±overscan 行，上下占位撑高。 */
export function windowRows(total, rowHeight, scrollTop, viewport, overscan) {
    const start = Math.max(0, Math.floor(scrollTop / rowHeight) - overscan);
    const end = Math.min(total, Math.ceil((scrollTop + viewport) / rowHeight) + overscan);
    return { start, end, padTop: start * rowHeight, padBottom: (total - end) * rowHeight };
}
/** 选择模型：切换单行，保持其余顺序。 */
export function toggleKey(keys, key, on) {
    const set = new Set(keys);
    if (on)
        set.add(key);
    else
        set.delete(key);
    return [...set];
}
/** 把目标 key 集合统一设为 on，其余已选保持原样（单行/当前页/筛选结果全选共用）。 */
export function toggleKeys(keys, targetKeys, on) {
    const set = new Set(keys);
    for (const key of targetKeys) {
        if (on)
            set.add(key);
        else
            set.delete(key);
    }
    return [...set];
}
/** 全选/取消当前页：只影响本页 key，不碰其他页已选。 */
export function togglePageKeys(keys, pageKeys, on) {
    return toggleKeys(keys, pageKeys, on);
}
/**
 * 区间选择（Shift+点击/键盘范围）：按 orderedKeys 的顺序，把 fromKey..toKey 闭区间统一设为 on，
 * 区间外已选原样保留；任一端点不在列表内返回原选择。
 */
export function rangeSelection(keys, orderedKeys, fromKey, toKey, on) {
    const from = orderedKeys.indexOf(fromKey);
    const to = orderedKeys.indexOf(toKey);
    if (from < 0 || to < 0)
        return [...keys];
    const start = Math.min(from, to);
    const end = Math.max(from, to);
    return toggleKeys(keys, orderedKeys.slice(start, end + 1), on);
}
/** 选择摘要：统一派生表头全选/半选、筛选结果全选与批量条文案，避免各 UI 自己数。 */
export function summarizeSelection(selectedKeys, pageKeys, resultKeys) {
    const selected = new Set(selectedKeys);
    const countIn = (keys) => new Set(keys).size === 0 ? 0 : [...new Set(keys)].filter((key) => selected.has(key)).length;
    const pageTotal = new Set(pageKeys).size;
    const resultTotal = new Set(resultKeys).size;
    const selectedInPage = countIn(pageKeys);
    const selectedInResult = countIn(resultKeys);
    return {
        selectedCount: selected.size,
        selectedInPage,
        allPageSelected: pageTotal > 0 && selectedInPage === pageTotal,
        somePageSelected: selectedInPage > 0 && selectedInPage < pageTotal,
        selectedInResult,
        allResultSelected: resultTotal > 0 && selectedInResult === resultTotal,
        someResultSelected: selectedInResult > 0 && selectedInResult < resultTotal,
    };
}
/** 行级键盘导航步进：↑↓ 相邻行、Home/End 首尾、PageUp/PageDown 按页步进；空数据返回 null。 */
export function moveRowIndex(current, count, key, pageStep = 10) {
    if (count <= 0)
        return null;
    const index = Math.min(Math.max(0, Number.isFinite(current) ? Math.trunc(current) : 0), count - 1);
    const step = Math.max(1, Number.isFinite(pageStep) ? Math.trunc(pageStep) : 10);
    if (key === 'ArrowUp')
        return Math.max(0, index - 1);
    if (key === 'ArrowDown')
        return Math.min(count - 1, index + 1);
    if (key === 'Home')
        return 0;
    if (key === 'End')
        return count - 1;
    if (key === 'PageUp')
        return Math.max(0, index - step);
    if (key === 'PageDown')
        return Math.min(count - 1, index + step);
    return null;
}
/** 列序：把 key 上移/下移一位；越界或不存在保持原序。 */
export function moveKey(order, key, dir) {
    const index = order.indexOf(key);
    const target = dir === 'up' ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= order.length)
        return [...order];
    const next = [...order];
    [next[index], next[target]] = [next[target], next[index]];
    return next;
}
/** 列序：把 fromKey 拖到 toKey 所在位置（其余顺移）；任一不存在或同位置保持原序。 */
export function moveKeyTo(order, fromKey, toKey) {
    const from = order.indexOf(fromKey);
    const to = order.indexOf(toKey);
    if (from < 0 || to < 0 || from === to)
        return [...order];
    const next = [...order];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}
/** 列显隐：返回新的隐藏 key 列表。 */
export function toggleHidden(hidden, key) {
    const set = new Set(hidden);
    if (set.has(key))
        set.delete(key);
    else
        set.add(key);
    return [...set];
}
