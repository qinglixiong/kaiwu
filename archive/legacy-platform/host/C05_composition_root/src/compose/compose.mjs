/**
 * 组合根的框架无关部分：校验配置。
 * 运行时服务由绑定（入口/client-config）提供，kernel 不 import 任何轴。
 */
import { validateConfig } from './config.mjs';

/**
 * 校验 shell.config.mjs 引用的设计/后端/部署/入口轴是否有效。
 * exists 注入文件存在判定；lookGlob 保留为兼容占位（旧组件长相按需分片加载已不在此层装配）。
 */
export async function loadDesign(config, exists, lookGlob) {
    const errors = validateConfig(config, exists);
    if (errors.length > 0) {
        throw new Error(`shell.config.mjs 引用了不存在的资产：\n${errors.join('\n')}`);
    }
    return { lookGlob: lookGlob ?? {} };
}
