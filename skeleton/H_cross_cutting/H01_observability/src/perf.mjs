/**
 * 通用性能采样（纯内存、与框架/业务无关）：入口、页面模块、远程请求共用。
 * 只记录耗时分段的最小事实，不采集请求体/业务字段；由各绑定决定是否暴露查看入口。
 */
const MAX_SAMPLES = 200;
const WARN_MS = 800;
const samples = [];
export function perfNow() {
    return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();
}
export function recordPerf(input) {
    const sample = {
        name: input.name,
        detail: input.detail,
        ms: Math.max(0, Math.round(input.ms * 10) / 10),
        at: input.at ?? Date.now(),
    };
    samples.push(sample);
    if (samples.length > MAX_SAMPLES)
        samples.splice(0, samples.length - MAX_SAMPLES);
    if (sample.ms > WARN_MS && typeof console !== 'undefined' && typeof console.warn === 'function') {
        console.warn(`[perf] ${sample.name}${sample.detail ? ` ${sample.detail}` : ''} ${Math.round(sample.ms)}ms`);
    }
}
export function perfEntries() {
    return samples.slice();
}
export function perfSummary() {
    const map = new Map();
    for (const s of samples) {
        let row = map.get(s.name);
        if (!row) {
            row = { name: s.name, count: 0, totalMs: 0, maxMs: 0 };
            map.set(s.name, row);
        }
        row.count += 1;
        row.totalMs = Math.round((row.totalMs + s.ms) * 10) / 10;
        if (s.ms > row.maxMs) {
            row.maxMs = s.ms;
            row.slowestDetail = s.detail;
        }
    }
    return [...map.values()];
}
export function resetPerf() {
    samples.length = 0;
}
