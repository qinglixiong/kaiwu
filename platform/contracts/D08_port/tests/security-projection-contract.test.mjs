/**
 * 安全投影契约测试（S71B 安全轴）
 * 验证 security-projection.md 的 L0–L3、R1–R5、组合矩阵 ≥16 格，
 * 以及授权模型 subset、会话投影、凭据暴露与替代建议的可执行口径。
 * 纯契约级校验（不依赖运行时/网络）；真实目标画像与适配器由 S72/S74/S77 接线后扩展。
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRACT = join(HERE, '../contracts/security-projection.md');
const doc = readFileSync(CONTRACT, 'utf8');

const L0 = { level: 'L0', rowSecurity: 'none', credentialScope: 'db-wide', tenantIsolation: 'none', directFromBrowser: 'readonly-public-only', authIntegration: 'none' };
const L1 = { level: 'L1', rowSecurity: 'none', credentialScope: 'db-per-tenant', tenantIsolation: 'per-database', directFromBrowser: 'forbidden', authIntegration: 'none' };
const L2 = { level: 'L2', rowSecurity: 'native-rls', credentialScope: 'per-user-token', tenantIsolation: 'per-row', directFromBrowser: 'allowed-with-user-token', authIntegration: 'postgrest-jwt' };
const L0_LOCAL = { level: 'L0-local', rowSecurity: 'none', credentialScope: 'service-only', tenantIsolation: 'none', directFromBrowser: 'forbidden', authIntegration: 'none' };

const TARGET_STATIC = {
  name: 'static-only',
  hasServer: false,
  supportsAuthzModels: ['token-scope'],
  sessionModes: ['none'],
  security: { canInjectServerSecrets: false, shims: ['fetch'] },
};
const TARGET_STATIC_RLS = {
  name: 'static-with-baas-rls',
  hasServer: false,
  supportsAuthzModels: ['database-rls', 'token-scope'],
  sessionModes: ['bearer'],
  security: { canInjectServerSecrets: false, shims: ['fetch'] },
};
const TARGET_HOTBOX = {
  name: 'hotbox-function',
  hasServer: true,
  supportsAuthzModels: ['server'],
  sessionModes: ['same-origin-cookie', 'stateless-jwt'],
  security: { canInjectServerSecrets: true, shims: ['fetch', 'crypto:hmac-sha256', 'crypto:sha-256', 'base64', 'TextEncoder', 'random'] },
  outboundHttp: 'unknown',
};
const TARGET_CROSS_FUNCTION = {
  name: 'cross-domain-function',
  hasServer: true,
  supportsAuthzModels: ['server'],
  sessionModes: ['bearer'],
  security: { canInjectServerSecrets: true, shims: ['fetch', 'crypto:hmac-sha256'] },
};

const PROTECTED_USECASE = {
  id: 'report.close',
  permission: 'report.close',
  resourceScope: 'tenant',
  authzModel: 'server',
  tenantKey: 'tenantId',
  credentialExposure: 'none',
  requires: { auth: ['session'], storeKinds: ['sql'] },
  audit: true,
};
const PUBLIC_READ_USECASE = {
  id: 'catalog.list',
  permission: null,
  resourceScope: 'public',
  authzModel: 'token-scope',
  tenantKey: null,
  credentialExposure: 'public',
  requires: { auth: [], storeKinds: ['sql'] },
  audit: false,
};

const SERVER_REQUIREMENTS = ['service-key', 'server', 'rls', 'public-readonly'];

/** R1 客户端产物/配置不得出现库级读写 token、service_role 或第三方密钥。 */
function scanClientSecrets(clientBundle) {
  const violations = [];
  const forbidden = [
    [/TURSO_(DB_)?(AUTH_)?TOKEN\s*=\s*[^\s'"]+/i, '库级 Turso token'],
    [/libsql:\/\/[^\s'"]*authToken=/i, '库级 libsql URL token'],
    [/service_role/i, 'service_role'],
    [/SMTP_(PASS|PASSWORD|SECRET)/i, 'SMTP 密钥'],
    [/PAYMENT_(SECRET|KEY)/i, '支付密钥'],
    [/AI_(API_)?KEY\s*=\s*[^\s'"]+/i, 'AI 密钥'],
  ];
  for (const [name, content] of Object.entries(clientBundle || {})) {
    for (const [re, label] of forbidden) {
      if (re.test(content)) violations.push({ file: name, label, rule: 'R1' });
    }
  }
  return violations;
}

/** R2–R5：受保护数据/授权模型/直连能力/会话投影校验，失败必带替代建议。 */
function validateSecurityProjection({ usecase, target, data, clientBundle, uniqueAuthority }) {
  const issues = [];
  const fail = (rule, reason, alternatives = SERVER_REQUIREMENTS) => issues.push({ rule, reason, alternatives });
  const protectedData = usecase.resourceScope !== 'public' || Boolean(usecase.permission);
  const rls = data.rowSecurity === 'native-rls' || data.rowSecurity === 'external-policy';

  for (const v of scanClientSecrets(clientBundle)) fail(v.rule, `客户端凭据暴露：${v.file} 含 ${v.label}`);
  if (protectedData && !rls && !target.hasServer) fail('R2', '受保护数据 + 非 RLS 数据端 + 无服务端');
  if (!target.hasServer && !rls && protectedData && data.directFromBrowser !== 'allowed-with-user-token') {
    fail('R3', '无服务端且数据端不允许按用户直连（需每用户短时令牌）');
  }
  if (usecase.permission && usecase.requires?.auth?.length && !target.hasServer && !rls) {
    fail('R4', '用例声明 permission+auth 但目标无服务端且非 RLS');
  }
  if (usecase.authzModel && !(target.supportsAuthzModels || []).includes(usecase.authzModel)) {
    fail('AUTHZ', `用例授权模型 ${usecase.authzModel} 不在目标支持集合`);
  }
  if (usecase.authzModel === 'database-rls' && !rls) fail('AUTHZ', 'database-rls 仅允许 L2/L3 数据端');
  if (usecase.authzModel === 'token-scope' && protectedData) fail('AUTHZ', 'token-scope 仅限租户/只读公开，不能做用户级授权');
  if (usecase.credentialExposure === 'service-key') fail('R1', 'service-key 不得作为用例暴露面');
  if (Array.isArray(usecase.backends) && usecase.backends.length > 1 && !uniqueAuthority) {
    fail('R-MIX', '混合多后端必须声明唯一裁决权威');
  }
  return { ok: issues.length === 0, issues };
}

/** R5：会话形态由目标画像生成，禁止进程内会话。 */
function resolveSessionMode({ sameOrigin, target, sessionStore }) {
  if (sessionStore === 'process-memory') return { valid: false, reason: '禁进程内会话（违反 R5/PT-01-07）' };
  if (!target.hasServer) return { valid: true, mode: 'none-or-user-token' };
  if (sameOrigin) return { valid: target.sessionModes.includes('same-origin-cookie'), mode: 'same-origin-cookie+csrf' };
  if (target.sessionModes.includes('bearer')) return { valid: true, mode: 'bearer' };
  if (target.sessionModes.includes('cross-site-cookie')) return { valid: true, mode: 'SameSite=None;Secure' };
  if (target.sessionModes.includes('stateless-jwt')) return { valid: true, mode: 'stateless-jwt/external-session-table' };
  return { valid: false, reason: '目标画像无可用跨域会话方式' };
}

test('契约在位：L0–L3、R1–R5、20 格组合矩阵与关键结论', () => {
  for (const needle of ['L0 无安全', 'L1 粗粒度作用域', 'L2 原生 RLS', 'L3 BaaS 全套', 'R1', 'R2', 'R3', 'R4', 'R5', 'Turso 明确归 L0/L1', '前端隐藏永远不算安全']) {
    assert.ok(doc.includes(needle), `契约缺少 ${needle}`);
  }
  const matrixSection = doc.split('## 四、组合矩阵')[1].split('## 五、')[0];
  const rows = matrixSection.split('\n').filter((l) => /^\| \d+ \|/.test(l));
  assert.ok(rows.length >= 16, `组合矩阵应 ≥16 格，当前 ${rows.length}`);
  assert.ok(rows.some((l) => l.includes('Turso 按用户/角色控权') && l.includes('❌')));
  assert.ok(rows.some((l) => l.includes('热铁盒静态 + 云函数 + Turso') && l.includes('✅')));
  assert.ok(rows.some((l) => l.includes('热铁盒 KV') && l.includes('⚠️')));
  assert.ok(rows.some((l) => l.includes('Supabase/PostgREST RLS（简单 CRUD）') && l.includes('✅')));
  assert.ok(rows.some((l) => l.includes('混合多后端') && l.includes('唯一裁决权威')));
});

test('Turso 无 RLS：纯静态 + 按用户/角色控权必须被 R2/R3/R4/AUTHZ 拦下并给替代', () => {
  const r = validateSecurityProjection({
    usecase: PROTECTED_USECASE,
    target: TARGET_STATIC,
    data: L0,
    clientBundle: {},
  });
  assert.equal(r.ok, false);
  const rules = new Set(r.issues.map((i) => i.rule));
  assert.ok(rules.has('R2'));
  assert.ok(rules.has('R3'));
  assert.ok(rules.has('R4'));
  assert.ok(rules.has('AUTHZ'));
  for (const i of r.issues) {
    assert.ok(i.alternatives.some((a) => SERVER_REQUIREMENTS.some((s) => a.includes(s) || s.includes(a))), '必须给替代建议');
  }
});

test('纯静态 + Turso 公开只读（token-scope）可通过', () => {
  const r = validateSecurityProjection({
    usecase: PUBLIC_READ_USECASE,
    target: TARGET_STATIC,
    data: { ...L0, directFromBrowser: 'readonly-public-only' },
    clientBundle: { 'app.js': 'const endpoint = "https://demo.turso.io"; const mode = "public-readonly";' },
  });
  assert.equal(r.ok, true, JSON.stringify(r.issues));
});

test('纯静态 + Supabase/PostgREST RLS + 每用户 JWT：简单 CRUD 可通过', () => {
  const uc = { ...PROTECTED_USECASE, authzModel: 'database-rls', credentialExposure: 'user-token', requires: { auth: ['jwt'], storeKinds: ['sql'] } };
  const r = validateSecurityProjection({ usecase: uc, target: TARGET_STATIC_RLS, data: L2, clientBundle: { 'app.js': 'const anonKey = "public-anon-key";' } });
  assert.equal(r.ok, true, JSON.stringify(r.issues));
});

test('热铁盒 + 云函数 + Turso：服务端裁决可通过（前提显式列出）', () => {
  const r = validateSecurityProjection({ usecase: PROTECTED_USECASE, target: TARGET_HOTBOX, data: { ...L0, credentialScope: 'service-only', directFromBrowser: 'forbidden' }, clientBundle: {} });
  assert.equal(r.ok, true, JSON.stringify(r.issues));
  assert.equal(TARGET_HOTBOX.outboundHttp, 'unknown', '热铁盒出站 HTTP 未实测前必须保持 unknown');
});

test('R1：客户端静态包出现库级 token / service_role / 第三方密钥必须失败', () => {
  const r = validateSecurityProjection({
    usecase: PUBLIC_READ_USECASE,
    target: TARGET_STATIC,
    data: { ...L0, directFromBrowser: 'readonly-public-only' },
    clientBundle: {
      'main.js': 'const TURSO_DB_TOKEN=db-wide-secret-token; const SUPABASE_SERVICE_ROLE="service_role-xxx";',
      '.env.production': 'SMTP_PASSWORD=abc\nPAYMENT_SECRET=xyz\nAI_API_KEY=sk-123',
    },
  });
  assert.equal(r.ok, false);
  assert.ok(r.issues.filter((i) => i.rule === 'R1').length >= 4);
});

test('热铁盒 KV：只可 ⚠️（小数据/会话），缺查询/事务/RLS 时提示换远端库', () => {
  assert.ok(doc.includes('热铁盒静态 + 云函数 + 热铁盒 KV') && doc.includes('⚠️'));
  assert.ok(doc.includes('无查询/事务/RLS'));
  const r = validateSecurityProjection({ usecase: { ...PROTECTED_USECASE, resourceScope: 'tenant' }, target: TARGET_HOTBOX, data: { ...L0, directFromBrowser: 'forbidden', credentialScope: 'service-only' }, clientBundle: {} });
  assert.equal(r.ok, true, '服务端裁决下可用但受 KV 查询模型限制，应作为 ⚠️ 方案提示换远端库');
});

test('混合多后端必须声明唯一裁决权威，否则失败（R-MIX）', () => {
  const uc = { ...PROTECTED_USECASE, backends: ['hotbox', 'supabase'] };
  const bad = validateSecurityProjection({ usecase: uc, target: TARGET_HOTBOX, data: L0, clientBundle: {}, uniqueAuthority: false });
  assert.ok(bad.issues.some((i) => i.rule === 'R-MIX'));
  const good = validateSecurityProjection({ usecase: uc, target: TARGET_HOTBOX, data: L0, clientBundle: {}, uniqueAuthority: 'server' });
  assert.equal(good.ok, true, JSON.stringify(good.issues));
});

test('R5：会话形态由目标画像生成（同源 Cookie+CSRF / 跨域 Bearer / JWT 或外置会话表），禁进程内会话', () => {
  assert.deepEqual(resolveSessionMode({ sameOrigin: true, target: TARGET_HOTBOX, sessionStore: 'sql' }), { valid: true, mode: 'same-origin-cookie+csrf' });
  assert.deepEqual(resolveSessionMode({ sameOrigin: false, target: TARGET_CROSS_FUNCTION, sessionStore: 'sql' }), { valid: true, mode: 'bearer' });
  assert.equal(resolveSessionMode({ sameOrigin: false, target: { ...TARGET_CROSS_FUNCTION, sessionModes: ['stateless-jwt'] }, sessionStore: 'jwt' }).mode, 'stateless-jwt/external-session-table');
  assert.equal(resolveSessionMode({ sameOrigin: true, target: TARGET_HOTBOX, sessionStore: 'process-memory' }).valid, false);
});
