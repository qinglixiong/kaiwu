/**
 * 表格场景契约（纯类型 + 纯函数，零 DOM、零 JSX）。
 *
 * 同一个内容区用到表格时，产品事实先回答"这张表是干什么的"，再选形态：
 *   - browse     展示/管理型：浏览、筛选、点行进详情；不挂任何格内编辑 → Table / ManagedTable
 *   - quick-edit 原子快改型：一次改一个格并立即落业务（可带确认层）→ EditableTable scenario="quick"
 *   - entry      连续录入型：键盘驱动、草稿缓存在本地、显式保存/放弃 → EditableTable scenario="entry"
 * 多字段整条记录的新增/编辑仍走表单弹层（EntityPage / FormDialog），不属于格内编辑。
 *
 * 场景能力表是唯一口径：组件/文档/测试都读这一份，不各自 if 判断。
 */
export const TABLE_SCENARIOS = {
    browse: {
        id: 'browse',
        label: '展示',
        summary: '只读展示与浏览；点行进详情，整条记录编辑走表单弹层。',
        editable: false,
        clickToEdit: false,
        keyboardGrid: false,
        commit: 'none',
        rowClickOpensDetail: true,
        typeToEdit: false,
        draftBar: false,
    },
    'quick-edit': {
        id: 'quick-edit',
        label: '原子快改',
        summary: '点格即改、提交即落业务；可声明确认层防误改；行其余区域仍可点开详情。',
        editable: true,
        clickToEdit: true,
        keyboardGrid: true,
        commit: 'immediate',
        rowClickOpensDetail: true,
        typeToEdit: false,
        draftBar: false,
    },
    entry: {
        id: 'entry',
        label: '连续录入',
        summary: '选中格后 Enter/F2/直接键入开始编辑；Tab/Enter 连续跳格；改动先进草稿，页尾统一保存或放弃。',
        editable: true,
        clickToEdit: false,
        keyboardGrid: true,
        commit: 'draft',
        rowClickOpensDetail: false,
        typeToEdit: true,
        draftBar: true,
    },
};
export function scenarioCapabilities(scenario) {
    return TABLE_SCENARIOS[scenario ?? 'browse'];
}
/** 把提交回调的返回值归一：void/undefined 视为成功；抛错由调用方捕获转成失败 */
export function normalizeCommitResult(result) {
    if (!result)
        return { ok: true };
    return result;
}
/** 写入/移除一条草稿：value === undefined 表示撤掉该格草稿（回到原值）；返回新对象（不可变） */
export function setCellDraft(drafts, rowKey, columnKey, value) {
    const rowDraft = drafts[rowKey] ?? {};
    const nextRow = value === undefined
        ? Object.fromEntries(Object.entries(rowDraft).filter(([key]) => key !== columnKey))
        : { ...rowDraft, [columnKey]: value };
    const next = { ...drafts };
    if (Object.keys(nextRow).length === 0)
        delete next[rowKey];
    else
        next[rowKey] = nextRow;
    return next;
}
/** 清空全部草稿 */
export function clearDrafts() {
    return {};
}
/** 草稿里待保存的格子总数 */
export function draftCount(drafts) {
    return Object.values(drafts).reduce((total, row) => total + Object.keys(row).length, 0);
}
/** 把草稿摊平成待提交清单（按 rowKey 顺序，列按写入顺序）；找不到原始行的条目忽略 */
export function listDraftChanges(drafts, rows, rowKey) {
    const byKey = new Map();
    rows.forEach((row, index) => byKey.set(rowKey(row, index), row));
    const changes = [];
    for (const [key, rowDraft] of Object.entries(drafts)) {
        const row = byKey.get(key);
        if (!row)
            continue;
        for (const [columnKey, value] of Object.entries(rowDraft)) {
            changes.push({ row, rowKey: key, columnKey, value });
        }
    }
    return changes;
}
/** 把某格草稿浅补到行对象上，供展示层/编辑层读到最新值；不修改原对象 */
export function withRowDrafts(row, rowDraft) {
    if (!rowDraft || Object.keys(rowDraft).length === 0)
        return row;
    return { ...row, ...rowDraft };
}
/** 批量把草稿补进行列表（仅对存在草稿的行生成新对象，其余原样引用） */
export function applyRowDrafts(rows, rowKey, drafts) {
    if (Object.keys(drafts).length === 0)
        return [...rows];
    return rows.map((row, index) => withRowDrafts(row, drafts[rowKey(row, index)]));
}
