// A_client/A01_view 层公开面（#a01 唯一正门）：组件结构契约（components.json）之外，
// 导出无头项目组件的单一契约清单（headless-components.json）与框架无关渲染模型。
import manifest from '../contracts/headless-components.json' with { type: 'json' };
export { renderComponent, COMPONENT_RENDERERS, COMPONENT_NAMES, VNODE_PROTOCOL, h, portal, fragment, cls } from './headless/index.mjs';
export const HEADLESS_MANIFEST = manifest;
export const HEADLESS_COMPONENTS = manifest.components;
export const HEADLESS_PROTOCOLS = manifest.protocols;
export { PAGE_MODEL_PROTOCOL, SLOT_IDS, SHELL_LAYOUT_CLASSES, validatePageModel, createPageModel } from './page-model.mjs';
