/**
 * 交付物登记契约（纯类型，零 IO）：专家团角色产出的结构化交付物 + 终审证据包。
 *
 * 这是黑板「制品区」的运行时形状：角色不点对点传整段内容，而是把交付物写进
 * 这个结构、回传轻量引用（id + commit + 校验）。与项目无关——任何项目都可登记。
 *
 * 设计依据（控制面角色/README.md 标了出处）：
 * - MetaGPT 结构化交付物 + 共享消息池（ICLR 2024）；
 * - Anthropic 多 Agent 实践：大产物落文件系统、只回传引用，避免电话传话；
 * - Implementation → Independent Review → Final Auditor：终审对最新 commit 重跑。
 *
 * 单一真相源：这个文件的字段是唯一定义；驾驶舱的实体与 schema 由它派生。
 */
/** 终审通过判据：有证据、证据全部 pass、且无待人工门 */
export function auditPassed(a) {
    return a.role === 'final-auditor'
        && a.verdict === 'passed'
        && Array.isArray(a.evidence)
        && a.evidence.length > 0
        && a.evidence.every((e) => e.result === 'pass')
        && !a.requiresHuman;
}
