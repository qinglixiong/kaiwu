/**
 * 统一授权判定（PDP，纯函数零 IO）：主体 + 动作策略 + 资源 + 上下文 → 决策。
 *
 * 形状取自行业通用模型（不绑定任何项目）：
 *  - 主体只看身份与属性：`{ id, kind, roles, permissions, attrs }`；登录方式不进来；
 *  - 凭证通道要求（公开 / 运行面凭证 / 会话 / 本人 / 任一种）单独用 `transport` 声明，属于入口约束；
 *  - 策略有 effect（deny 优先）、conditions（角色 / IP / 时段 / 二次验证 / 资源归属 / 属性）、obligations（审计、脱敏、强制改密）；
 *  - 资源是 `{ type, id?, attrs }`，让"这条记录归谁"这类判断能落在同一个出口；
 *  - 决策带 `revision`（策略集版本），供审计与缓存失效使用。
 *
 * 语义（失败关闭）：无主体、缺权限点、条件缺输入、未知条件、未知通道一律拒绝；
 * 审计与脱敏属于义务，由执行层（PEP）落实，不参与"是否放行"的判断。
 */
import { permissionGranted } from './permission.mjs';
export const ANONYMOUS = { id: 'anonymous', kind: 'anonymous', roles: [], permissions: [] };
const ipv4 = (ip) => {
    const parts = ip.trim().split('.');
    if (parts.length !== 4)
        return null;
    const nums = parts.map((p) => (/^\d{1,3}$/.test(p) ? Number(p) : NaN));
    return nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? nums : null;
};
/** IPv4 CIDR / 精确地址匹配；IPv6 或不合法输入一律不匹配（失败关闭） */
export function ipMatches(ip, cidrs) {
    if (!ip)
        return false;
    const target = ipv4(ip);
    if (!target)
        return false;
    const asInt = (n) => ((n[0] << 24) >>> 0) + (n[1] << 16) + (n[2] << 8) + n[3];
    const value = asInt(target);
    for (const cidr of cidrs) {
        const [base, bitsRaw] = cidr.split('/');
        const baseParts = ipv4(base ?? '');
        if (!baseParts)
            continue;
        const bits = bitsRaw === undefined ? 32 : Number(bitsRaw);
        if (!Number.isInteger(bits) || bits < 0 || bits > 32)
            continue;
        if (bits === 0)
            return true;
        const mask = bits === 32 ? 0xffffffff : (0xffffffff << (32 - bits)) >>> 0;
        if ((value & mask) === (asInt(baseParts) & mask))
            return true;
    }
    return false;
}
function conditionHolds(condition, subject, context, resource) {
    switch (condition.kind) {
        case 'roleIn':
            return condition.roles.some((role) => subject.roles.includes(role)) ? null : `需要角色：${condition.roles.join(' / ')}`;
        case 'ipIn':
            return ipMatches(context.ip, condition.cidrs) ? null : '来源 IP 不在允许范围';
        case 'timeWindow': {
            const at = context.at;
            if (typeof at !== 'number')
                return '缺少时间上下文';
            return at >= condition.from && at <= condition.to ? null : '不在允许时段';
        }
        case 'mfa':
            return context.mfa === true ? null : '需要二次验证';
        case 'owner': {
            if (!resource)
                return '缺少资源上下文';
            const owner = resource.attrs?.[condition.field];
            return typeof owner === 'string' && owner === subject.id ? null : '资源不属于当前主体';
        }
        case 'attrEq': {
            const actual = subject.attrs?.[condition.key]
                ?? context.attrs?.[condition.key]
                ?? (condition.key === 'tenant' ? context.tenant : undefined);
            return actual === condition.value ? null : `属性不满足：${condition.key}`;
        }
        default:
            return `未知条件：${condition.kind}`;
    }
}
function transportHolds(transport, subject) {
    switch (transport) {
        case 'public':
            return null;
        case 'credential':
            return subject.kind === 'project' ? null : '缺少运行面凭证';
        case 'session':
            return subject.kind === 'user' ? null : '需要登录会话';
        case 'self':
            return subject.kind === 'user' ? null : '需要登录会话';
        case 'any':
            return subject.kind === 'user' || subject.kind === 'service' ? null : '需要登录会话或服务凭证';
        default:
            return `未知通道：${String(transport)}`;
    }
}
/** 统一判定入口（失败关闭）。资源与上下文可选，用到相关条件时必须提供。 */
export function decide(policy, subject, context = {}, resource) {
    const obligations = policy.obligations ?? [];
    const permission = policy.permission;
    const fail = (status, reason) => ({
        allow: false, status, reason, permission, obligations,
    });
    // 一组主体（如"本人 或 所属组织"）：任一通过即通过，全部原因合并说明
    const subjects = Array.isArray(subject) ? subject : subject ? [subject] : [];
    const usable = subjects.filter((s) => s.kind !== 'anonymous');
    if (policy.transport === 'public')
        return { allow: true, permission, obligations, matched: [] };
    if (!usable.length)
        return fail(401, '未认证：请登录后台或携带有效凭证');
    if (policy.effect === 'deny')
        return fail(403, '策略显式禁止');
    const reasons = [];
    for (const candidate of usable) {
        const transportReason = transportHolds(policy.transport, candidate);
        if (transportReason) {
            reasons.push(transportReason);
            continue;
        }
        if (candidate.mustChangePassword && policy.transport !== 'self') {
            reasons.push('首次登录须先修改密码（我的账户 → 修改我的密码）后再操作');
            continue;
        }
        if (permission && !permissionGranted(candidate.permissions, permission)) {
            reasons.push(`无权限：需要 ${permission}`);
            continue;
        }
        const matched = [];
        let blocked = null;
        for (const condition of policy.conditions ?? []) {
            const reason = conditionHolds(condition, candidate, context, resource);
            if (reason) {
                blocked = reason;
                break;
            }
            matched.push(condition.kind);
        }
        if (blocked) {
            reasons.push(blocked);
            continue;
        }
        return { allow: true, permission, obligations, matched };
    }
    return fail(403, reasons[0] ?? '无权限');
}
/** 策略集版本：内容变即变，供审计标注与缓存失效使用 */
export function policyRevision(policies) {
    const text = Object.keys(policies).sort().map((key) => {
        const p = policies[key];
        return `${key}|${p.transport}|${p.permission ?? ''}|${p.effect ?? 'allow'}|${JSON.stringify(p.conditions ?? [])}|${JSON.stringify(p.obligations ?? [])}`;
    }).join('\n');
    let hash = 5381;
    for (let i = 0; i < text.length; i++)
        hash = ((hash * 33) ^ text.charCodeAt(i)) >>> 0;
    return hash.toString(16).padStart(8, '0');
}
