/**
 * 时间戳与原始值的格式化（纯函数，零框架、零 IO、零 DOM）。
 * 界面显示与 CSV 导出共用同一份：怎么显示是领域约定，不是某个前端绑定的私事。
 * 0 / 缺值统一显示破折号，不显示 1970。
 */
const pad = (n) => String(n).padStart(2, '0');
/** 完整本地时间（含年月日时分秒，随浏览器 locale） */
export function timeText(ts) {
    if (!ts)
        return '—';
    return new Date(ts).toLocaleString();
}
/** MM-DD */
export function dateShort(ts) {
    if (!ts)
        return '—';
    const d = new Date(ts);
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
/** MM-DD HH:mm */
export function dateTimeShort(ts) {
    if (!ts)
        return '—';
    const d = new Date(ts);
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
/** 声明里的原始值 → 显示/导出用的字符串。格式名见 view-spec.ts 的 ValueFormat。 */
export function formatValue(value, format = 'text') {
    if (format === 'date' || format === 'dateTime' || format === 'time') {
        const ts = typeof value === 'number' ? value : Number(value ?? 0);
        if (format === 'date')
            return dateShort(ts);
        if (format === 'dateTime')
            return dateTimeShort(ts);
        return timeText(ts);
    }
    if (value === null || value === undefined)
        return '';
    return String(value);
}
