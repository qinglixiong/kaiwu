/**
 * 安全投影契约测试（S71C：信任模型匹配 + 降级实现优先不裁功能 + 运行环境风险告知，不做安全硬拒绝）。
 * 验证 security-projection.md：本机单机 local-realm + local-policy 一等合法；
 * 共享在线档 server-policy / db-rls-policy；Turso 无 RLS 不报开发者错，
 * 静态直连可运行；无 RLS 仅说明事实，需要行列级隔离由平台选服务端/每用户令牌/BaaS 规则或出告知；
 * 只有离线/无出站才降级本机集合+local-policy+outbox/数据包；凭据暴露不阻断，只生成风险告知。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const doc = readFileSync(join(HERE, '../contracts/security-projection.md'), 'utf8');

const DATA_LOCAL = { level: 'L0-local', rowSecurity: 'none', credentialScope: 'service-only', directFromBrowser: 'local-adapter' };
const DATA_TURSO = { level: 'L0', rowSecurity: 'none', credentialScope: 'db-wide', directFromBrowser: 'readonly-public-only' };
const DATA_RLS = { level: 'L2', rowSecurity: 'native-rls', credentialScope: 'per-user-token', directFromBrowser: 'allowed-with-user-token' };

const TARGET_LOCAL = { kind: 'static-local', trustModel: 'device-owner', supportsPolicies: ['local-policy'] };
const TARGET_STATIC_TURSO = { kind: 'static-remote', trustModel: 'device-owner-degraded', supportsPolicies: ['local-policy'] };
const TARGET_STATIC_RLS = { kind: 'static-rls', trustModel: 'shared', supportsPolicies: ['db-rls-policy', 'token-scope'] };
const TARGET_HOTBOX = { kind: 'server', trustModel: 'shared', supportsPolicies: ['server-policy'], outboundHttp: 'unknown' };

const LOCAL_RBAC_UC = { id: 'pos.checkout', permission: 'pos.checkout', scope: 'role', sharing: 'local', uses: ['store:local', 'policy:store'] };
const SHARED_UC = { id: 'order.refund', permission: 'order.refund', scope: 'tenant', sharing: 'shared', uses: ['store:orders'] };
const PUBLIC_UC = { id: 'catalog.list', permission: null, scope: 'public', sharing: 'shared', uses: ['store:catalog'] };

function generateRiskAdvisory(clientBundle) {
  const advisories = [];
  const rules = [
    [/([A-Za-z0-9_]*TURSO[A-Za-z0-9_]*TOKEN)\s*[:=]\s*['"]?([^\s'",;]+)/i, '库级 Turso token', '全库读写/删表/读全部租户', '数据被改或删除、用户隐私泄露'],
    [/(service_role[^\s'",;=]*)/i, 'service_role 密钥', '绕过 RLS 读写全部数据与 Storage', '数据被改、权限被绕过、用户隐私泄露'],
    [/(SMTP_(?:PASS|PASSWORD|SECRET)[^\s'",;=]*)/i, 'SMTP 密码', '用你的域名发邮件/发短信', '邮件被滥用、账号被投诉封锁'],
    [/(PAYMENT_(?:SECRET|KEY)[^\s'",;=]*)/i, '支付密钥', '调用支付扣款/退款/查单', '费用被盗刷、资金损失'],
    [/(AI_(?:API_)?KEY[^\s'",;=]*)/i, 'AI API Key', '调用 AI 计费接口', '额度被盗刷、费用损失'],
  ];
  for (const [file, content] of Object.entries(clientBundle || {})) {
    const lines = String(content).split('\n');
    for (const [re, label, capability, consequence] of rules) {
      for (let i = 0; i < lines.length; i++) {
        const m = lines[i].match(re);
        if (!m) continue;
        const variable = m[1] || label;
        advisories.push({
          credential: label,
          file,
          variable,
          location: `${file}:${i + 1} (${m[0].slice(0, 40)})`,
          capability,
          consequence,
          advice: '仅限可信环境（本机/内网/私有设备/受控终端）使用，不要发公网或交给不可信用户',
          alternatives: ['加服务端代理/鉴权网关', '换云函数档（服务端持有密钥）', '换 RLS 库（每用户令牌）', '仅公开只读数据'],
        });
      }
    }
  }
  return { blocked: false, advisories };
}

/** 平台处理：返回 直接支持 / 降级实现（默认不裁功能）/ 需更高档位 / 平台缺口：缺降级配方。 */
function resolveProjectionCore({ usecase, target, data, retainedScopeForcesShared = false, uniqueAuthority = true }) {
  if (!uniqueAuthority) return { action: '平台缺口', rule: '平台缺口', reason: '混合多后端无唯一权威' };
  if (target.gap) return { action: '平台缺口', rule: '平台缺口', reason: target.gap };
  const rls = data.rowSecurity === 'native-rls' || data.rowSecurity === 'external-policy';
  if (target.kind === 'static-local') return { action: '直接支持', policy: 'local-policy', rule: 'R2' };
  if (target.kind === 'static-remote') {
    if (rls) return { action: '直接支持', policy: 'db-rls-policy' };
    if (usecase.scope === 'public' && data.directFromBrowser === 'readonly-public-only') return { action: '直接支持', policy: 'token-scope' };
    if (usecase.sharing === 'local') return { action: '直接支持', policy: 'local-policy' };
    if (usecase.offline) return { action: '降级实现', rule: 'R3-offline', policy: 'local-policy', dropped: false, fidelity: '离线/无出站：本机集合 local-collection + local-policy + outbox/数据包交换，功能与页面入口保留' };
    return retainedScopeForcesShared
      ? { action: '需更高档位', rule: 'R3', suggestion: '需要行列级隔离：cloud-function/常驻 + server-policy 或每用户令牌/BaaS 规则（可选，不阻断直连）' }
      : { action: '直接支持', rule: 'R3', policy: 'token-scope', dropped: false, isolationChoice: 'platform-choice-or-advisory', fidelity: '静态直连远程 DB/HTTP API 可运行；无 RLS 仅说明事实；需要行列级隔离选服务端/每用户令牌/BaaS 规则或告知由使用人决定' };
  }
  if (target.kind === 'static-rls') return { action: '直接支持', policy: 'db-rls-policy' };
  if (target.kind === 'server') return { action: '直接支持', policy: 'server-policy' };
  return { action: '平台缺口', rule: '平台缺口' };
}

