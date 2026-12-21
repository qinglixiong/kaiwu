/**
 * 列宽规格（纯类型 + 纯计算，零 DOM、零 JSX）。
 *
 * 页面/视图只声明「语义档」：列是时间、金额、短标签、名称还是正文。
 * 像素由设计令牌按档位给出；需要按内容收紧/撑开的列声明 fit，运行时实测后夹在 [min, max]。
 * 不写百分比：百分比要靠合计 100 维持，任何一列改动都会牵动全表，窄屏必然挤压。
 *
 * 三档：
 *   - 预设档 preset：落到 --hs-table-col-* 令牌（档位见 COL_WIDTH_PRESETS）
 *   - 量宽 fit：按当前页最长内容实测（不短于 min、不长于 max）
 *   - 自动 auto / 弹性 elastic：不设宽，吸收表格剩余宽度（保证其他列原宽不被拉长）；auto 是用户显式选择的兜底档，可随视图持久化
 */
export const COL_WIDTH_PRESETS = {
    auto: { token: null, min: 0, max: Number.POSITIVE_INFINITY },
    icon: { token: '--hs-c-table-col-icon', min: 44, max: 44 },
    seq: { token: '--hs-c-table-col-seq', min: 48, max: 48 },
    op: { token: '--hs-c-table-col-op', min: 112, max: 240 },
    'op-icon': { token: '--hs-c-table-col-op-icon', min: 48, max: 48 },
    'tag-sm': { token: '--hs-c-table-col-tag-sm', min: 72, max: 120 },
    'tag-md': { token: '--hs-c-table-col-tag-md', min: 96, max: 160 },
    'tag-lg': { token: '--hs-c-table-col-tag-lg', min: 128, max: 200 },
    amount: { token: '--hs-c-table-col-amount', min: 96, max: 160 },
    time: { token: '--hs-c-table-col-time', min: 72, max: 96 },
    date: { token: '--hs-c-table-col-date', min: 96, max: 120 },
    datetime: { token: '--hs-c-table-col-datetime', min: 144, max: 176 },
    'name-sm': { token: '--hs-c-table-col-name-sm', min: 112, max: 200 },
    'name-md': { token: '--hs-c-table-col-name-md', min: 160, max: 280 },
    'name-lg': { token: '--hs-c-table-col-name-lg', min: 224, max: 360 },
    'name-xl': { token: '--hs-c-table-col-name-xl', min: 288, max: 420 },
    'text-sm': { token: '--hs-c-table-col-text-sm', min: 128, max: 240 },
    'text-md': { token: '--hs-c-table-col-text-md', min: 192, max: 320 },
    'text-lg': { token: '--hs-c-table-col-text-lg', min: 256, max: 440 },
    remark: { token: '--hs-c-table-col-remark', min: 160, max: 320 },
    elastic: { token: null, min: 0, max: Number.POSITIVE_INFINITY },
};
/** 拖拽调宽下限（像素） */
export const COL_DRAG_MIN_PX = 48;
/** 双击自适应列宽上限（像素；避免单列被超长文本撑爆表格） */
export const COL_AUTOFIT_MAX_PX = 480;
/** 双击表头分隔线自适应列宽：按实测内容宽 + 单元格左右内边距，夹在 [下限, 上限] 内 */
export function autofitWidth(contentWidth, padding = 0) {
    const raw = (Number.isFinite(contentWidth) ? contentWidth : 0) + (Number.isFinite(padding) ? padding : 0) + 1;
    return Math.round(Math.min(COL_AUTOFIT_MAX_PX, Math.max(COL_DRAG_MIN_PX, raw)));
}
/** 档位 / 自定义像素 → CSS 宽度值（var 表达式、Npx 或 undefined=auto） */
export function colWidthCss(spec) {
    if (typeof spec?.px === 'number' && Number.isFinite(spec.px) && spec.px > 0)
        return `${Math.round(spec.px)}px`;
    if (!spec?.preset)
        return undefined;
    const token = COL_WIDTH_PRESETS[spec.preset].token;
    return token ? `var(${token})` : undefined;
}
/** 量宽边界：显式 min/max 优先，缺省取 preset 定义 */
export function colFitRange(spec) {
    const def = spec?.preset ? COL_WIDTH_PRESETS[spec.preset] : undefined;
    const min = spec?.min ?? def?.min ?? 0;
    const max = spec?.max ?? def?.max ?? Number.POSITIVE_INFINITY;
    return { min, max: Math.max(min, max) };
}
/** 估算一段文本的像素宽（中日韩字符按 1em，拉丁/数字按 0.6em，空格 0.33em） */
export function estimateTextWidth(text, fontPx = 12) {
    let width = 0;
    for (const ch of text) {
        const code = ch.codePointAt(0) ?? 0;
        if (code === 0x20)
            width += fontPx * 0.33;
        else if (code < 0x2e80)
            width += fontPx * 0.6;
        else
            width += fontPx;
    }
    return Math.ceil(width);
}
/** 纯计算版量宽：给若干行文本与表头，返回夹在 [min, max] 内的 px；内容不足时不低于 min */
export function fitWidthFromTexts(spec, texts, opts = {}) {
    const { min, max } = colFitRange(spec);
    const fontPx = opts.fontPx ?? 12;
    const chrome = opts.chrome ?? 24;
    const header = opts.header ? estimateTextWidth(opts.header, fontPx) + 18 : 0;
    const body = texts.reduce((widest, text) => Math.max(widest, estimateTextWidth(text, fontPx)), 0);
    return Math.round(Math.min(max, Math.max(min, Math.max(header, body) + chrome + 1)));
}
