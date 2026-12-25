/**
 * 外壳槽位契约：纯模型，零框架、零 IO、零 DOM。
 * 页面/模块只认这一层；React 渲染绑定在 frontends/web/react/shell/frame/slots.tsx。
 */
/** 槽位内按 order + id 稳定排序。 */
export function orderSlot(items, slot) {
    return items
        .filter((item) => item.slot === slot)
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
}
/** 同 id 覆盖，保留其余贡献。 */
export function upsertSlot(items, next) {
    return [...items.filter((item) => item.id !== next.id), next];
}
export function removeSlot(items, id) {
    return items.filter((item) => item.id !== id);
}