function resolveProjection({ usecase, target, data, clientBundle = {}, retainedScopeForcesShared = false, uniqueAuthority = true }) {
  const base = resolveProjectionCore({ usecase, target, data, retainedScopeForcesShared, uniqueAuthority });
  const advisory = generateRiskAdvisory(clientBundle);
  return advisory.advisories.length ? { ...base, rule: 'R1-advisory', advisory, blocked: false } : base;
}

function resolveSessionMode({ target, sameOrigin, sessionStore }) {
  if (sessionStore === 'process-memory') return { valid: false, reason: '禁进程内会话' };
  if (target.kind === 'static-local') return { valid: true, mode: 'local-realm-session-record' };
  if (sameOrigin) return { valid: true, mode: 'same-origin-cookie+csrf' };
  if (target.kind === 'static-rls') return { valid: true, mode: 'baas-jwt' };
  return { valid: true, mode: 'bearer-or-jwt-or-external-session-table' };
}

test('契约在位：信任模型匹配、降级实现优先、风险告知、21 格矩阵与旧绝对表述已删除', () => {
  for (const needle of ['信任模型匹配', 'local-realm + local-policy', '一等合法实现', '运行环境风险告知（risk-advisory）', '不阻止构建、不阻止部署、不要求改代码', '风险由使用人判断', '直接支持', '降级实现（默认不裁功能）', '需更高档位', '平台缺口：缺降级配方', '业务语义三问', '数据是否多人共享？', '谁裁决、有没有风险由平台派生并告知', '默认不裁剪任何模块/用例', '页面入口全保留']) {
    assert.ok(doc.includes(needle), `契约缺少 ${needle}`);
  }
  assert.ok(!doc.includes('前端隐藏永远不算安全'), '应删除“前端隐藏永远不算安全”的绝对表述');
  assert.ok(!doc.includes('构建失败让开发'), '不应出现让开发者改的失败口径');
  assert.ok(!doc.includes('唯一硬件红线') && !doc.includes('凭据隔离红线'), '不应再有凭据硬红线');
  assert.ok(!doc.includes('阻断该产物'), '不应因凭据暴露阻断产物');
  const matrix = doc.split('## 四、组合矩阵')[1].split('## 五、')[0];
  const rows = matrix.split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.ok(rows.length >= 16, `组合矩阵应 ≥16 格，当前 ${rows.length}`);
  assert.ok(rows.some((l) => l.includes('纯静态 + 本机账户 RBAC') && l.includes('直接支持') && l.includes('一等合法')));
  assert.ok(rows.some((l) => l.includes('Turso 按用户/角色控权') && l.includes('直接支持（可运行）') && l.includes('无 RLS')));
  assert.ok(doc.includes('tier-independent（要求 outboundHttp）'), '契约应声明外部 HTTP 服务环境无关');
  assert.ok(rows.every((l) => !l.includes('自动裁剪到单机版')), '矩阵判定不应再默认自动裁剪到单机版');
  assert.ok(rows.some((l) => l.includes('热铁盒静态 + 云函数 + Turso') && l.includes('直接支持')));
  assert.ok(rows.some((l) => l.includes('链锁') || l.includes('混合多后端') && l.includes('平台缺口')));
});

