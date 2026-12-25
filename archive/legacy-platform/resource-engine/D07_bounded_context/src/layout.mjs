/**
 * 外壳几何求解（纯函数）：搬自家居户型设计站 frontend/base/shell/src/layout.ts。
 *
 * 取舍（用户裁决 2026-12-19 全锁）：
 * 1) 几何只按固定基准宽求解，不接收真实视口宽度——窄屏横向滚动，不重排；
 * 2) 左栏永远是列（展开/收起由用户偏好控制），不存在手机抽屉形态；
 * 3) 右栏一律浮层（overlay），宽度固定，不占列、不压窄中栏；
 * 4) 常量由调用方注入（shell 从当前选中的外壳契约读），core 不抄数字。
 *
 * core 只认数字，不认识任何框架/令牌/业务。
 */
/** 固定几何基准宽：所有几何按它求解，与真实视口宽度彻底解耦。窄屏横向滚动，不重排。 */
export const GEOMETRY_BASE_WIDTH = 1440;
export const DEFAULT_LAYOUT_CONST = {
    railMin: 120,
    railMax: 300,
    railDefault: 148,
    railCollapsed: 30,
    centerMin: 400,
    autoCollapse: 1024,
    drawer: 900,
};
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
/** 右栏求解：固定基准宽下的偏好 clamp；永不压中栏、永不随真实视口变化。 */
function solveRight(input, right) {
    if (!input.rightOpen || !right)
        return { mode: 'closed', width: 0 };
    const wanted = clamp(input.rightPreference || GEOMETRY_BASE_WIDTH * right.defaultRatio, right.trackMin, GEOMETRY_BASE_WIDTH * right.maxRatio);
    return { mode: 'overlay', width: Math.round(Math.max(right.overlayMin, wanted)) };
}
/**
 * 全锁几何：结果只由用户偏好决定，与真实视口宽度无任何关系。
 * 左栏永远是列（展开/收起），不存在抽屉形态；右栏固定宽浮层。
 */
export function solveLayout(input, consts = DEFAULT_LAYOUT_CONST) {
    const rail = input.railPreference > 0
        ? { mode: 'expanded', width: clamp(input.railPreference, consts.railMin, consts.railMax) }
        : { mode: 'collapsed', width: consts.railCollapsed };
    const centerWidth = GEOMETRY_BASE_WIDTH - rail.width;
    return {
        mode: 'desktop',
        rail,
        centerWidth: Math.max(0, centerWidth),
        right: solveRight(input, consts.right),
        centerTooNarrow: centerWidth < consts.centerMin,
        drawerOpen: false,
    };
}
/** 已废弃：几何全锁后不再有视口触发的自动收起；恒 false，保留导出兼容调用方。 */
export function shouldAutoCollapse(_viewportWidth, _consts = DEFAULT_LAYOUT_CONST) {
    return false;
}
