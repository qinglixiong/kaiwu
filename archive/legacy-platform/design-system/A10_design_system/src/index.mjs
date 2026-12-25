// A10 设计系统层公开面（#a10 唯一正门）。
// 壳是 A10 内的外观变体（层内子模块），各有自己的 src/index.mjs 供层内相对引用；
// 层公开面在此聚合，按命名空间导出，避免同名冲突（console 与 cooladmin 均导出 createShellState/REGIONS/GEOMETRY）。
// 跨层消费用 #a10；壳内部子路径不被 imports 列出，Node 原生拒绝（R-ARCH-05 入口封装更好线）。
export * as consoleShell from '../shells/console/src/index.mjs';
export * as cooladminShell from '../shells/cooladmin/src/index.mjs';
export * as retieheShell from '../shells/retiehe/src/index.mjs';
import shellContract from '../shells/contract/shell-contract.json' with { type: 'json' };
import containerAdapterContract from '../shells/contract/container-adapter.contract.json' with { type: 'json' };
export const SHELL_CONTRACT = shellContract;
export const CONTAINER_ADAPTER_CONTRACT = containerAdapterContract;
export const SHELL_SLOTS = shellContract.slots;
export { DATA_OPS_SLOTS, slotOf } from './data-ops-slots.mjs';
export { S31_SLOTS, slotOf as s31SlotOf } from './s31-slots.mjs';