test('纯静态本机 + 本机账户 RBAC：直接支持（多操作员/防误操作/本机数据分隔）', () => {
  const r = resolveProjection({ usecase: LOCAL_RBAC_UC, target: TARGET_LOCAL, data: DATA_LOCAL });
  assert.equal(r.action, '直接支持');
  assert.equal(r.policy, 'local-policy');
  assert.equal(r.rule, 'R2');
});

test('纯静态 + Turso 按用户控权（无 RLS）：直接支持可运行；说明无 RLS，按需选隔离方式或告知；仅离线才降级', () => {
  const direct = resolveProjection({ usecase: SHARED_UC, target: TARGET_STATIC_TURSO, data: DATA_TURSO });
  assert.equal(direct.action, '直接支持');
  assert.equal(direct.dropped, false);
  assert.equal(direct.policy, 'token-scope');
  assert.match(direct.fidelity, /直连远程 DB\/HTTP API 可运行/);
  assert.match(direct.fidelity, /无 RLS 仅说明事实/);
  const higher = resolveProjection({ usecase: SHARED_UC, target: TARGET_STATIC_TURSO, data: DATA_TURSO, retainedScopeForcesShared: true });
  assert.equal(higher.action, '需更高档位');
  assert.match(higher.suggestion, /server-policy|每用户令牌|BaaS 规则/);
  const offline = resolveProjection({ usecase: { ...SHARED_UC, offline: true }, target: TARGET_STATIC_TURSO, data: DATA_TURSO });
  assert.equal(offline.action, '降级实现');
  assert.equal(offline.policy, 'local-policy');
  assert.match(offline.fidelity, /outbox|数据包/);
});

test('纯静态 + Turso 公开只读：直接支持（token-scope，仅公开数据）', () => {
  const r = resolveProjection({ usecase: PUBLIC_UC, target: TARGET_STATIC_TURSO, data: DATA_TURSO });
  assert.equal(r.action, '直接支持');
  assert.equal(r.policy, 'token-scope');
});

test('纯静态 + Supabase/PostgREST RLS + 每用户 JWT：直接支持（db-rls-policy）', () => {
  const r = resolveProjection({ usecase: SHARED_UC, target: TARGET_STATIC_RLS, data: DATA_RLS });
  assert.equal(r.action, '直接支持');
  assert.equal(r.policy, 'db-rls-policy');
});

test('热铁盒 + 云函数 + Turso：直接支持（server-policy；出站 HTTP 仍 unknown 前提）', () => {
  const r = resolveProjection({ usecase: SHARED_UC, target: TARGET_HOTBOX, data: { ...DATA_TURSO, credentialScope: 'service-only', directFromBrowser: 'forbidden' } });
  assert.equal(r.action, '直接支持');
  assert.equal(r.policy, 'server-policy');
  assert.equal(TARGET_HOTBOX.outboundHttp, 'unknown');
});

