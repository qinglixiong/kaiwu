/**
 * 值比较（纯函数）：数字按数值比，其余按字符串（中文 locale）比。
 * 供数据适配器的 orderBy 排序复用。
 */
export function compareValues(a, b) {
    if (typeof a === 'number' && typeof b === 'number')
        return a - b;
    return String(a).localeCompare(String(b), 'zh-CN');
}
