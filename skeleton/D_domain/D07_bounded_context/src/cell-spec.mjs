/**
 * 单元格规格（纯类型，零 DOM、零 JSX）。
 *
 * 把「值形态」「编辑入口」「值状态」拆成三个正交维度，页面按组合声明，不再为每个字段写一个 custom 分支：
 *   - display：这个值是什么（文本/金额/时间/枚举徽标/链接/多段…）→ 决定默认对齐、等宽、弱化、徽标
 *   - editEntry：怎么改（none 只读 / inline 格内直接改 / confirm 确认层 / link 跳详情 / expand 展开）
 *   - valueState：值是否标准（standard / non-standard：非标用警示标记提示，不阻止保存）
 * 另有可选的 gate「确认层」：改值前说明「原值 → 新值」与影响范围，防错不打断（进销存里点值改单价的成熟做法）。
 */
/** 解析确认层文本草稿为业务值（纯函数，可测） */
export function parseGateValue(gate, text, row) {
    if (gate?.fromText)
        return gate.fromText(text, row);
    return text;
}
/** 校验确认层草稿：空值与自定义校验（纯函数，可测） */
export function validateGateDraft(edit, draft, row) {
    if (!edit.gate?.allowEmpty && edit.gate?.input !== 'none' && draft.trim() === '')
        return '不能为空';
    if (edit.gate?.input === 'dict' && edit.gate.options && !edit.gate.options.some((o) => o.value === draft))
        return '请选择有效选项';
    if (edit.validate)
        return edit.validate(parseGateValue(edit.gate, draft, row), row);
    return undefined;
}