test('热铁盒 KV：直接支持（受限）/ 关系复杂需更高档位；离线/无实现配方才列平台缺口', () => {
  assert.ok(doc.includes('热铁盒静态 + 云函数 + 热铁盒 KV') && doc.includes('直接支持（受限）'));
  assert.ok(doc.includes('平台缺口：缺降级配方'));
  const gap = resolveProjection({ usecase: SHARED_UC, target: { ...TARGET_STATIC_TURSO, gap: 'KV 在 G0 缺降级配方' }, data: DATA_LOCAL });
  assert.equal(gap.action, '平台缺口');
  assert.ok(gap.reason.includes('KV'));
});

test('运行环境风险告知：凭据进入产物不阻断、不失败，但告知具体位置、可做操作、后果与建议', () => {
  const r = resolveProjection({
    usecase: PUBLIC_UC,
    target: TARGET_STATIC_TURSO,
    data: DATA_TURSO,
    clientBundle: {
      'dist/assets/main.js': 'const TURSO_DB_TOKEN=db-wide-secret-token; const SUPABASE_SERVICE_ROLE="service_role-xxx";',
      'dist/config/.env.production': 'SMTP_PASSWORD=abc\nPAYMENT_SECRET=xyz\nAI_API_KEY=sk-123',
    },
  });
  assert.equal(r.blocked, false, '不可因凭据阻断');
  assert.equal(r.action, '直接支持', '仍按技术目标直接支持，不裁剪、不失败');
  const adv = r.advisory.advisories;
  assert.ok(adv.length >= 5, `应生成 ≥5 条告知，实际 ${adv.length}`);
  assert.ok(adv.some((a) => a.credential.includes('Turso') && a.file === 'dist/assets/main.js' && a.location.includes('main.js:1') && a.variable.includes('TURSO')));
  assert.ok(adv.some((a) => a.credential.includes('service_role') && a.capability.includes('绕过 RLS')));
  assert.ok(adv.some((a) => a.credential.includes('支付') && a.consequence.includes('盗刷')));
  for (const a of adv) {
    assert.ok(a.file && a.location && a.capability && a.consequence && a.advice && a.alternatives.length >= 2);
    assert.match(a.advice, /可信环境/);
    assert.ok(a.alternatives.some((x) => x.includes('服务端代理') || x.includes('云函数') || x.includes('RLS')));
  }
  assert.match(doc, /运行环境风险告知/);
  assert.match(doc, /不阻止构建、不阻止部署、不要求改代码/);
  assert.ok(!doc.includes('阻断该产物'));
});

test('会话与授权形态由目标画像生成；混合多后端唯一权威缺失记为平台缺口', () => {
  assert.equal(resolveSessionMode({ target: TARGET_LOCAL, sessionStore: 'indexeddb' }).mode, 'local-realm-session-record');
  assert.equal(resolveSessionMode({ target: TARGET_HOTBOX, sameOrigin: true, sessionStore: 'sql' }).mode, 'same-origin-cookie+csrf');
  assert.equal(resolveSessionMode({ target: TARGET_STATIC_RLS, sessionStore: 'jwt' }).mode, 'baas-jwt');
  assert.equal(resolveSessionMode({ target: TARGET_HOTBOX, sameOrigin: true, sessionStore: 'process-memory' }).valid, false);
  assert.match(doc, /resolvePrincipal|authorize\(principal, action, resource, ctx\)/);
  assert.match(doc, /策略 DSL 一套/);
  const gap = resolveProjection({ usecase: SHARED_UC, target: TARGET_HOTBOX, data: DATA_TURSO, uniqueAuthority: false });
  assert.equal(gap.action, '平台缺口');

  // S71D：安全升级选项 + L2 一等公民 + 本机权限 UX 级
  for (const h of ['L2 一等公民', 'publishable key 可公开', 'service/secret key 绝不进浏览器', '纯静态本机权限是 UX 级', '不冒充分享数据安全', '升级选项', '短时用户令牌', 'OIDC + PKCE', '代理函数', '列加密', 'allowlist', '换 L2 RLS 库']) assert.ok(doc.includes(h), `安全契约缺升级/L2 口径：${h}`);
});
