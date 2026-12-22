/**
 * 组合根的框架无关部分：校验配置 + 加载选中的设计资产。
 * 运行时服务由绑定（frontends/<fw>/entry/client-config）提供，kernel 不 import 任何轴。
 */
var __rewriteRelativeImportExtension = (this && this.__rewriteRelativeImportExtension) || function (path, preserveJsx) {
    if (typeof path === "string" && /^\.\.?\//.test(path)) {
        return path.replace(/\.(tsx)$|((?:\.d)?)((?:\.[^./]+?)?)\.([cm]?)ts$/i, function (m, tsx, d, ext, cm) {
            return tsx ? preserveJsx ? ".jsx" : ".js" : d && (!ext || !cm) ? m : (d + ext + "." + cm.toLowerCase() + "js");
        });
    }
    return path;
};
import { validateConfig } from './config.mjs';
export async function loadDesign(config, exists, lookGlob) {
    const errors = validateConfig(config, exists);
    if (errors.length > 0) {
        throw new Error(`shell.config.ts 引用了不存在的资产：\n${errors.join('\n')}`);
    }
    const { tokens, theme, uiSpecs } = config.design;
    const primitives = uiSpecs.primitives ?? 'base';
    const shellSpec = uiSpecs.shell ?? 'console';
    // 设计 CSS 并行取回：逐条 await 会串行造出几十个往返，首屏要等所有样式回来才挂载。
    const missing = [];
    const cssLoads = [
        import(__rewriteRelativeImportExtension(`../design/tokens/${tokens}/tokens.css`)),
        import(__rewriteRelativeImportExtension(`../design/tokens/${tokens}/base.css`)),
        import(__rewriteRelativeImportExtension(`../design/tokens/${tokens}/texture.css`)),
        import(__rewriteRelativeImportExtension(`../design/themes/${theme}/theme.css`)),
        import(__rewriteRelativeImportExtension(`../design/primitives/${primitives}/row.css`)),
        import(__rewriteRelativeImportExtension(`../design/primitives/${primitives}/button.css`)),
        import(__rewriteRelativeImportExtension(`../design/primitives/${primitives}/surface.css`)),
        import(__rewriteRelativeImportExtension(`../design/shell/${shellSpec}/shell.css`)),
    ];
    // 浮层动效投影绑定引擎的 data-* 选择器，归各框架绑定层加载（web/react/ui/motion.css），
    // 内核只保留框架无关的设计资产。
    for (const [comp, variant] of Object.entries(uiSpecs)) {
        if (comp === 'primitives' || comp === 'shell')
            continue;
        const load = lookGlob[`../design/components/${comp}/${variant}/look.css`];
        if (load)
            cssLoads.push(load());
        else
            missing.push(`${comp}/${variant}`);
    }
    await Promise.all(cssLoads);
    // 键名对不上时长相会整层静默丢失（页面只剩骨架与状态色），所以这里必须大声失败。
    if (missing.length > 0) {
        throw new Error(`组件长相没装上：${missing.join('、')}\n` +
            `lookGlob 键应为 '../design/components/<件>/<方案>/look.css'，实际收到：${Object.keys(lookGlob).slice(0, 3).join('、') || '（空）'}`);
    }
}
