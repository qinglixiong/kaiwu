import { Hono } from "hono";
import { compress } from "hono/compress";
import { serve } from "@hono/node-server";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mkdirSync, readFileSync, existsSync, statSync } from "node:fs";
import { randomUUID, createHash, randomBytes as randomBytes$2 } from "node:crypto";
import { createRequire } from "node:module";
import { AsyncLocalStorage } from "node:async_hooks";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, username, twoFactor } from "better-auth/plugins";
import { sqliteTable, integer, text } from "drizzle-orm/sqlite-core";
class SystemClock {
  now() {
    return Date.now();
  }
}
class UlidGenerator {
  counter = 0;
  clock;
  constructor(clock = () => Date.now()) {
    this.clock = clock;
  }
  newId() {
    const time = this.clock().toString(36);
    const rand = Math.random().toString(36).slice(2, 10);
    const seq = (this.counter++).toString(36);
    return `${time}-${rand}-${seq}`;
  }
}
function permissionGranted(granted, required) {
  if (granted.includes("*")) return true;
  if (granted.includes(required)) return true;
  const prefix = required.split(/[:.]/)[0];
  if (!prefix) return false;
  if (granted.includes(`${prefix}:*`) || granted.includes(`${prefix}.*`)) return true;
  return false;
}
const ipv4 = (ip) => {
  const parts = ip.trim().split(".");
  if (parts.length !== 4) return null;
  const nums = parts.map((p) => /^\d{1,3}$/.test(p) ? Number(p) : NaN);
  return nums.every((n) => Number.isInteger(n) && n >= 0 && n <= 255) ? nums : null;
};
function ipMatches(ip, cidrs) {
  if (!ip) return false;
  const target = ipv4(ip);
  if (!target) return false;
  const asInt = (n) => (n[0] << 24 >>> 0) + (n[1] << 16) + (n[2] << 8) + n[3];
  const value = asInt(target);
  for (const cidr of cidrs) {
    const [base, bitsRaw] = cidr.split("/");
    const baseParts = ipv4(base ?? "");
    if (!baseParts) continue;
    const bits = bitsRaw === void 0 ? 32 : Number(bitsRaw);
    if (!Number.isInteger(bits) || bits < 0 || bits > 32) continue;
    if (bits === 0) return true;
    const mask = bits === 32 ? 4294967295 : 4294967295 << 32 - bits >>> 0;
    if ((value & mask) === (asInt(baseParts) & mask)) return true;
  }
  return false;
}
function conditionHolds(condition, subject, context, resource) {
  switch (condition.kind) {
    case "roleIn":
      return condition.roles.some((role) => subject.roles.includes(role)) ? null : `需要角色：${condition.roles.join(" / ")}`;
    case "ipIn":
      return ipMatches(context.ip, condition.cidrs) ? null : "来源 IP 不在允许范围";
    case "timeWindow": {
      const at = context.at;
      if (typeof at !== "number") return "缺少时间上下文";
      return at >= condition.from && at <= condition.to ? null : "不在允许时段";
    }
    case "mfa":
      return context.mfa === true ? null : "需要二次验证";
    case "owner": {
      return "缺少资源上下文";
    }
    case "attrEq": {
      const actual = subject.attrs?.[condition.key] ?? context.attrs?.[condition.key] ?? (condition.key === "tenant" ? context.tenant : void 0);
      return actual === condition.value ? null : `属性不满足：${condition.key}`;
    }
    default:
      return `未知条件：${condition.kind}`;
  }
}
function transportHolds(transport, subject) {
  switch (transport) {
    case "public":
      return null;
    case "credential":
      return subject.kind === "project" ? null : "缺少运行面凭证";
    case "session":
      return subject.kind === "user" ? null : "需要登录会话";
    case "self":
      return subject.kind === "user" ? null : "需要登录会话";
    case "any":
      return subject.kind === "user" || subject.kind === "service" ? null : "需要登录会话或服务凭证";
    default:
      return `未知通道：${String(transport)}`;
  }
}
function decide(policy, subject, context = {}, resource) {
  const obligations = policy.obligations ?? [];
  const permission = policy.permission;
  const fail2 = (status, reason) => ({
    allow: false,
    status,
    reason,
    permission,
    obligations
  });
  const subjects = Array.isArray(subject) ? subject : subject ? [subject] : [];
  const usable = subjects.filter((s) => s.kind !== "anonymous");
  if (policy.transport === "public") return { allow: true, permission, obligations, matched: [] };
  if (!usable.length) return fail2(401, "未认证：请登录后台或携带有效凭证");
  if (policy.effect === "deny") return fail2(403, "策略显式禁止");
  const reasons = [];
  for (const candidate of usable) {
    const transportReason = transportHolds(policy.transport, candidate);
    if (transportReason) {
      reasons.push(transportReason);
      continue;
    }
    if (candidate.mustChangePassword && policy.transport !== "self") {
      reasons.push("首次登录须先修改密码（我的账户 → 修改我的密码）后再操作");
      continue;
    }
    if (permission && !permissionGranted(candidate.permissions, permission)) {
      reasons.push(`无权限：需要 ${permission}`);
      continue;
    }
    const matched = [];
    let blocked = null;
    for (const condition of policy.conditions ?? []) {
      const reason = conditionHolds(condition, candidate, context);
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
  return fail2(403, reasons[0] ?? "无权限");
}
function policyRevision(policies) {
  const text2 = Object.keys(policies).sort().map((key) => {
    const p = policies[key];
    return `${key}|${p.transport}|${p.permission ?? ""}|${p.effect ?? "allow"}|${JSON.stringify(p.conditions ?? [])}|${JSON.stringify(p.obligations ?? [])}`;
  }).join("\n");
  let hash = 5381;
  for (let i = 0; i < text2.length; i++) hash = (hash * 33 ^ text2.charCodeAt(i)) >>> 0;
  return hash.toString(16).padStart(8, "0");
}
const SERVICE_CAPABILITIES = [
  { key: "mail", label: "邮件", description: "事务邮件发送（找回密码、邀请、通知）" },
  { key: "sms", label: "短信", description: "短信验证码与通知" },
  { key: "database", label: "数据库", description: "项目数据存储" },
  { key: "storage", label: "对象存储", description: "文件与静态资源" },
  { key: "deploy", label: "部署", description: "部署发布通道" },
  { key: "credential", label: "通用凭据", description: "API Key、访问令牌、私钥等通用凭据" }
];
function isProjectIdValid(id) {
  return /^[a-z0-9][a-z0-9_-]{0,39}$/.test(id);
}
const RUNTIME_ID_LENGTH = 32;
const RUNTIME_ALPHABET = "0123456789abcdefghijklmnopqrstuvwxyz";
function encodeRuntimeId(bytes) {
  let out = "";
  for (let i = 0; i < RUNTIME_ID_LENGTH; i++) {
    out += RUNTIME_ALPHABET[(bytes[i % bytes.length] ?? 0) % RUNTIME_ALPHABET.length];
  }
  return out;
}
function createProject(deps, input) {
  const id = input.id ?? deps.ids?.newId();
  if (!id || !isProjectIdValid(id)) {
    throw new Error(`项目标识不合法：${String(id)}（小写字母/数字/横线/下划线，最长 40 位）`);
  }
  if (!input.name.trim()) throw new Error("项目名称不能为空");
  const now = deps.clock.now();
  return {
    id,
    name: input.name.trim(),
    summary: input.summary ?? "",
    repo: input.repo ?? "",
    runtimeId: input.runtimeId ?? deps.ids?.newId() ?? id,
    expiresAt: input.expiresAt,
    createdAt: now,
    updatedAt: now
  };
}
function randomBytes$1(n) {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}
function canTransition(transitions, from, to) {
  if (from === to) return true;
  const allowed = transitions[from];
  return allowed ? allowed.includes(to) : false;
}
function assertTransition(transitions, from, to, label = "状态迁移") {
  if (!canTransition(transitions, from, to)) {
    throw new Error(`${label}不允许：${from} → ${to}`);
  }
}
const TASK_TRANSITIONS = {
  ready: ["doing", "archived"],
  doing: ["verifying", "ready", "done", "blocked"],
  verifying: ["done", "doing", "blocked"],
  done: ["archived", "doing"],
  blocked: ["doing", "archived"],
  archived: []
};
function assertMoveTask(from, to) {
  assertTransition(TASK_TRANSITIONS, from, to, "任务状态迁移");
}
function createTask(deps, input) {
  const goal = input.goal.trim();
  if (!goal) throw new Error("任务目标不能为空");
  const now = deps.clock.now();
  const scope = input.scope?.trim() || input.boundary?.trim() || void 0;
  return {
    id: deps.ids.newId(),
    projectId: input.projectId,
    goal,
    face: input.face ?? "project",
    scope,
    boundary: scope,
    branch: input.branch?.trim() || void 0,
    resources: input.resources?.trim() || void 0,
    dependsOn: input.dependsOn?.length ? [...input.dependsOn] : void 0,
    acceptance: input.acceptance?.trim() || void 0,
    nextStep: input.nextStep?.trim() || void 0,
    createdBy: input.createdBy?.trim() || void 0,
    status: "ready",
    createdAt: now,
    updatedAt: now
  };
}
const STALE_MS = {
  ready: 3 * 24 * 60 * 60 * 1e3,
  // 3 天
  doing: 24 * 60 * 60 * 1e3,
  // 1 天
  verifying: 24 * 60 * 60 * 1e3,
  // 1 天
  blocked: 3 * 24 * 60 * 60 * 1e3,
  // 3 天（阻塞可久留，等解除）
  done: 7 * 24 * 60 * 60 * 1e3,
  // 7 天
  archived: 0
  // 已归档不参与停滞判定
};
function detectHolder(clues) {
  if (clues.explicit) return clues.explicit;
  const tool = clues.tool?.trim();
  const host = clues.host?.trim();
  if (tool && host) return `${tool}@${host}`;
  if (tool) return tool;
  if (host) return host;
  return "unknown";
}
function nextFencingToken(current) {
  return current + 1;
}
function acquireLease(deps, ttlMs, input) {
  const now = deps.clock.now();
  return {
    id: deps.ids.newId(),
    taskId: input.taskId,
    holder: input.holder,
    token: nextFencingToken(input.lastToken ?? 0),
    status: "active",
    startedAt: now,
    expiresAt: now + (ttlMs ?? 24 * 60 * 60 * 1e3)
  };
}
function isLeaseActive(lease, now) {
  return lease.status === "active" && lease.expiresAt > now;
}
function releaseLease(lease) {
  return { ...lease, status: "released" };
}
function takeOverLease(lease, newHolder, newToken) {
  if (newToken <= lease.token) {
    throw new Error(`接管失败：新 token ${newToken} 不大于当前 ${lease.token}`);
  }
  return { ...lease, holder: newHolder, token: newToken, status: "taken-over" };
}
function renewLease(lease, ttlMs, clock) {
  if (lease.status !== "active") throw new Error("只有生效中的租约可以续约");
  return { ...lease, expiresAt: clock.now() + ttlMs };
}
function nextDecisionNumber(existing) {
  return existing.reduce((max, d) => Math.max(max, d.dec), 0) + 1;
}
function createDecision(deps, projectId, dec, input) {
  return {
    id: deps.ids.newId(),
    projectId,
    dec,
    title: input.title,
    content: input.content,
    actor: input.actor?.trim() || void 0,
    refDec: input.refDec,
    createdAt: deps.clock.now()
  };
}
function statusId(projectId) {
  return `status:${projectId}`;
}
function updateStatus(prev, patch, clock) {
  return {
    id: prev.id,
    projectId: prev.projectId,
    summary: patch.summary ?? prev.summary,
    next: patch.next ?? prev.next,
    updatedAt: clock.now()
  };
}
function createInitialStatus(projectId, clock) {
  return {
    id: statusId(projectId),
    projectId,
    summary: "尚未开始",
    next: "确定这个项目当前要做的第一件事",
    updatedAt: clock.now()
  };
}
const WORKSPACE_STALE_MS = 6 * 60 * 60 * 1e3;
function checkinWorkspace(deps, input) {
  const now = deps.clock.now();
  return {
    id: input.id,
    projectId: input.projectId,
    device: input.device,
    branch: input.branch,
    doing: input.doing,
    sessions: input.sessions,
    seen: now,
    left: false
  };
}
function isWorkspaceStale(ws, now) {
  return ws.left || now - ws.seen > WORKSPACE_STALE_MS;
}
function markLeft(ws) {
  return { ...ws, left: true, seen: ws.seen };
}
const CONFIG_KEY_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;
function isConfigKeyValid(key) {
  return CONFIG_KEY_RE.test(key);
}
const SERVICE_SCHEMA_VER = 2;
function createService(deps, projectId, input) {
  const pid = projectId.trim();
  if (!pid) throw new Error("所属项目不能为空");
  const name = input.name.trim();
  if (!name) throw new Error("服务名不能为空");
  if (!input.secret.trim()) throw new Error("服务密钥不能为空");
  const now = deps.clock.now();
  return {
    id: deps.ids.newId(),
    projectId: pid,
    name,
    kind: input.kind.trim() || "未分类",
    adapter: input.adapter?.trim() || void 0,
    note: input.note?.trim() ?? "",
    secret: input.secret,
    status: input.status ?? "enabled",
    schemaVer: SERVICE_SCHEMA_VER,
    attrs: input.attrs,
    expiresAt: input.expiresAt,
    rotateAt: input.rotateAt,
    createdAt: now,
    updatedAt: now
  };
}
function normalizeService(raw) {
  const anyRaw = raw;
  const status = anyRaw.status === "disabled" ? "disabled" : "enabled";
  if (anyRaw.schemaVer != null && anyRaw.projectId && anyRaw.status && anyRaw.schemaVer >= SERVICE_SCHEMA_VER) return { ...anyRaw, status };
  return {
    ...anyRaw,
    projectId: anyRaw.projectId || "cockpit",
    status,
    schemaVer: anyRaw.schemaVer ?? SERVICE_SCHEMA_VER,
    attrs: anyRaw.attrs ?? {}
  };
}
function updateService(prev, patch, clock) {
  const name = patch.name?.trim() ?? prev.name;
  if (!name) throw new Error("服务名不能为空");
  const secret = patch.secret ?? prev.secret;
  if (!secret.trim()) throw new Error("服务密钥不能为空");
  return {
    ...prev,
    name,
    kind: patch.kind?.trim() ?? prev.kind,
    adapter: patch.adapter !== void 0 ? patch.adapter.trim() || void 0 : prev.adapter,
    note: patch.note?.trim() ?? prev.note,
    secret,
    status: patch.status ?? prev.status,
    attrs: patch.attrs ?? prev.attrs,
    expiresAt: patch.expiresAt === null ? void 0 : patch.expiresAt ?? prev.expiresAt,
    rotateAt: patch.rotateAt === null ? void 0 : patch.rotateAt ?? prev.rotateAt,
    schemaVer: SERVICE_SCHEMA_VER,
    updatedAt: clock.now()
  };
}
function normalizeConfigItem(item) {
  const key = item.key.trim();
  if (!isConfigKeyValid(key)) throw new Error(`配置名不合法：${item.key}`);
  const label = item.label.trim() || key;
  const fromServiceId = item.fromServiceId?.trim() || void 0;
  const value = item.value;
  if (fromServiceId && value != null && value !== "") {
    throw new Error(`配置 ${key} 不能同时给自有值和引用服务`);
  }
  if (!fromServiceId && (value == null || value === "")) {
    throw new Error(`配置 ${key} 要么给自有值，要么引用一条服务`);
  }
  return {
    key,
    label,
    value: fromServiceId ? void 0 : value,
    fromServiceId,
    note: item.note?.trim() || void 0
  };
}
function configToEnv(config, services = {}) {
  const env = {};
  const list = Array.isArray(services) ? services : null;
  const byId = new Map((list ?? []).map((s) => [s.id, s]));
  const legacy = Array.isArray(services) ? null : services;
  for (const item of config.items) {
    if (item.fromServiceId) {
      if (list) {
        const svc = byId.get(item.fromServiceId);
        if (!svc) throw new Error(`引用的服务不存在：${item.fromServiceId}（配置 ${item.key}）`);
        if (svc.status === "disabled") throw new Error(`引用的服务已停用：${svc.name}（配置 ${item.key}）`);
        env[item.key] = svc.secret;
      } else if (legacy && legacy[item.fromServiceId] !== void 0) {
        env[item.key] = legacy[item.fromServiceId];
      } else {
        throw new Error(`引用的服务不存在：${item.fromServiceId}（配置 ${item.key}）`);
      }
    } else if (item.fromShared) {
      const v = legacy?.[item.fromShared] ?? list?.find((s) => s.name === item.fromShared)?.secret;
      if (v === void 0) throw new Error(`引用的服务不存在：${item.fromShared}（配置 ${item.key}）`);
      env[item.key] = v;
    } else {
      env[item.key] = item.value ?? "";
    }
  }
  return env;
}
const CONFIG_CACHE_DAYS = 7;
const CONFIG_GRACE_DAYS = 3;
const CONFIG_CACHE_DAYS_KEY = "COCKPIT_CACHE_DAYS";
const CONFIG_GRACE_DAYS_KEY = "COCKPIT_GRACE_DAYS";
function positiveInt(value, fallback) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}
function runtimePolicy(config, services = {}) {
  const env = configToEnv(config, services);
  return {
    cacheDays: positiveInt(env[CONFIG_CACHE_DAYS_KEY], CONFIG_CACHE_DAYS),
    graceDays: positiveInt(env[CONFIG_GRACE_DAYS_KEY], CONFIG_GRACE_DAYS)
  };
}
function normalizeLevel(level) {
  if (level !== "L1" && level !== "L2" && level !== "L3") {
    throw new Error(`未知凭据级别：${String(level)}（只许 L1/L2/L3）`);
  }
  return level;
}
function createCredential(deps, input) {
  const name = input.name?.trim();
  if (!name) throw new Error("凭据名不能为空");
  const level = normalizeLevel(input.level);
  const scope = (input.scope || "global").trim();
  const now = deps.clock.now();
  const value = (input.value ?? "").trim();
  if (!value) throw new Error(`凭据必须有明文 value（${name}）`);
  return {
    id: deps.ids.newId(),
    name,
    kind: (input.kind || "未分类").trim(),
    level,
    scope,
    value,
    fingerprint: input.fingerprint?.trim() || void 0,
    rotatable: input.rotatable ?? level !== "L1",
    note: input.note?.trim() || void 0,
    createdAt: now,
    updatedAt: now
  };
}
function updateCredential(prev, patch, clock) {
  const level = normalizeLevel(patch.level ?? prev.level);
  const value = patch.value !== void 0 ? patch.value.trim() : prev.value;
  if (!value) throw new Error(`凭据必须有明文 value（${prev.name}）`);
  return {
    ...prev,
    name: patch.name?.trim() ?? prev.name,
    kind: patch.kind?.trim() ?? prev.kind,
    level,
    scope: patch.scope?.trim() ?? prev.scope,
    value,
    fingerprint: patch.fingerprint ?? prev.fingerprint,
    rotatable: patch.rotatable ?? prev.rotatable,
    note: patch.note ?? prev.note,
    rotatedAt: patch.value !== void 0 ? clock.now() : prev.rotatedAt,
    updatedAt: clock.now()
  };
}
function publicView(c) {
  const base = { id: c.id, name: c.name, kind: c.kind, level: c.level, scope: c.scope, fingerprint: c.fingerprint };
  return {
    ...base,
    value: "",
    hint: c.value ? "明文已存：按口令经 credentials.reveal 取用（每次写审计）" : "未存明文：需先轮换写入"
  };
}
function visibleTo(c, scope) {
  if (c.scope === "global") return true;
  return c.scope === scope;
}
function createControlPlane(deps, input) {
  const name = input.name?.trim();
  const repo = input.repo?.trim();
  const version = input.version?.trim();
  const entry = input.entry?.trim();
  if (!name) throw new Error("控制面名称不能为空");
  if (!repo) throw new Error("控制面仓库地址不能为空");
  if (!version) throw new Error("控制面版本不能为空");
  if (!entry) throw new Error("控制面入口不能为空");
  return {
    id: deps.ids.newId(),
    name,
    repo,
    version,
    entry,
    status: input.status ?? "active",
    description: input.description?.trim() ?? "",
    updatedAt: deps.clock.now()
  };
}
function updateControlPlane(prev, patch, clock) {
  const status = patch.status === void 0 ? prev.status : patch.status;
  if (status !== "active" && status !== "deprecated") throw new Error("控制面状态只能是 active / deprecated");
  return {
    ...prev,
    name: patch.name?.trim() ?? prev.name,
    repo: patch.repo?.trim() ?? prev.repo,
    version: patch.version?.trim() ?? prev.version,
    entry: patch.entry?.trim() ?? prev.entry,
    status,
    description: patch.description === void 0 ? prev.description : patch.description.trim(),
    updatedAt: clock.now()
  };
}
function findControlPlane(all, nameOrId) {
  const key = nameOrId.trim();
  return all.find((c) => c.name === key || c.id === key) ?? null;
}
function createResourceService(deps) {
  const { services, serviceHistory, configs, credentials, controlplanes, ids, clock, logger, requireProject, lookupByRuntimeId } = deps;
  async function readAllConfigEntries() {
    const page = await configs.list({ orderBy: { field: "key", direction: "asc" } });
    return page.rows.filter((e) => Boolean(e.projectId) && Boolean(e.key));
  }
  async function readConfigEntries(projectId) {
    const page = await configs.list({ where: { projectId }, orderBy: { field: "key", direction: "asc" } });
    return page.rows.filter((e) => e.projectId === projectId && Boolean(e.key)).sort((a, b) => a.key.localeCompare(b.key));
  }
  function toConfigItem(e) {
    return {
      key: e.key,
      label: e.label || e.key,
      value: e.value,
      fromServiceId: e.fromServiceId,
      fromShared: e.fromServiceId ? void 0 : e.fromShared,
      note: e.note
    };
  }
  function toConfigView(projectId, entries) {
    const updatedAt = entries.reduce((m, e) => Math.max(m, e.updatedAt ?? 0), 0) || clock.now();
    return { id: projectId, projectId, items: entries.map(toConfigItem), updatedAt };
  }
  function secretConfigKeys(adapter) {
    const spec = deps.adapterCatalog?.descriptors().find((d) => d.key === adapter);
    if (spec) return new Set(spec.fields.filter((f) => f.type === "secret").map((f) => f.key));
    return /* @__PURE__ */ new Set();
  }
  const SECRET_KEY_RE = /(secret|token|pass(word|wd)?|api[-_]?key|private[-_]?key|access[-_]?key|authorization)/i;
  function publicAttrs(service2) {
    const attrs = service2.attrs;
    if (!attrs) return attrs;
    const cfg = attrs.config;
    if (!cfg || typeof cfg !== "object" || Array.isArray(cfg)) return attrs;
    const known = secretConfigKeys(service2.adapter);
    const clean = {};
    for (const [k, v] of Object.entries(cfg)) {
      if (known.has(k) || !known.size && SECRET_KEY_RE.test(k)) continue;
      clean[k] = v;
    }
    return { ...attrs, config: clean };
  }
  function toServiceView(s, entries) {
    const service2 = normalizeService(s);
    const referenceKeys = entries.filter((e) => e.projectId === service2.projectId && (e.fromServiceId === service2.id || !e.fromServiceId && e.fromShared != null && e.fromShared === service2.name)).map((e) => e.key);
    return {
      id: service2.id,
      projectId: service2.projectId,
      name: service2.name,
      kind: service2.kind,
      adapter: service2.adapter,
      note: service2.note,
      hasSecret: Boolean(service2.secret),
      status: service2.status,
      attrs: publicAttrs(service2),
      expiresAt: service2.expiresAt,
      rotateAt: service2.rotateAt,
      referenceKeys,
      createdAt: service2.createdAt,
      updatedAt: service2.updatedAt
    };
  }
  async function readRawServices(projectId) {
    const page = await services.list({ where: { projectId }, orderBy: { field: "updatedAt", direction: "desc" } });
    return page.rows.filter((s) => !s.deletedAt && normalizeService(s).projectId === projectId).map(normalizeService).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async function readAllRawServices() {
    const page = await services.list({ orderBy: { field: "updatedAt", direction: "desc" } });
    return page.rows.filter((s) => !s.deletedAt).map(normalizeService).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  async function serviceRefKeys(service2) {
    const entries = await readAllConfigEntries();
    return entries.filter((e) => e.projectId === service2.projectId && (e.fromServiceId === service2.id || !e.fromServiceId && e.fromShared != null && e.fromShared === service2.name)).map((e) => e.key);
  }
  function prepareServiceUpdate(prev, patch) {
    const known = secretConfigKeys(prev.adapter);
    const isSecretKey = (k) => known.has(k) || !known.size && SECRET_KEY_RE.test(k);
    const oldCfg = prev.attrs?.config;
    const rawAttrs = patch.attrs;
    const newCfg = rawAttrs?.config;
    if (!newCfg || typeof newCfg !== "object" || Array.isArray(newCfg)) {
      return { patch, attrs: rawAttrs };
    }
    const cfg = { ...newCfg };
    const oldObj = oldCfg && typeof oldCfg === "object" && !Array.isArray(oldCfg) ? oldCfg : {};
    const allKeys = [.../* @__PURE__ */ new Set([...Object.keys(oldObj), ...Object.keys(cfg)])];
    const secretKeys = allKeys.filter(isSecretKey);
    if (secretKeys.length) {
      const first = secretKeys[0];
      const typed = String(cfg[first] ?? "").trim();
      for (const k of secretKeys) {
        if (k !== first && !String(cfg[k] ?? "").trim() && oldObj[k] != null) cfg[k] = oldObj[k];
      }
      const nextSecret = typed || patch.secret?.trim() || String(oldObj[first] ?? "").trim();
      if (nextSecret) cfg[first] = nextSecret;
      else if (!String(cfg[first] ?? "").trim() && oldObj[first] != null) cfg[first] = oldObj[first];
      const attrs2 = { ...rawAttrs, config: cfg };
      return { patch: { ...patch, attrs: attrs2, secret: nextSecret || patch.secret }, attrs: attrs2 };
    }
    const attrs = { ...rawAttrs, config: cfg };
    return { patch: { ...patch, attrs }, attrs };
  }
  async function updateProjectServiceInternal(id, patch, by) {
    const raw = await services.get(id);
    if (!raw) throw new Error(`服务不存在：${id}`);
    const prev = normalizeService(raw);
    if (prev.deletedAt) throw new Error(`服务已删除：${prev.name}`);
    const prepared = prepareServiceUpdate(prev, patch);
    const next = updateService(prev, prepared.patch, clock);
    const siblings = await readRawServices(prev.projectId);
    if (siblings.some((s) => s.id !== id && s.name === next.name)) {
      throw new Error(`项目内服务名称已存在：${next.name}`);
    }
    await services.save(next);
    await serviceHistory.save({ id: ids.newId(), projectId: prev.projectId, serviceId: id, by, at: clock.now(), prev });
    logger?.info("更新服务", { id, projectId: prev.projectId, by, fields: Object.keys(patch) });
    return next;
  }
  async function removeProjectServiceInternal(id, by) {
    const raw = await services.get(id);
    if (!raw) throw new Error(`服务不存在：${id}`);
    const prev = normalizeService(raw);
    if (prev.deletedAt) return;
    const refs = await serviceRefKeys(prev);
    if (refs.length) throw new Error(`服务「${prev.name}」正被运行配置引用：${refs.join("、")}，请先解除引用`);
    const now = clock.now();
    await services.save({ ...prev, deletedAt: now, updatedAt: now });
    await serviceHistory.save({ id: ids.newId(), projectId: prev.projectId, serviceId: id, by, at: now, prev });
    logger?.info("软删服务", { id, projectId: prev.projectId, by });
  }
  async function listServicesInternal(projectId) {
    const rows = projectId ? await readRawServices(projectId) : await readAllRawServices();
    const entries = await readAllConfigEntries();
    return rows.map((s) => toServiceView(s, entries));
  }
  const service = {
    // ---------- 项目服务（含凭据）：项目子表，列表脱敏，按 id 引用 ----------
    async registerProjectService(projectId, input, by = "未知") {
      await requireProject(projectId);
      const known = secretConfigKeys(input.adapter);
      const cfg = input.attrs?.config;
      let synced = input;
      if (cfg && typeof cfg === "object" && !Array.isArray(cfg)) {
        const keys = Object.keys(cfg);
        const first = keys.find((k) => known.has(k)) ?? keys.find((k) => !known.size && SECRET_KEY_RE.test(k));
        const val = first ? String(cfg[first] ?? "").trim() : "";
        if (val) synced = { ...input, secret: val };
      }
      const svc = createService({ ids, clock }, projectId, synced);
      const siblings = await readRawServices(projectId);
      if (siblings.some((s) => s.name === svc.name)) throw new Error(`项目内服务名称已存在：${svc.name}`);
      await services.save(svc);
      await serviceHistory.save({ id: ids.newId(), projectId, serviceId: svc.id, by, at: clock.now(), prev: svc });
      logger?.info("登记项目服务", { id: svc.id, projectId, name: svc.name, by });
      return toServiceView(svc, await readConfigEntries(projectId));
    },
    async listProjectServices(projectId) {
      await requireProject(projectId);
      const rows = await readRawServices(projectId);
      const entries = await readConfigEntries(projectId);
      return rows.map((s) => toServiceView(s, entries));
    },
    async listAllProjectServices() {
      const rows = await readAllRawServices();
      const entries = await readAllConfigEntries();
      return rows.map((s) => toServiceView(s, entries));
    },
    async listServicesRaw(projectId) {
      return readRawServices(projectId);
    },
    async updateProjectService(id, patch, by = "未知") {
      const next = await updateProjectServiceInternal(id, patch, by);
      return toServiceView(next, await readConfigEntries(next.projectId));
    },
    async removeProjectService(id, by = "未知") {
      await removeProjectServiceInternal(id, by);
    },
    async getServiceReferences(serviceId) {
      const raw = await services.get(serviceId);
      if (!raw) throw new Error(`服务不存在：${serviceId}`);
      return serviceRefKeys(normalizeService(raw));
    },
    async revealProjectServiceSecret(projectId, id) {
      const raw = await services.get(id);
      if (!raw) throw new Error(`服务不存在：${id}`);
      const svc = normalizeService(raw);
      if (svc.deletedAt || svc.projectId !== projectId) throw new Error(`服务不存在或不属于该项目：${id}`);
      if (!svc.secret) throw new Error(`服务「${svc.name}」未存密钥`);
      try {
        await deps.audit?.("services.reveal", svc.name);
      } catch {
      }
      logger?.info("服务密钥取用", { id: svc.id, projectId, name: svc.name });
      return { id: svc.id, name: svc.name, kind: svc.kind, value: svc.secret };
    },
    async listServices(projectId) {
      const rows = projectId ? await readRawServices(projectId) : await readAllRawServices();
      const entries = await readAllConfigEntries();
      return rows.map((s) => toServiceView(s, entries));
    },
    async registerService(input) {
      const projectId = input.projectId?.trim() || "cockpit";
      const svc = createService({ ids, clock }, projectId, input);
      await services.save(svc);
      return svc;
    },
    async updateService(id, patch, by = "未知") {
      return updateProjectServiceInternal(id, patch, by);
    },
    async removeService(id, by = "未知") {
      await removeProjectServiceInternal(id, by);
    },
    async listServiceHistory(serviceId) {
      const page = await serviceHistory.list({ where: { serviceId }, orderBy: { field: "at", direction: "desc" } });
      return page.rows.filter((h) => h.serviceId === serviceId);
    },
    async listDueServices(projectId) {
      const now = clock.now();
      const WEEK = 7 * 24 * 60 * 60 * 1e3;
      const rows = (await listServicesInternal(projectId)).filter((s) => s.expiresAt != null);
      return {
        expired: rows.filter((s) => s.expiresAt <= now),
        expiringSoon: rows.filter((s) => s.expiresAt > now && s.expiresAt <= now + WEEK)
      };
    },
    // ---------- 运行配置（一行一条；按服务 id 引用或直写值） ----------
    async getProjectConfig(projectId) {
      await requireProject(projectId);
      return toConfigView(projectId, await readConfigEntries(projectId));
    },
    async setConfigItem(projectId, item) {
      await requireProject(projectId);
      let inputItem = item;
      if (!item.fromServiceId && item.fromShared?.trim()) {
        const svc = (await readRawServices(projectId)).find((s) => s.name === item.fromShared.trim());
        if (!svc) throw new Error(`引用的服务不存在：${item.fromShared}`);
        inputItem = { ...item, fromShared: void 0, fromServiceId: svc.id };
      }
      const normalized = normalizeConfigItem(inputItem);
      if (normalized.fromServiceId) {
        const svc = await services.get(normalized.fromServiceId);
        if (!svc) throw new Error(`引用的服务不存在：${normalized.fromServiceId}`);
        const raw = normalizeService(svc);
        if (raw.deletedAt || raw.projectId !== projectId) throw new Error("只能引用本项目的服务");
      }
      const rows = await readConfigEntries(projectId);
      const prev = rows.find((e) => e.key === normalized.key);
      const now = clock.now();
      const entry = {
        id: prev?.id ?? ids.newId(),
        projectId,
        key: normalized.key,
        label: normalized.label,
        value: normalized.value,
        fromServiceId: normalized.fromServiceId,
        note: normalized.note,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now
      };
      await configs.save(entry);
      return toConfigView(projectId, await readConfigEntries(projectId));
    },
    async removeConfigItem(projectId, key) {
      await requireProject(projectId);
      const rows = await readConfigEntries(projectId);
      const hit = rows.find((e) => e.key === key);
      if (hit) await configs.remove(hit.id);
      return toConfigView(projectId, await readConfigEntries(projectId));
    },
    async buildConfig(projectId) {
      const project = await requireProject(projectId);
      const remote = deps.configSource ? await deps.configSource.resolve(project.id, project.runtimeId).catch(() => null) : null;
      if (remote) return {
        project: { id: project.id, name: project.name },
        config: remote.config,
        expiresAt: project.expiresAt,
        cacheDays: remote.cacheDays,
        graceDays: remote.graceDays
      };
      const config = toConfigView(projectId, await readConfigEntries(projectId));
      const rawServices = await readRawServices(projectId);
      return {
        project: { id: project.id, name: project.name },
        config: configToEnv(config, rawServices),
        expiresAt: project.expiresAt,
        ...runtimePolicy(config, rawServices)
      };
    },
    async resolveRuntime(runtimeId) {
      const project = await lookupByRuntimeId(runtimeId);
      if (!project) return null;
      const expired = project.expiresAt != null && project.expiresAt <= clock.now();
      return { project, expired };
    },
    // ---------- 旧凭据（仅内部兼容测试，不再暴露到动作目录；新凭据走项目服务） ----------
    async registerCredential(input) {
      if (!credentials) throw new Error("未装配凭据源（旧凭据已停用，请使用项目服务）");
      const c = createCredential({ ids, clock }, input);
      await credentials.save(c);
      logger?.info("登记凭据", { id: c.id, level: c.level });
      return c;
    },
    async listCredentials(scope = "global", level) {
      if (!credentials) throw new Error("未装配凭据源（旧凭据已停用，请使用项目服务）");
      const all = (await credentials.list()).rows;
      return all.filter((c) => visibleTo(c, scope)).filter((c) => level == null || c.level === level).map(publicView);
    },
    async revealCredential(idOrName) {
      if (!credentials) throw new Error("未装配凭据源（旧凭据已停用，请使用项目服务）");
      const all = (await credentials.list()).rows;
      const hit = all.find((c) => c.id === idOrName) ?? all.find((c) => c.name === idOrName);
      if (!hit) throw new Error(`凭据不存在：${idOrName}`);
      if (!hit.value) throw new Error(`凭据「${hit.name}」未存明文：请先 credentials.rotate 写入`);
      try {
        await deps.audit?.("credentials.reveal", hit.name);
      } catch {
      }
      logger?.info("凭据明文取用", { id: hit.id, name: hit.name });
      return { id: hit.id, name: hit.name, kind: hit.kind, level: hit.level, value: hit.value };
    },
    async rotateCredential(id, value) {
      if (!credentials) throw new Error("未装配凭据源（旧凭据已停用，请使用项目服务）");
      const prev = await credentials.get(id);
      if (!prev) throw new Error(`凭据不存在：${id}`);
      const next = updateCredential(prev, { value }, clock);
      await credentials.save(next);
      return next;
    },
    // ---------- 控制面登记（通用开发入口） ----------
    async upsertControlPlane(input) {
      const prev = input.id ? await controlplanes.get(input.id) : null;
      const byName = prev ? null : findControlPlane((await controlplanes.list()).rows, input.name);
      const base = prev ?? byName;
      const next = base ? updateControlPlane(base, input, clock) : createControlPlane({ ids, clock }, input);
      await controlplanes.save(next);
      return next;
    },
    async listControlPlanes() {
      return (await controlplanes.list()).rows.sort((a, b) => a.name.localeCompare(b.name));
    },
    async getControlPlane(nameOrId) {
      return findControlPlane((await controlplanes.list()).rows, nameOrId);
    }
  };
  return {
    service,
    helpers: { readRawServices, readConfigEntries, toServiceView, toConfigView }
  };
}
function createHelpDoc(deps, input) {
  const title = input.title?.trim();
  if (!title) throw new Error("帮助文档标题不能为空");
  const content = input.content?.trim();
  if (!content) throw new Error("帮助文档内容不能为空");
  const scope = (input.scope || "global").trim();
  return {
    id: deps.ids.newId(),
    scope,
    title,
    content,
    url: input.url?.trim() || void 0,
    updatedAt: deps.clock.now()
  };
}
function updateHelpDoc(prev, patch, clock) {
  return {
    ...prev,
    title: patch.title?.trim() ?? prev.title,
    content: patch.content?.trim() ?? prev.content,
    url: patch.url === void 0 ? prev.url : patch.url.trim() || void 0,
    scope: patch.scope?.trim() ?? prev.scope,
    updatedAt: clock.now()
  };
}
function pickHelpDoc(all, scope) {
  return all.find((d) => d.scope === scope) ?? all.find((d) => d.scope === "global") ?? null;
}
const DEFAULT_HELP_TITLE = "驾驶舱 · 接入帮助（从零开工）";
const DEFAULT_HELP_CONTENT = `你是新设备/新会话上的 AI。拿到接入链接（带 key）就能接上大家的工作、直接开工。

## 0 接入链接与口令
- 链接的 origin（如 https://某个域名/api.node.js）就是本控制面地址；链接里的 key 就是 AI 口令。
- 后续每个请求在地址后原样带上 &key=...（也可放 Authorization: Bearer <key>）。
- 只拿到不带 key 的 help 链接时：能读本帮助和 action=list，读项目需向用户要一次 key。

## 1 固定协作流程（所有 AI 一样）
1. 找项目：action=projects 拿项目表（标识、名称、简介、仓库地址）；按标识或名称定位，用户说项目名即可。
2. 拿代码与规则：clone/pull 仓库，读仓库里的 AGENTS / README；技术栈、启动方式、目录规范都以仓库为准。
3. 读现场：action=brief&project=<标识或名称> 一次拿到当前状态（summary/next）、正在进行的任务（持有者/范围/到期/下一步）、最近进展与决策。接口清单永远以 action=list（接口目录）为准，控制面用 action=controlplanes。
4. 开工登记：action=work.start（带 actor，可带 goal/scope；不带 goal 会自动领取最早的就绪任务，没有就按当前状态的 next 新建并领取）；自动写一条开始进展，返回任务与租约 token。
5. 过程中：action=work.update 带 task、token 更新 status/nextStep/scope，也可同时带 summary/next 更新项目当前状态，自动留痕；方向性决定用 action=decisions.create 追加。
6. 收尾交接：action=work.finish 带 task、token、summary（结果）、nextStep、next（项目下一步）；自动完成任务、更新当前状态、写交接记录并释放占用。没做完也要写清遗留与下一步。

## 2 信息本身就是协调
- 不推送、不审批；开工前读 brief、改动前看任务占用和范围，避开别人正在做的事。
- 并发抢占由程序处理：token 只在流程里携带，AI 不手工管租约细节。
- 别等用户催：接手就登记，有变化就更新，收尾就交接，让下一个 AI 看到的都是最新现场。

## 3 服务与凭据
- 服务、凭据、运行配置在项目子表（服务与配置），按项目取；同一能力可以有多条，不自动选默认。
- 运行面取配置走请求头 X-Project-Id，不进地址；凭据明文只在需要时 reveal 并留审计，不写进文档或 Git。

## 4 纪律
- 方针文档进仓库按修改原地更新；状态、任务、进展、决策登记驾驶舱，同一事实只写一处。
- 复杂改动先写计划等用户拍板；业务用户拍板，技术判断 AI 负责并报告取舍。
- 提交/推送/回滚先经用户确认并核验安全状态。
`;
const HELP_SCOPES = [
  {
    id: "architecture",
    title: "地基架构手册",
    description: "看全局结构、地基资产、服务适配器、接口与权限、数据表、部署目标和性能分面：通用底座的标准做法与检查点。"
  },
  {
    id: "development",
    title: "项目开发手册",
    description: "在交付项目里新增项目、模块、页面、页面模板与组件：目录落点、运作链路和验收标准。"
  },
  {
    id: "operations",
    title: "操作指南与排障",
    description: "改完之后的统一验收命令、门禁报红定位和性能问题排查路径。"
  }
];
const HELP_SCOPE_IDS = HELP_SCOPES.map((item) => item.id);
const DEFAULT_HELP_SCOPE = "architecture";
function isHelpScope(value) {
  return typeof value === "string" && HELP_SCOPE_IDS.includes(value);
}
const HELP_TOPIC_SCOPES = {
  "topic-overview": "architecture",
  "topic-project": "development",
  "topic-module": "development",
  "topic-page": "development",
  "topic-template": "development",
  "topic-component": "development",
  "topic-asset": "architecture",
  "topic-adapter": "architecture",
  "topic-check": "operations",
  "topic-api": "architecture",
  "topic-data": "architecture",
  "topic-deploy": "architecture",
  "topic-perf": "architecture"
};
function legacyHelpScopeForTopic(topicId) {
  return HELP_TOPIC_SCOPES[topicId] ?? DEFAULT_HELP_SCOPE;
}
const AUDIENCES = ["human", "ai", "both"];
function createHelpAtom(deps, input) {
  const title = input.title?.trim();
  if (!title) throw new Error("帮助原子标题不能为空");
  const content = input.content?.trim();
  if (!content) throw new Error("帮助原子内容不能为空");
  if (!Number.isFinite(input.order)) throw new Error("帮助原子 order 必须是数字");
  return {
    id: deps.ids.newId(),
    parentId: input.parentId ?? null,
    scope: isHelpScope(input.scope) ? input.scope : DEFAULT_HELP_SCOPE,
    order: input.order,
    title,
    content,
    audience: input.audience && AUDIENCES.includes(input.audience) ? input.audience : "both",
    updatedAt: deps.clock.now()
  };
}
function updateHelpAtom(prev, patch, clock) {
  if (patch.title !== void 0 && !patch.title.trim()) throw new Error("帮助原子标题不能为空");
  if (patch.content !== void 0 && !patch.content.trim()) throw new Error("帮助原子内容不能为空");
  if (patch.parentId === prev.id) throw new Error("帮助原子的父级不能是自己");
  return {
    ...prev,
    title: patch.title?.trim() ?? prev.title,
    content: patch.content?.trim() ?? prev.content,
    parentId: patch.parentId === void 0 ? prev.parentId : patch.parentId ?? null,
    scope: isHelpScope(patch.scope) ? patch.scope : prev.scope,
    order: patch.order === void 0 ? prev.order : patch.order,
    audience: patch.audience && AUDIENCES.includes(patch.audience) ? patch.audience : prev.audience,
    updatedAt: clock.now()
  };
}
function buildAtomTree(all) {
  const nodes = /* @__PURE__ */ new Map();
  for (const atom of all) nodes.set(atom.id, { ...atom, children: [] });
  const roots = [];
  const byOrder = (a, b) => a.order - b.order || a.title.localeCompare(b.title);
  for (const atom of all) {
    const node = nodes.get(atom.id);
    const parent = atom.parentId ? nodes.get(atom.parentId) : void 0;
    if (parent && parent.id !== atom.id) parent.children.push(node);
    else roots.push(node);
  }
  const sortDeep = (list) => {
    list.sort(byOrder);
    for (const n of list) sortDeep(n.children);
  };
  sortDeep(roots);
  return roots;
}
function nextOrder(all, parentId) {
  const siblings = all.filter((a) => (a.parentId ?? null) === parentId);
  return siblings.length ? Math.max(...siblings.map((a) => a.order)) + 1 : 1;
}
function ensureHelpScopes(atoms) {
  const byId = new Map(atoms.map((atom) => [atom.id, atom]));
  const memo = /* @__PURE__ */ new Map();
  const resolve = (atom) => {
    const cached = memo.get(atom.id);
    if (cached) return cached;
    let scope;
    if (!atom.parentId) {
      scope = isHelpScope(atom.scope) ? atom.scope : legacyHelpScopeForTopic(atom.id);
    } else {
      const parent = byId.get(atom.parentId);
      scope = parent ? resolve(parent) : isHelpScope(atom.scope) ? atom.scope : DEFAULT_HELP_SCOPE;
    }
    memo.set(atom.id, scope);
    return scope;
  };
  return atoms.map((atom) => {
    const scope = resolve(atom);
    return atom.scope === scope ? atom : { ...atom, scope };
  });
}
function helpAtomContentEqual(a, b) {
  return a.id === b.id && a.parentId === b.parentId && a.scope === b.scope && a.order === b.order && a.title === b.title && a.content === b.content && a.audience === b.audience;
}
function mergeHelpAtoms(base, stored) {
  const baseById = new Map(base.map((atom) => [atom.id, atom]));
  const merged = new Map(base.map((atom) => [atom.id, atom]));
  for (const row of stored) {
    if (row.deleted) {
      merged.delete(row.id);
      continue;
    }
    const baseAtom = baseById.get(row.id);
    if (baseAtom && helpAtomContentEqual(baseAtom, { ...row, scope: row.scope ?? baseAtom.scope })) continue;
    const { deleted: _deleted, ...clean } = row;
    merged.set(row.id, clean);
  }
  return [...merged.values()];
}
function resolveHelpScope(input, atoms) {
  if (input.parentId) {
    const parent = atoms.find((atom) => atom.id === input.parentId);
    if (parent) return ensureHelpScopes(atoms).find((atom) => atom.id === parent.id)?.scope ?? DEFAULT_HELP_SCOPE;
  }
  return isHelpScope(input.scope) ? input.scope : DEFAULT_HELP_SCOPE;
}
function defaultHelpAtoms(clock) {
  const now = clock.now();
  const topicScopes = /* @__PURE__ */ new Map();
  const seed = (id, parentId, order, title, content, scope) => {
    const resolved = parentId ? topicScopes.get(parentId) ?? DEFAULT_HELP_SCOPE : isHelpScope(scope) ? scope : legacyHelpScopeForTopic(id);
    if (!parentId) topicScopes.set(id, resolved);
    return { id, parentId, scope: resolved, order, title, content: content.trim(), audience: "both", updatedAt: now };
  };
  const text2 = (...lines) => lines.join("\n");
  return [
    // ---------- 01 总览与落点 ----------
    seed("topic-overview", null, 1, "总览与落点", "先认清三层与主链，再按要新增的东西跳到对应方面。", "architecture"),
    seed("atom-map", "topic-overview", 1, "新增关系总览：加一个东西落在哪", text2(
      "### 一句话",
      "",
      "系统分三层：**控制面定规则，地基供通用能力，项目装业务**；依赖只向下，不反向。",
      "",
      "### 目录对照",
      "",
      "下面就是仓库的目录树；后面每一篇都用同样的树形方式，把「新增落点」直接标在树里。",
      "",
      "```text",
      "headless-shell/",
      "├─ AGENTS/                         控制面：流程、角色、文档规范（约束每次施工）",
      "├─ foundation/                     地基：所有项目共用，项目不复制",
      "│  ├─ kernel/                      领域、端口、设计资产（零 IO、零框架）",
      "│  ├─ frontends/web/react/         外壳、ui 绑定、模板、generated 加载器",
      "│  ├─ backends/                    端口实现（数据库/邮件/KV…）+ adapters.generated.ts",
      "│  ├─ deploys/                     部署目标（full-server/hotbox/static/edge）",
      "│  └─ tools/、verify/              生成器与门禁",
      "├─ projects/<项目>/                交付项目（如 cockpit、storefront）",
      "│  ├─ project.ts                   项目声明（id/title/appShell…）",
      "│  ├─ modules/<分区>/<模块>/        业务面：module.ts + pages/<id>/{page.ts,view.tsx}",
      "│  └─ shared/{domain,app,ui}/      跨分区共用：类型、用例、装配、共享视图",
      "├─ shell.config.ts                 唯一开关：入口 apps、前端、后端、部署目标",
      "└─ output/<入口>/                  交付产物（不进库）",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "控制面 AGENTS/      规则、流程、开发前置 ──────▶ 约束人与 AI 的每次施工",
      "地基 foundation/    内核端口、组件、生成器、门禁 ─▶ 被项目引用（不复制）",
      "项目 projects/<id>/ 声明 + 业务实现 ──▶ 生成物 ──▶ 页面与服务运行",
      "```",
      "",
      "### 三本手册怎么看",
      "",
      "- **地基架构手册**：总览、地基资产、服务适配器、接口与权限、数据表与实体、部署目标、性能分面——回答“底座怎么搭、能力往哪落”。",
      "- **项目开发手册**：新增项目、模块、页面、导航与标签模型、页面模板、组件——回答“在交付项目里怎么加东西”。",
      "- **操作指南与排障**：统一验收与排错——回答“改完怎么验、红了怎么定位”。",
      "",
      "### 我要新增什么，看哪一篇",
      "",
      "- 新增项目 → 02 新增项目；新增模块 → 03；新增页面 → 04；导航/标签怎么选 → 05 导航与标签模型；新增页面模板 → 06；新增组件 → 07。",
      "- 新增地基资产 → 07；新增服务适配器 → 08；新增接口与权限 → 10；新增数据表与实体 → 11。",
      "- 新增部署目标/切换运行形态 → 12；改完统一验收与排错 → 09；三条总纪律 → 本方面第 2 篇。",
      "",
      "### 先判断落点",
      "",
      "1. 只服务一个项目 → 留项目；两个以上项目复用 → 才进地基。",
      "2. 是声明/结构 → 目录 + `module.ts`/`page.ts`；是实现 → 对应源目录；是数据 → 留在运行库。",
      "3. 拿不准时对照「09 统一验收与排错」的命令和门禁结果。"
    )),
    seed("atom-rules", "topic-overview", 2, "三条总纪律", text2(
      "### 一句话",
      "",
      "整个仓库靠三条纪律保持结构不漂移：**目录即结构、增加而非替换、生成物不手改**。",
      "",
      "### 三条纪律",
      "",
      "1. **目录即结构**：模块 id = 目录名，页面 id = 页面目录名；没有手写 `pages`、没有 `views.ts`、没有页面登记表、没有隐藏别名表。",
      "2. **增加而非替换**：新选项只新增目录并进生成物，选择项集中改 `shell.config.ts` 或对应组合根；淘汰直接删，历史由 Git 保存。",
      "3. **生成物不手改**：`generated/`、`adapters.generated.ts`、`catalog.json`、`llms.txt` 等全部由工具重投；改源后重跑生成器。",
      "",
      "### 怎么算做对了",
      "",
      "- 删一个模块 = 删整个模块目录，重跑加载器即可；删一个选项 = 删目录 + 改一行配置。",
      "- 同一个事实只写一处：文档写方针，驾驶舱登记状态与流水，代码与测试做机器证据。",
      "- 全局服务端应用壳只有一个，由 `project.ts` 显式写 `appShell: true`，不按 `apps.mount` 顺序猜。"
    )),
    // ---------- 02 新增项目 ----------
    seed("topic-project", null, 2, "新增项目", "新增一个交付项目：先登记与定骨架，再写 project.ts 并接进生成与验收。", "development"),
    seed("atom-project-steps", "topic-project", 1, "新增项目流程", text2(
      "### 一句话",
      "",
      "新增项目 = 建 `projects/<项目>/` 目录（声明 + 自己的业务）+ 控制面文档骨架 + 驾驶舱登记；**不复制地基**。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：新项目是 `projects/` 下的一个完整目录，再在 `shell.config.ts` 挂载入口。",
      "",
      "```text",
      "headless-shell/",
      "├─ projects/",
      "│  ├─ cockpit/                     （已有项目，照它的结构复制）",
      "│  └─ <新项目>/                    ← 新增：整个项目目录",
      "│     ├─ project.ts                项目声明（id = 目录名、title、appShell…）",
      "│     ├─ modules/",
      "│     │  ├─ business/              前台业务模块（module.ts + pages/<页面id>/…）",
      "│     │  └─ manage/                后台管理模块",
      "│     ├─ shared/",
      "│     │  ├─ domain/                纯规则、类型",
      "│     │  ├─ app/                   业务用例、装配",
      "│     │  └─ ui/                    共享视图",
      "│     └─ README.md、AGENTS.md、文档/   项目文档骨架",
      "├─ shell.config.ts                ← 改这里：apps.mount 挂上新项目入口",
      "└─ foundation/frontends/web/react/generated/<入口>/   ← 自动生成：build-loaders",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "控制面确认 → 驾驶舱登记 project.register → 项目仓库(project.ts + modules/ + shared/ + 文档/)",
      "→ 开发 dev 自动发现 → 要交付则挂 shell.config.ts apps.mount → build-loaders → npm run check",
      "```",
      "",
      "### 你要写什么",
      "",
      "- `projects/<项目>/project.ts`：`ProjectManifest`，含 `id`（必须等于目录名）、`title`、`icon?`、`order?`、`defaultRoute?`、`appShell?`。",
      "- `modules/business/`（前台业务）、`modules/manage/`（配置、账号、权限，可缺）、`shared/{domain,app,ui}/`（跨分区共用）。",
      "- 文档骨架：`README.md`、`AGENTS.md`、`文档/`（产品、架构、契约、规范、指南、验收）；不写当前状态流水。",
      "",
      "### 步骤",
      "",
      "1. 按 `AGENTS/文档/指南/项目开发流程.md` 对接需求，登记驾驶舱（动作 `project.register`，字段：项目标识、名称、简介、仓库地址）。",
      "2. 按 `AGENTS/文档/参考/项目标准骨架.md` 建文档与代码目录。",
      "3. 写 `project.ts`；全局服务端应用壳的提供项目写 `appShell: true`。",
      "4. 开发入口 `dev` 按 `projects/` 目录自动发现，不用登记；要进交付包，挂进 `shell.config.ts` 对应入口 `apps.mount`。",
      "5. 跑 `node foundation/tools/build-loaders.mjs`，再跑 `npm run check`。"
    )),
    seed("atom-project-boundary", "topic-project", 2, "项目边界与反例", text2(
      "### 一句话",
      "",
      "项目只装自己的业务，内核、组件、构建、部署都引用共用 `foundation/`；方向只有「分区 → shared → 地基」。",
      "",
      "### 必须守住",
      "",
      "- 依赖单向：分区 → `shared/` → 地基；`shared/` 不引用任何分区，分区之间不互引，项目之间不互引。",
      "- 项目专属页面、样式、共享件留项目；两个及以上项目都要用的机制才进地基。",
      "- 项目状态、任务、流水登记驾驶舱；物理目录只留方针文档。",
      "",
      "### 看到这些就是不对",
      "",
      "- `foundation/` 里出现具体项目 id 或项目专属页面；组合根硬编码项目符号而不是经生成物进入。",
      "- 新项目复制一份 `foundation/` 再改；或开发态另设项目登记表。",
      "- 交付入口不挂 `apps.mount` 却期望产物里出现该项目。",
      "",
      "### 怎么验",
      "",
      "- `node foundation/tools/build-loaders.mjs` 后跑 `npm run check`；`architecture` 门禁按依赖表逐条比对。"
    )),
    // ---------- 03 新增模块 ----------
    seed("topic-module", null, 3, "新增模块", "建模块目录并写 module.ts，页面目录就是页面；导航由结构生成。", "development"),
    seed("atom-module-steps", "topic-module", 1, "新增模块步骤", text2(
      "### 一句话",
      "",
      "新增模块 = 建 `modules/<分区>/<模块>/` 目录 + 写 `module.ts` + 建至少一个页面目录；**没有页面登记表**。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：新模块落在项目的 `modules/<分区>/` 下，整个模块目录一起新建。",
      "",
      "```text",
      "headless-shell/",
      "├─ projects/<项目>/",
      "│  ├─ modules/",
      "│  │  ├─ business/                 前台业务分区",
      "│  │  │  └─ <新模块>/              ← 新增：整个模块目录",
      "│  │  │     ├─ module.ts           模块声明（id = 目录名，禁写 pages）",
      "│  │  │     └─ pages/<页面id>/",
      "│  │  │        ├─ page.ts          页面导航（id = 目录名，不写 id）",
      "│  │  │        └─ view.tsx         页面组件（默认导出）",
      "│  │  └─ manage/                   后台管理分区（模块也按同样结构放这里）",
      "│  └─ shared/                      跨模块共用（本次不动）",
      "└─ foundation/frontends/web/react/generated/<入口>/",
      "   ├─ module-registry.generated.ts ← 自动生成：build-loaders",
      "   └─ module-loaders.generated.ts  ← 自动生成：build-loaders",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "modules/<分区>/<模块>/module.ts + pages/<页面id>/{page.ts,view.tsx}",
      "→ build-loaders 重投 → 加载器 key「项目:模块:页面」+ 导航树 → verify 门禁",
      "```",
      "",
      "### 你要写什么",
      "",
      "- `module.ts`（纯 `.ts`，零 JSX/React/驱动，禁写 `pages`）：`ModuleDeclaration` 的 `id`（= 目录名）、`title`、`order`，可选 `icon`、`navDefaultOpen`、`nav`、`resolveTab`。",
      "- 至少一个 `pages/<页面id>/`，内含 `page.ts` 与 `view.tsx`；页面 id = 目录名。",
      "",
      "### 步骤",
      "",
      "1. 选分区：前台业务 → `modules/business/`；配置、账号、权限 → `modules/manage/`（不需要就不建）。",
      "2. 建模块目录并写 `module.ts`，例如 `id: 'notes'`、`title: '笔记'`、`order: 30`。",
      "3. 建页面目录并写 `page.ts` 与 `view.tsx`（见 04 新增页面）。",
      "4. 重跑 `node foundation/tools/build-loaders.mjs`，再跑 `npm run check`。"
    )),
    seed("atom-module-nav", "topic-module", 2, "模块导航规则与反例", text2(
      "### 一句话",
      "",
      "侧栏树由「目录 + 声明」算出，不由页面手画：**单页合并成叶子，多页或带子项成三级分组**。",
      "",
      "### 必须守住",
      "",
      "- 单页且无 `children`：模块与页面合并成侧栏一级叶子。",
      "- 多页，或单页带 `children`：模块 › 页面 › 页面子项，最多三级；`children` 只一层，叶子必须带 `path`/`tool`/`action`。",
      "- 第四级才用模块 `nav` 或页面 `rail` 下钻换栏，一层封顶且一键可回。",
      "- 每一级完整字段、五种形态与演进路线 → 见「05 导航与标签模型」。",
      "- 分区只生成有模块的栏；两个分区时业务在前、管理沉底；单分区不显示分区标题。",
      "",
      "### 看到这些就是不对",
      "",
      "- `module.ts` 手写 `pages` 或保留 `views.ts` → 生成期报错。",
      "- 把 `page.children` 抬到模块节点冒充分组，或在页面组件里自画导航树。",
      "- 想分组却把子项塞进一页用页内目录；要分组就建页面目录或写 `page.children`。",
      "",
      "### 怎么验",
      "",
      "- 删除模块 = 删整个目录后重跑加载器；`npm run check` 的 `modules` 门禁守目录/id/导航不变量。"
    )),
    // ---------- 04 新增页面 ----------
    seed("topic-page", null, 4, "新增页面", "页面目录里固定两个文件：page.ts 管导航，view.tsx 管界面。", "development"),
    seed("atom-page-files", "topic-page", 1, "新增页面：page.ts + view.tsx", text2(
      "### 一句话",
      "",
      "新增页面 = 模块内建 `pages/<页面id>/`，写 `page.ts` 声明导航 + `view.tsx` 实现组件；**页面 id 就是目录名**。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：新页面是 `pages/` 下的一个目录，目录名就是页面 id。",
      "",
      "```text",
      "headless-shell/",
      "├─ projects/<项目>/modules/<分区>/<模块>/",
      "│  ├─ module.ts                    已有模块声明（本次不用改）",
      "│  └─ pages/",
      "│     └─ <新页面id>/               ← 新增：整个页面目录（目录名 = 页面 id）",
      "│        ├─ page.ts                导航声明（title / path / children…，不写 id）",
      "│        └─ view.tsx               页面组件（默认导出）",
      "└─ foundation/frontends/web/react/generated/<入口>/",
      "   ├─ module-loaders.generated.ts  ← 自动生成：build-loaders",
      "   └─ module-registry.generated.ts ← 自动生成：build-loaders",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "pages/<页面id>/page.ts（title/path/children…） + view.tsx（默认导出组件）",
      "→ build-loaders 生成加载器 → 壳按「项目:模块:页面」取组件并渲染侧栏",
      "```",
      "",
      "### 你要写什么",
      "",
      "- `page.ts`（纯 `.ts`，不写 `id`）：必填 `title`、`path`（以 `/` 开头）；可选 `icon`、`order`、`hidden`、`match`（`exact` 默认 / `prefix`）、`navDefaultOpen`、`tab: { id?, mode?: 'switch' | 'document', title?, icon? }`、`children`、`rail`。逐字段含义与默认值见「05 导航与标签模型」。",
      "- `view.tsx`：默认导出组件，必须组合页面模板（`PageShell` / `ListPage` / `FormPage` / `ManagedTable`）；列表分页与搜索走 `ManagedTable`。",
      "",
      "### 步骤",
      "",
      "1. 在模块下建 `pages/<页面id>/`，写 `page.ts` 与 `view.tsx`。",
      "2. 视图只 import `@kernel`、已登记组件绑定与本项目 `shared`；禁 import `backends`/`deploys`/其他项目或分区；跨项目根用契约别名。",
      "3. 重跑 `node foundation/tools/build-loaders.mjs`，再跑 `npm run check`。"
    )),
    seed("atom-page-children", "topic-page", 2, "子项导航与下钻", text2(
      "### 一句话",
      "",
      "某页面下要分组就在该页 `children` 里声明叶子；要整页样式合规就只消费令牌、不写内联视觉。",
      "",
      "### 必须守住",
      "",
      "- `children` 只一层，叶子各带 `path`（或 `tool`/`action`）；例如帮助页 `pages/development/page.ts` 把六个方面声明成 `/help/development/<topicId>` 叶子；带 `children` 的页面默认切换型标签（同组共用一个标签，标题跟随子项），完整选项见「05 导航与标签模型」。",
      "- 不要在页面组件里另画侧栏或页内目录冒充导航；要分组就抬结构。",
      "- 样式只消费 `--hs-*` 令牌；禁裸色、裸 px（media 行除外）、裸 z-index、裸时长；TSX 禁静态内联 `style`。",
      "- 弹层用已登记 `Dialog`，标题走原生层级。",
      "",
      "### 看到这些就是不对",
      "",
      "- 页面 `match: 'prefix'` 却没处理子路径（漏了一个 `/help/<topicId>` 就找不到正文）。",
      "- 删页面不删整个目录，或只删 `view.tsx` 留孤零零 `page.ts`。",
      "",
      "### 怎么验",
      "",
      "- `children` 套娃、缺 `path`/`tool`/`action` 时 `modules` 门禁会红；缺 `page.ts` 或 `view.tsx` 生成器直接报错。"
    )),
    // ---------- 05 导航与标签模型 ----------
    seed("topic-nav", null, 5, "导航与标签模型", "每一级有哪些可选配置、标签的切换型与独立型怎么选，以及从单页演进到多级导航的路线。", "development"),
    seed("atom-nav-levels", "topic-nav", 1, "层级选项总表（参数参考）", text2(
      "### 一句话",
      "",
      "导航不是画出来的，是声明算出来的：**项目/分区 → 模块 → 页面 → 页面子项 → 独立侧栏** 五级，每一级只出自己的字段，行为用正交选项组合。",
      "",
      "### 总原则",
      "",
      "- 结构放 `page.ts` / `children`，标签与侧栏放页面级选项；不在 `view.tsx` 里手画导航树冒充结构。",
      "- 页面决定整组标签模式；页面子项默认继承父页面标签（切换时标题、图标跟随子项）；单个子项需要独立标签时在叶子写 `tab: { mode: document }`。",
      "- 子项若要独立路由或独立侧栏，仍升级成独立页面（`pages/<id>/`）并声明 `document` / `rail`。",
      "- 下表统一列：字段 / 必填 / 可选值与默认 / 影响；“—” 表示由运行时或上级决定。",
      "",
      "### L0 项目与导航分区",
      "",
      "| 项 | 位置 | 可选值 / 默认 | 影响 |",
      "| --- | --- | --- | --- |",
      "| 分区 | 目录 `modules/business/` 或 `modules/manage/` | 二选一或只留一个 | 业务在前、管理沉底；只生成有模块的分区；单分区不显示分区标题 |",
      "| 项目身份 | `project.ts`：`id`、`title` | `id` = 项目目录名 | 多项目分组与切换器按项目显示 |",
      "| 项目图标 / 排序 | `project.ts`：`icon?`、`order?` | `order` 越小越前 | 多项目切换器顺序与分组顺序 |",
      "| 默认入口 | `project.ts`：`defaultRoute` | 必填，必须是本项目某页面 path | 入口固定标签（pinned）落在它上面 |",
      "",
      "### L1 模块：`module.ts`",
      "",
      "| 字段 | 必填 | 可选值 / 默认 | 影响 |",
      "| --- | --- | --- | --- |",
      "| `id` / `title` | 是 | `id` 必须等于模块目录名 | 模块身份与侧栏一级标题 |",
      "| `order` | 是 | 数字，越小越前 | 同分区内模块排序（同 order 按 id） |",
      "| `icon` | 否 | 语义图标名 | 侧栏图标 |",
      "| `navDefaultOpen` | 否 | `boolean`；默认 `false` | 模块成组时默认展开 |",
      "| `nav` | 否 | `NavSection[]` | 模块默认独立侧栏；页面 `rail` 可覆盖 |",
      "| `resolveTab` | 否 | `(path) => TabDef 或 null` | 仅旧地址 / 深链接还原标签用，不替代页面 `tab` |",
      "",
      "模块不能写 `pages`（生成器从 `pages/` 目录装配）。**结构自动升级**：单页且页面无 `children` → 模块与页面合并成侧栏一级叶子；多页、或单页带 `children` → 模块成一级分组，页面是二级节点。",
      "",
      "### L2 页面：`pages/<页面id>/page.ts`",
      "",
      "| 字段 | 必填 | 可选值 / 默认 | 影响 |",
      "| --- | --- | --- | --- |",
      "| `title` | 是 | 字符串 | 页面 / 分组标题，也是切换型标签缺省标题 |",
      "| `path` | 是 | 以 `/` 开头 | 页面路由；`match: prefix` 时兼作前缀入口与分组落地页 |",
      "| `icon` | 否 | 语义图标名 | 侧栏与标签缺省图标 |",
      "| `order` | 否 | 数字；缺省按目录名排序 | 页面在模块内的顺序 |",
      "| `tab` | 否 | `{ id?, mode?, title?, icon? }` | 标签行为，见下方 `tab` 表 |",
      "| `children` | 否 | `NavNode[]`，只许一层 | 页面子项；带 children 的页面在侧栏为分组，形成三级树 |",
      "| `rail` | 否 | `NavSection[]` | 页面 / 标签独立侧栏，覆盖模块 `nav` |",
      "| `navDefaultOpen` | 否 | `boolean`；默认 `false` | 页面作为分组时默认展开 |",
      "| `hidden` | 否 | `boolean`；默认 `false` | 可路由但不进侧栏（兼容页 / 配置页） |",
      "| `match` | 否 | `exact`（默认）或 `prefix` | 路径匹配；普通页面用 exact，避免父级页面抢子路由的激活高亮 |",
      "",
      "**`tab` 四种字段**（新增页面最常选错的一层）：",
      "",
      "| 字段 | 可选值 / 默认 | 说明 |",
      "| --- | --- | --- |",
      "| `mode` | `document` 独立型 / `switch` 切换型；缺省：有 `children` 或声明 `tab.id` → switch，否则 document | 独立型按实际路径一页 / 一对象一标签；切换型同组共用一个标签，标题、图标、路径跟随当前项 |",
      "| `id` | 字符串；缺省用页面 `path` | 切换型稳定身份；同一模块多个页面写相同 id 可共用一个标签 |",
      "| `title` | 字符串；缺省跟随当前页面 / 子项标题 | 固定常驻名（如「设置」）；不写就跟着当前项变 |",
      "| `icon` | 语义图标名；缺省 `leaf.icon ?? page.icon` | 覆盖标签图标 |",
      "",
      "独立型标签需要动态真名时，页面视图调用 `setTitle(path, 真名)`；路径同步会保留真名，不会被解析值还原。",
      "",
      "### L3 页面子项：`page.children[]`",
      "",
      "| 字段 | 必填 | 可选值 / 默认 | 说明 |",
      "| --- | --- | --- | --- |",
      "| `id` / `title` | 是 | 字符串 | 子项身份与侧栏 / 切换型标签的显示名 |",
      "| `path` | 三选一 | 以 `/` 开头 | 点击进入的页面路径 |",
      "| `tool` / `action` | 与 path 三选一 | 字符串 | 工具开面板 / 动作执行命令，不换路径；`behavior` 缺省由它们推导 |",
      "| `icon` | 否 | 语义图标名 | 子项图标，也作为切换型标签图标缺省值 |",
      "| `status` | 否 | `active`（默认）/ `planned` | 等价于 `attrs.state: planned`；占位不可点 |",
      "| `tab` | 否 | `{ id?, mode?, title?, icon? }`；缺省继承父页面 | 只对带 `path` 的叶子生效；写 `mode: document` 让这个子项独立开标签，其余子项仍走父页面切换型 |",
      "| `children` | 是 | 空数组 `[]` | 只许一层；套娃会被 `modules` 门禁拒绝 |",
      "",
      "子项标签规则：缺省**整组继承**父页面模式（切换型时标题、图标跟随当前子项）；个别子项需要独立标签时直接在该子项写 `tab: { mode: 'document' }`，`id` 缺省取实际路径，`title` / `icon` 可覆盖。分组本身不接受 `tab`（写在 `page.ts`），`tool` / `action` 叶子也不能声明 `tab`。",
      "",
      "### 导航节点通用修饰：`NavNode`（L3 子项与手写 `nav`/`rail` 通用）",
      "",
      "| 字段 | 可选值 / 默认 | 行为 |",
      "| --- | --- | --- |",
      "| `attrs.badge` | 数字或 `dot`；缺省无 | 标题右侧渲染角标；`dot` 显示红点 |",
      "| `attrs.subtitle` | 字符串；缺省无 | 标题下方第二行说明，超长省略；整行自动加高 |",
      "| `attrs.state` | `normal`（默认）/ `disabled` / `planned` | `disabled` / `planned` 一律不可点，分别显示「已禁用 / 待开放」；`planned` 与 `status: planned` 等价 |",
      "| `attrs.visibleWhen` | 权限码字符串；缺省可见 | 外壳按当前账号权限点通过 `filterNavByAccess` 裁剪导航，分组被裁空则整组隐藏；**只剪导航显示，不替代接口与服务端鉴权** |",
      "| `attrs.source` | `declared`（默认）/ `runtime` | 来源元数据（静态声明 / 运行时生成），不影响外观 |",
      "| `canonical` | 路径字符串；缺省用 `path` | 激活高亮与项目归属判断用的规范路径；多入口时其余入口为别名，点击仍走 `path` |",
      "| `kind` / `behavior` / `href` | `kind`：group / leaf 等；`behavior`：page / external / tool / action；仅 external 用 `href` | 显式覆盖结构角色或点击副作用；缺省由 children、path、href、tool、action 自动推导 |",
      "",
      "### L4 独立侧栏：`module.nav` / `page.rail`",
      "",
      "- 类型是 `NavSection[]`（每节 `{ id, title?, layer?, nodes: NavNode[] }`）。",
      "- 页面 `rail` 优先于模块 `nav`；标签会记住自己的侧栏；用面包屑回退，绝不无限嵌套第四级树。",
      "- 收起成图标栏时，分组自动取第一个可进入的叶子当落点。",
      "",
      "### 运行时标签（只读）",
      "",
      "| 字段 | 说明 |",
      "| --- | --- |",
      "| `id` | 标签稳定身份（对象 = 实际路径；切换型 = 页面/显式 id） |",
      "| `title` / `icon` | 显示名与图标；切换型跟随当前项 |",
      "| `path` | 当前占用路径；对象标签按前缀归属 |",
      "| `mode` | `document` / `switch`，缺省按 document 兼容旧数据 |",
      "| `rail` | 标签独立侧栏，缺省回全局导航 |",
      "| `projectId` | 所属项目；缺省为全局标签，不随切项目被清 |",
      "| `pinned` | 仅入口标签使用，页面当前不可声明固定标签 |"
    )),
    seed("atom-nav-patterns", "topic-nav", 2, "五种形态、演进路线与反例", text2(
      "### 一句话",
      "",
      "业务从一页长到复杂模块，不改外壳、不在页面里特判：只加目录和字段，让结构自动升级导航与标签。",
      "",
      "### 五种形态速查",
      "",
      "| 形态 | 怎么声明 | 侧栏表现 | 标签表现 | 适用 |",
      "| --- | --- | --- | --- | --- |",
      "| 单页模块 | 1 个页面，无 `children` | 模块与页面合并一级叶子 | 默认独立标签 document | 只有一个入口 |",
      "| 多页模块（独立标签） | 多个页面，各自无 `tab.id` / `children` | 模块成组，页面为二级叶子 | 每页一个独立标签 | 并列功能页（列表 / 设置 / 审计） |",
      "| 页面带子项 | 页面写 `children`（一层） | 三级树；页面为分组落地页，自动展开高亮 | 默认 switch：整组共用一个标签，标题跟随子项 | 同一页下很多条目（帮助主题 / 组件分组） |",
      "| 对象 / 详情页 + 独立侧栏 | 页面 `match: prefix`、默认 document、可写 `rail` | 按模块叶子 / 分组显示 | 按实际路径一对象一标签，可 `setTitle` 改真名 | 项目详情 / 业务对象 / 复杂对象页 |",
      "| 跨页共用切换标签 | 多个页面相同 `tab.id` + `mode: switch` + 固定 `tab.title` | 侧栏各自成页 | 共用一个标签，切页不新增 | 设置中心（通用 / 安全）等并列子页 |",
      "",
      "### 演进路线",
      "",
      "| 从 → 到 | 触发条件 | 怎么改 | 结果 |",
      "| --- | --- | --- | --- |",
      "| 一页 → 多页 | 模块出现第二个并列功能 | 新建 `pages/<id>/`，重跑生成器 | 模块自动成组，页面默认各自独立标签 |",
      "| 多页 → 页面带子项 | 某一页下出现多条同类子项 | 该页写 `children`；原 path 保留为分组落地页 | 该页变分组，默认切换型标签 |",
      "| 页面带子项 → 跨页聚合 | 几个页面需要共用一个标签 | 给这些页面相同 `tab.id`、`mode: switch`、固定 `title` | 侧栏仍分开，标签融合 |",
      "| 三级 → 第四级 | 还要再深一层 | 模块 `nav` 或页面 `rail` 下钻换栏 | 独立侧栏一层，面包屑一键回 |",
      "| 子项需要独立标签 | 某个子项要单独开标签 | 在该子项写 `tab: { mode: 'document' }`（`id` 缺省实际路径，可写 `title`/`icon`） | 只有该子项独立成标签，其余子项仍跟随父页面切换型；若要独立路由 / 侧栏再升独立 `pages/<id>/` |",
      "",
      "### 可复制片段",
      "",
      "**多页模块里的分组页（切换型，子项共用标签）**",
      "",
      "```ts",
      "// pages/content/page.ts",
      "export const page: ModulePageDeclaration = {",
      "  title: '数据与内容',",
      "  path: '/design-assets/content',",
      "  icon: 'data',",
      "  order: 10,",
      "  match: 'prefix',",
      "  children: [",
      "    { id: 'table', title: '表格', path: '/design-assets/content/table', children: [] },",
      "    // 个别子项要独立标签：{ id: 'playground', title: '演练场', path: '/design-assets/content/playground', tab: { mode: 'document' }, children: [] }",
      "  ],",
      "}",
      "```",
      "",
      "**对象页（独立标签 + 独立侧栏）**",
      "",
      "```ts",
      "// pages/project-config/page.ts",
      "export const page: ModulePageDeclaration = {",
      "  title: '项目配置',",
      "  path: '/projects',",
      "  hidden: true,",
      "  match: 'prefix',",
      "  tab: { mode: 'document' },",
      "  rail: [{ id: 'current', title: '当前项目', nodes: [] }],",
      "}",
      "```",
      "",
      "**多个页面共用一个切换标签（设置中心）**",
      "",
      "```ts",
      "// pages/general/page.ts 与 pages/security/page.ts 写同一组 tab",
      "tab: { id: 'settings', mode: 'switch', title: '设置' }",
      "```",
      "",
      "### 看到这些就是不对",
      "",
      "- 在 `view.tsx` 里手画侧栏或页内目录树冒充 `children` / `rail`。",
      "- 普通页面写了 `match: prefix` 却按精确路由处理，或父级页面抢走子路由的侧栏高亮。",
      "- 子项 `children` 里再套 `children`（四级树）→ `modules` 门禁红灯。",
      "- 用子项的 `tab` 去改变整组行为（整组切换应在父页面 `page.ts` 写 `tab`；叶子 `tab` 只做该子项自己的独立标签）。",
      "- 在 `children` 分组节点或 `tool` / `action` 叶子上写 `tab` → 校验门禁会报错。",
      "- 在 `module.ts` 手写 `pages` 或靠 `resolveTab` 硬编码新页面标签，绕过声明结构。",
      "",
      "### 怎么验",
      "",
      "- `npm run check` 的 `modules` 门禁守层级 / children 一层 / 叶子必填字段 / 加载器；`design` 门禁守样式令牌。",
      "- 浏览器验收重点：同组切子项标签标题跟随且不新增；跨组新开标签；分组页侧栏高亮分组并自动展开；第四级 rail 能一键回。"
    )),
    // ---------- 05 新增页面模板 ----------
    seed("topic-template", null, 6, "新增页面模板", "页面模板是整页起点，只组合组件与配方，不放业务字段。", "development"),
    seed("atom-template-steps", "topic-template", 1, "新增页面模板步骤", text2(
      "### 一句话",
      "",
      "新增页面模板 = 在 `page-templates/` 加一个整页骨架组件 + 护照 + 投影；业务页面只组合模板，不复制骨架。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：模板源码在 `ui/page-templates/`，配套样式、说明和护照都要在同一套地基里补齐。",
      "",
      "```text",
      "headless-shell/",
      "└─ foundation/",
      "   ├─ frontends/web/react/ui/",
      "   │  ├─ page-templates/",
      "   │  │  ├─ <Name>.tsx             ← 新增：模板组件（整页骨架）",
      "   │  │  └─ README.md              ← 改这里：补模板用法说明",
      "   │  └─ recipes/",
      "   │     └─ recipes.css            ← 改这里：模板需要的新样式类",
      "   └─ kernel/design/",
      "      ├─ passports/",
      "      │  └─ <name>.passport.json   ← 新增：模板护照（如 list-page.passport.json）",
      "      └─ catalog.json              ← 自动生成：build-assets",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "page-templates/<Name>.tsx + recipes.css 类 + passport → build-assets → catalog/投影",
      "→ 业务页面组合 ListPage/FormPage 等模板 → 门禁检查 combine 与零内联",
      "```",
      "",
      "### 步骤",
      "",
      "1. 在 `foundation/frontends/web/react/ui/page-templates/<Name>.tsx` 写模板，默认导出 `PascalCase`。",
      "2. 只组合组件与 recipe：页头、筛选、表格、表单槽位；不写业务字段，不 import `projects/`、`backends/`、`deploys/`。",
      "3. 样式写进 `foundation/frontends/web/react/ui/recipes/recipes.css` 的 `hs-*` 类；禁止内联。",
      "4. 在 `foundation/frontends/web/react/ui/page-templates/README.md` 补用法说明。",
      "5. 写护照 `foundation/kernel/design/passports/page-template-<name>.passport.json`，`contract` 指向模板 `tsx`。",
      "6. 跑 `node foundation/tools/build-assets.mjs`，再跑 `node foundation/tools/accept.mjs`。"
    )),
    seed("atom-template-check", "topic-template", 2, "验收与反例", text2(
      "### 一句话",
      "",
      "模板是地基资产，必须走「源目录 + 护照 + 生成」；验收看业务页面是否组合模板、catalog 是否同步。",
      "",
      "### 必须守住",
      "",
      "- 现有模板用法：列表页 `ListPage + ManagedTable`；表单页 `FormPage + Field/Input`。",
      "- 模板无业务字段、无项目路径、无内联视觉；静态布局由类与令牌表达。",
      "",
      "### 看到这些就是不对",
      "",
      "- 把项目名、账号菜单等业务字段写进地基模板。",
      "- 只加 `tsx` 不写护照、不跑 `build-assets.mjs`，导致 catalog 与源目录脱节。",
      "- 新建只有外观差异、没有新槽位的模板，或把某业务页面直接复制成模板。",
      "",
      "### 怎么验",
      "",
      "- `node foundation/tools/accept.mjs`：`modules` 查页面组合模板；`design` 查静态视觉零内联；`generated` 查护照与 catalog 同步。"
    )),
    // ---------- 06 新增组件 ----------
    seed("topic-component", null, 7, "新增组件", "先查后建；组件由图纸、长相、绑定、意图元数据、护照五件套组成。", "development"),
    seed("atom-component-steps", "topic-component", 1, "新增组件步骤", text2(
      "### 一句话",
      "",
      "新增组件 = 先查有没有可复用的，没有才按五件套建：图纸 `contract.json` + 长相 `look.css` + 绑定 `tsx` + 意图元数据 + 护照。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：一个组件分散在图纸、长相、绑定、元数据、护照五处，位置固定。",
      "",
      "```text",
      "headless-shell/",
      "└─ foundation/",
      "   ├─ kernel/design/",
      "   │  ├─ components/<name>/<variant>/",
      "   │  │  ├─ contract.json          ← 新增：图纸（结构契约）",
      "   │  │  └─ look.css               ← 新增：长相（视觉）",
      "   │  ├─ passports/",
      "   │  │  └─ <name>-<variant>.passport.json   ← 新增：护照",
      "   │  └─ catalog.json              ← 自动生成：build-assets",
      "   ├─ frontends/web/react/ui/",
      "   │  ├─ components/<Name>.tsx     ← 新增：React 绑定",
      "   │  ├─ registry.json             ← 自动生成：build-docs",
      "   │  └─ component-api.json        ← 自动生成：build-component-api",
      "   └─ tools/discovery.seed.json    ← 改这里：登记组件意图元数据",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "find-component 查重 → contract.json + look.css + 绑定 tsx + discovery.seed.json + 护照",
      "→ build-specs/build-component-api/build-docs/build-assets → catalog/registry → 项目引用",
      "```",
      "",
      "### 步骤",
      "",
      '1. 先查：`node foundation/tools/find-component.mjs recommend "用途词"`；有可复用的直接组合。',
      "2. 图纸 `foundation/kernel/design/components/<name>/<variant>/contract.json`：只放尺寸与结构数据，颜色/间距引用 `var(--hs-*)`。",
      "3. 长相：同目录 `look.css`，类契约 `.hs-<name>`，静态视觉零内联。",
      "4. 绑定 `foundation/frontends/web/react/ui/components/<Name>.tsx`：行为交原生/引擎，禁手写内联键盘/焦点/ARIA，props 不含 `style`。",
      "5. 意图元数据写 `foundation/tools/discovery.seed.json`（中文名、用途、检索词、限制、示例），不另建清单。",
      "6. 跑 `build-specs.mjs`、`build-component-api.mjs`、`build-docs.mjs`、`build-assets.mjs`，写护照 `foundation/kernel/design/passports/<name>-<variant>.passport.json`。",
      "7. 可选预览：`foundation/frontends/web/react/demo/ui/previews/<name>.preview.tsx`，默认导出按文件名自动发现。"
    )),
    seed("atom-component-check", "topic-component", 2, "组件边界与验收", text2(
      "### 一句话",
      "",
      "组件是通用展示与交互资产，层内三层分离；验收看图纸、绑定、注册表、文档投影是否一致。",
      "",
      "### 必须守住",
      "",
      "- 行为交原生/引擎；样式走令牌；长相按 `<组件>/<方案>` 两级目录，禁止 `v1`/`v2`。",
      "- 组件不放项目专属业务；新增前必须查推荐，避免重复造轮子。",
      "",
      "### 看到这些就是不对",
      "",
      "- props 透传 `style`；绑定里手写 `tabIndex`/键盘监听替代原生控件。",
      "- 只手改生成物，不补源目录与护照。",
      "",
      "### 怎么验",
      "",
      "- `node foundation/tools/accept.mjs`：`generated` 查投影同步，`design` 查无内联键盘/标题层级，`modules` 查图纸/绑定/注册表一致。"
    )),
    // ---------- 07 新增地基资产 ----------
    seed("topic-asset", null, 8, "新增地基资产", "地基资产按八类源目录存放，加资产 = 源目录 + 护照 + 生成。", "architecture"),
    seed("atom-asset-sources", "topic-asset", 1, "地基八类资产落点", text2(
      "### 一句话",
      "",
      "地基资产 = 八类源目录（令牌/主题/原语/外壳/组件/配方/页面模板/布局）+ 护照 + 生成物，不改资产库源码。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：地基资产都收在 `foundation/kernel/design/` 与 `foundation/frontends/`，最后由配置开关选中。",
      "",
      "```text",
      "headless-shell/",
      "├─ foundation/kernel/design/",
      "│  ├─ tokens/<name>/…             ← 新增/修改：设计令牌",
      "│  ├─ themes/<name>/…             ← 新增/修改：主题",
      "│  ├─ primitives/<name>/…         ← 新增/修改：基础样式原语",
      "│  ├─ shell/<name>/…              ← 新增/修改：外壳规格",
      "│  ├─ components/<组件>/<方案>/   ← 新增/修改：图纸 + 长相",
      "│  │  └─ {contract.json, look.css}",
      "│  ├─ passports/<type>-<id>.passport.json   ← 新增：护照",
      "│  └─ catalog.json                ← 自动生成：build-assets",
      "├─ foundation/frontends/web/react/",
      "│  ├─ ui/recipes/                 ← 新增/修改：组合配方",
      "│  ├─ ui/page-templates/          ← 新增/修改：页面模板",
      "│  └─ shell/layouts/<name>/Layout.tsx   ← 新增/修改：外壳布局",
      "└─ shell.config.ts                ← 改这里：design.layout / tokens / theme / uiSpecs",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "源目录 + 护照 → build-assets → catalog.json → shell.config.ts 选中（目录名即选项名）→ 运行态加载",
      "```",
      "",
      "### 八类与源目录",
      "",
      "- 令牌 `foundation/kernel/design/tokens/<name>/{tokens.css,base.css,texture.css}`；主题 `foundation/kernel/design/themes/<name>/theme.css`",
      "- 原语 `foundation/kernel/design/primitives/<name>/spec.ts` + css；外壳 `foundation/kernel/design/shell/<name>/spec.ts` + `shell.css`",
      "- 组件 `foundation/kernel/design/components/<组件>/<方案>/contract.json` + `look.css`；配方 `foundation/frontends/web/react/ui/recipes/`",
      "- 页面模板 `foundation/frontends/web/react/ui/page-templates/`；布局 `foundation/frontends/web/react/shell/layouts/<name>/Layout.tsx`",
      "",
      "### 步骤",
      "",
      "1. 建源目录；CSS 只消费 `--hs-*` 令牌，几何写类契约，不内联。",
      "2. 写护照 `foundation/kernel/design/passports/<type>-<id>.passport.json`（身份、层、状态、血统、契约、测试、文档、迁移）。",
      "3. 跑 `node foundation/tools/build-assets.mjs` 重投目录。"
    )),
    seed("atom-asset-switch", "topic-asset", 2, "切换与验收", text2(
      "### 一句话",
      "",
      "新增资产是加法：新选项只加目录，选中只改 `shell.config.ts` 一行；旧目录保留就是可切回。",
      "",
      "### 怎么切换",
      "",
      "- 布局改 `shell.config.ts` 的 `design.layout`（值即目录名）；令牌/主题/原语/外壳改 `design.tokens` / `design.theme` / `design.uiSpecs`。",
      "- 轴成员名字就是目录名，没有别名表；淘汰直接删目录，历史由 Git 保存。",
      "",
      "### 看到这些就是不对",
      "",
      "- 直接改资产库源码或复制一套既有资产改名字冒充新资产。",
      "- 只加源目录不写护照、不跑生成，导致 catalog 不同步。",
      "",
      "### 怎么验",
      "",
      "- `node foundation/tools/accept.mjs`：`modules` 查护照完整，`generated` 查 catalog 同步，`architecture` 查配置选中的名字真实存在。"
    )),
    // ---------- 08 新增服务适配器 ----------
    seed("topic-adapter", null, 9, "新增服务适配器", "先加代码适配器并生成目录，再到项目里创建服务实例并绑定。", "architecture"),
    seed("atom-adapter-code", "topic-adapter", 1, "新增适配器：只加代码文件", text2(
      "### 一句话",
      "",
      "新增供应商 = 在 `foundation/backends/<能力>/<适配器>/adapter.ts` 导出 `adapterSpec`，重跑生成器；**不在数据库登记适配器本身**。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：适配器是 `foundation/backends/` 下的一个代码目录，目录本身不进数据库登记。",
      "",
      "```text",
      "headless-shell/",
      "└─ foundation/",
      "   ├─ backends/",
      "   │  ├─ <能力>/<适配器>/",
      "   │  │  └─ adapter.ts           ← 新增：实现端口 + 导出 adapterSpec",
      "   │  └─ adapters.generated.ts   ← 自动生成：build-adapters",
      "   └─ tests/                     ← 新增/修改：适配器契约测试",
      "",
      "消费方：驾驶舱「项目工作台 › 服务与配置」按 adapterSpec 自动出表单（不用手改）",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "adapter.ts（实现端口 + adapterSpec） → build-adapters → adapters.generated.ts",
      "→ 界面按「能力 → 适配器下拉 → 按字段出表单」→ 项目里创建服务实例",
      "```",
      "",
      "### 步骤",
      "",
      "1. 在 `foundation/backends/<能力>/<适配器>/adapter.ts` 实现端口，导出 `adapterSpec`（身份、字段、哪些字段是 secret）。",
      "2. 驱动与 SDK 只 import 在 `foundation/backends/`；适配器实现端口，不导出业务规则；项目与前端不得直接引用。",
      "3. 重投目录：`node foundation/tools/build-adapters.mjs`。",
      "4. 按 `foundation/文档/规范/测试.md` 补契约测试；不能运行的写清原因，不静默跳过。"
    )),
    seed("atom-adapter-instance", "topic-adapter", 2, "适配器 ≠ 服务实例：配置与绑定是项目数据", text2(
      "### 一句话",
      "",
      "代码适配器回答「支持什么供应商」；项目服务实例回答「这个项目用哪条密钥和配置」，两者不能混。",
      "",
      "### 运作链路",
      "",
      "```text",
      "代码目录 adapters.generated → 项目工作台「服务与配置」选适配器填密钥",
      "→ services 表一条（projectId 归属）→ 绑定到项目用途 → 运行配置引用 from_service_id → 运行时代码读取",
      "```",
      "",
      "### 步骤",
      "",
      "1. 在「项目工作台 › 服务与配置」新增项目服务：选能力与适配器，按字段填名称、配置与密钥（接口 `services.upsert`，必须带 `projectId`）。",
      "2. 把服务实例绑定到项目用途（邮件通道、数据源等）；同项目可多条同能力服务，不自动选默认，名称项目内唯一。",
      "3. 列表与表单默认不下发密钥字段（按 `secret` 类型脱敏）；明文只看显式接口并写审计。",
      "4. 运行代码通过项目配置读取绑定，不写死地址、密钥或供应商；换供应商只加适配器文件、重跑构建，再在页面切换实例。",
      "",
      "### 看到这些就是不对",
      "",
      "- 只在数据库登记某供应商服务，却没有 `adapter.ts` 对应实现（假上架）。",
      "- 把密钥、域名写死在页面或项目代码；或为某个项目在 `foundation/backends/` 写业务规则。"
    )),
    // ---------- 09 统一验收与排错 ----------
    seed("topic-check", null, 10, "统一验收与排错", "改完任何一处都按同一条命令链收口；门禁红时按层定位。", "operations"),
    seed("atom-check-commands", "topic-check", 1, "统一命令与门禁", text2(
      "### 一句话",
      "",
      "日常收口就一条：**先跑对应生成器，再跑 `npm run check`**；交付前加跑 `accept.mjs`。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：不同类型的新增内容各有固定源目录，并对应固定生成物。",
      "",
      "```text",
      "headless-shell/",
      "├─ projects/<项目>/modules/…             ← 改：模块/页面源",
      "│  └─ 生成 → foundation/frontends/web/react/generated/<入口>/",
      "│            ├─ module-registry.generated.ts",
      "│            └─ module-loaders.generated.ts",
      "├─ projects/<项目>/shared/app/…          ← 改：接口/装配源",
      "│  └─ 生成 → projects/<项目>/shared/app/generated/",
      "│            ├─ project.generated.ts",
      "│            └─ server.generated.ts",
      "├─ foundation/backends/<能力>/<适配器>/adapter.ts   ← 改：适配器源",
      "│  └─ 生成 → foundation/backends/adapters.generated.ts",
      "└─ foundation/kernel/design/…            ← 改：图纸/护照/令牌源",
      "   └─ 生成 → foundation/kernel/design/catalog.json",
      "             foundation/frontends/web/react/ui/registry.json",
      "             foundation/frontends/web/react/ui/component-api.json",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "改源目录/声明 → 对应生成器 → verify 七道门禁 → node --test → tsc → npm run check 全绿 → 交付验收",
      "```",
      "",
      "### 命令各自管什么",
      "",
      "- `node foundation/tools/build-loaders.mjs`：模块/页面加载器与装配清单；改了模块、页面目录必跑。",
      "- `node foundation/tools/build-adapters.mjs`：服务适配器目录；新增适配器必跑。",
      "- `node foundation/tools/build-specs.mjs` / `build-component-api.mjs` / `build-docs.mjs` / `build-assets.mjs`：设计资产与文档投影。",
      "- `node verify.mjs`：七道门禁（结构、生成物、模块、契约、架构依赖、设计、文档路径等）。",
      "- `node --test`、`npx tsc --noEmit`：测试与类型；`npm run check` 一条命令全跑。",
      "- `npm run help:verify`：跑架构门禁并把最近各门禁状态记入帮助中心；每方面页显示对应检查项与状态，未通过时给出具体报错和修复步骤；默认内容在代码种子维护，数据库只放覆盖/自建/隐藏增量，用 `npm run help:sync` 校验冗余副本、`npm run help:sync:apply` 清理。",
      "- `node foundation/tools/accept.mjs`：交付前验收（门禁+测试+类型+构建+部署模拟）。"
    )),
    seed("atom-check-failures", "topic-check", 2, "常见报红与反例", text2(
      "### 一句话",
      "",
      "报红先看是哪一层：生成物不同步修生成，目录/导航红修结构，依赖红改回单向导入。",
      "",
      "### 报红对照",
      "",
      "- **生成物不同步**：改了目录或源文件没跑构建 → 重跑对应生成器，不要手改 `generated/`。",
      "- **modules**：缺 `module.ts`、缺 `page.ts`/`view.tsx`、`module.ts` 写了 `pages`、`page.ts` 写了 `id`、id 与目录名不一致。",
      "- **导航不变量**：`children` 套娃或超过三级、叶子缺 `path`/`tool`/`action`、页面里自画导航树。",
      "- **页面模板**：业务页面入口没有组合 `PageShell`/`ListPage`/`FormPage`/`ManagedTable`。",
      "- **design**：硬编码颜色、裸 px（media 行除外）、TSX 内联 `style`、手写键盘或焦点逻辑。",
      "- **architecture**：跨层 import（kernel 引框架、项目引 backends/deploys、shared 引分区、项目互引）。",
      "- **generated/文档路径**：文档路径必须是真实仓库相对路径（如 `projects/cockpit/...`、`foundation/...`）。",
      "",
      "### 收口顺序",
      "",
      "- 修源目录与声明 → 重跑对应生成器 → `npm run check` 全绿 → 需要上线再按发布文档构建；部署与 Git 推送前先确认安全状态。"
    )),
    // ---------- 10 新增接口与权限 ----------
    seed("topic-api", null, 11, "新增接口与权限", "一条接口要登记目录、处理器和（页面直调时的）RPC；权限点与角色共同决定谁能调。", "architecture"),
    seed("atom-api-steps", "topic-api", 1, "新增接口动作步骤", text2(
      "### 一句话",
      "",
      "新增接口 = 业务用例 + 动作目录一条 + 同名处理器；页面走 RPC 时再登记 RPC 方法名与前端方法。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：接口和权限都落在项目的 `shared/` 里，页面只调用 `service` 或 rpc 封装。",
      "",
      "```text",
      "headless-shell/",
      "└─ projects/<项目>/shared/",
      "   ├─ domain/…                     纯规则、类型（需要新实体时改 types.ts）",
      "   ├─ app/",
      "   │  ├─ service.ts                ← 改这里：加业务用例方法",
      "   │  ├─ actions.ts                ← 改这里：DASHBOARD_API_CATALOG（目录）+ DASHBOARD_ACTIONS（处理器）",
      "   │  ├─ account-admin.ts          ← 改这里（需要权限点时）：PERMISSIONS / 角色",
      "   │  ├─ action-access.ts          ← 改这里：项目动作/rpc/壳动作的权限点 + 审计粒度",
      "   │  └─ generated/",
      "   │     ├─ project.generated.ts   ← 自动生成：build-loaders",
      "   │     └─ server.generated.ts    ← 自动生成：build-loaders",
      "   └─ ui/…                         页面调用 service 或走 rpc 的前端封装",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "service.ts 用例 + domain 纯函数 → actions.ts 目录一条 + 处理器一条",
      "→ （页面走 RPC：DASHBOARD_RPC_METHODS + 前端 DashboardService）→ 测试守目录/实现不漂移 → npm run check",
      "```",
      "",
      "### 步骤",
      "",
      "1. 在 `projects/cockpit/shared/app/service.ts` 写服务方法；纯规则下沉到 `shared/domain/` 纯函数；补测试。",
      "2. 在 `projects/cockpit/shared/app/actions.ts` 的 `DASHBOARD_API_CATALOG` 加 `{ name, method, auth, description }`，并在 `DASHBOARD_ACTIONS` 加同名处理器 `{ level, run }`；名字必须两边一致。",
      "3. 页面直调时把方法名加入 `DASHBOARD_RPC_METHODS`，并在前端 `DashboardService` 补同名封装；不改壳代码，组合根经生成物直达项目服务。",
      "4. 跑 `npm run check`；公开目录接口 `list` 会自动列出新动作。",
      "",
      "### 认证级别与错误",
      "",
      "- `public`：无需认证（如 `list`、`help`）；`project-id`：只认 `X-Project-Id`（如 `config`）；`authed`：管理员会话或 AI 口令；`manage`：仅管理员会话。",
      "- 业务错误统一抛 `ActionHttpError(status, message)`：400 参数、401 未认证、403 无权限、404 不存在。"
    )),
    seed("atom-api-permission", "topic-api", 2, "权限点与角色校验", text2(
      "### 一句话",
      "",
      "权限点登记在 `PERMISSIONS`，角色挂权限点；每个动作在 `action-access.ts` 显式声明权限点与审计粒度，壳统一判定（缺策略=拒绝）；前端隐藏按钮不算安全边界。",
      "",
      "### 落点与步骤",
      "",
      "1. 在 `projects/cockpit/shared/app/account-admin.ts` 的 `PERMISSIONS` 加 `{ key, label, group }`，key 用 `资源.动作`（如 `services.manage`、`ledger.write`）；在 `projects/cockpit/shared/app/action-access.ts` 为新动作声明 `{ permission, audit }`（rpc 方法进 `RPC_METHOD_ACCESS`，壳动作进 `SHELL_ACTION_ACCESS`）。",
      "2. 内置角色：`admin` 为 `*` 全权限不可改；`member` 业务面读写；`viewer` 业务面只读。自定义角色由管理员勾选，内置角色不可删、在用角色不可删、至少保留一个管理员。",
      '3. 壳在动作执行前统一调用 `decide(policy, subject, context)`（`@kernel/domain/policy.ts`）：通道分 public / credential（运行面凭证）/ session / self / any；权限点、条件（角色、IP、时段、二次验证、资源归属）、deny 与审计义务都在同一出口；会话首登未改密除"本人动作"外一律拒绝，服务凭证不能进管理面；缺策略直接拒绝。',
      "4. 新增权限点后检查内置 `member`/`viewer` 是否应包含；写动作由壳统一记录成功/失败/拒绝审计（字段含 requestId、actor、project、target、outcome、permission、reason、policy 版本），敏感读（取密钥明文、审计列表）也记成功，metadata 自动脱敏。",
      "5. 行级数据范围在服务边界一次判完（`scope-service.ts`）：项目清单按 `relations` 成员关系裁剪；单项目方法（brief、tasks、ledger、artifact、service…）先判所属项目再执行，越界按 404 返回、不泄露存在性；跨项目聚合对非全量主体直接 403。新增带项目维度的方法必须在 `SERVICE_BINDINGS` 登记（测试守着）。",
      "",
      "### 看到这些就是不对",
      "",
      "- 只在页面上隐藏按钮，服务端接口不校验权限。",
      "- 权限点写死字符串散落各处，不在 `PERMISSIONS` 登记；动作漏写 `action-access.ts` 策略；只在某些路由手写权限判断而分发器无统一拦截；或允许改/删内置 `admin`。",
      '- 只校验权限点不校验数据范围：拿着别人的项目 id 就能读到别人的明细；或者用 403 而不是 404 告诉对方"项目存在但你不能看"。'
    )),
    // ---------- 11 新增数据表与实体 ----------
    seed("topic-data", null, 12, "新增数据表与实体", "每张表一个声明文件，按业务域分目录，生成器自动汇总，迁移独立版本化；实体类型进 domain，经 assembly 注入 DataSource。", "architecture"),
    seed("atom-data-schema", "topic-data", 1, "新增数据表：一表一文件 + 自动登记 + 迁移", text2(
      "### 一句话",
      "",
      "表结构的单一真相源是**每张表自己的声明文件** `projects/cockpit/shared/data/tables/<业务域>/<表名>.table.ts`，不是所有表挤一个文件；`tables.generated.ts` 由生成器自动汇总，禁止手改。新增数据表是一套固定动作，不是只改一个文件。",
      "",
      "### 目录对照（这张表放在整个结构里的位置）",
      "",
      "```text",
      "headless-shell/",
      "├─ projects/cockpit/",
      "│  ├─ shared/domain/types.ts                 ← 实体类型（表字段编译期校验）",
      "│  ├─ shared/data/",
      "│  │  ├─ tables/<业务域>/<表名>.table.ts     ← 主改这里：一表一声明（列/索引/JSON 转换）",
      "│  │  ├─ migrations/<id>.ts                  ← 按需新增：回填、拆行、删列、改类型",
      "│  │  ├─ queries/<业务>.ts                   ← 读路径：条件/排序/分页/统计的 QuerySpec",
      "│  │  ├─ tables.generated.ts                 ← 生成物：表与迁移汇总、指纹、校验和（禁手改）",
      "│  │  ├─ registry.ts                         ← 固定：集合名 → DataSource 适配配置",
      "│  │  └─ ensure-schema.ts                    ← 固定：启动同步（声明式加法 + 版本化迁移）",
      "│  ├─ shared/app/assembly.ts                 ← 对外可读写时：声明 source(集合名)",
      "│  └─ tests/data-schema.test.ts              ← 守装配与表登记一致、禁止别处手写 DDL",
      "└─ foundation/kernel/domain/relational.ts    ← 通用 defineTable / syncTableSchemas / runSchemaMigrations（一般不改）",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "*.table.ts（每表唯一声明）→ build-project-schema 生成 tables.generated.ts",
      "→ ensureHubSchema：表指纹变化时建表/补列/补索引 → 再按 id 顺序执行待迁移 → Turso/SQLite 同一套 SQL",
      "```",
      "",
      "### 新增或修改一张表的完整动作",
      "",
      "1. 在 `projects/cockpit/shared/domain/types.ts` 加/改实体类型。",
      "2. 在 `projects/cockpit/shared/data/tables/<业务域>/<表名>.table.ts` 用 `defineTable<实体类型>({...})` 声明表名、集合名、列映射、索引；壳自管表可省略 `collection`。",
      "3. 只新增表或加可空列：声明式同步会自动建表/补列，不用写迁移；凡回填、拆行、改名、删列、改类型、加约束，在 `shared/data/migrations/<时间序号>-<说明>.ts` 新增迁移。历史迁移已发布不可改，改了校验和会报错。",
      "4. 运行 `npm run gen` 刷新表登记，再跑 `npm run check`。",
      "5. 若需通过 DataSource 读写，在 `shared/app/assembly.ts` 声明 `source('集合名')`；未登记关系表的集合必须列入 `projects/cockpit/tests/data-schema.test.ts` 的 KV 兜底清单，否则测试失败。",
      "6. 补测试（新库完整建表、旧库增量同步、迁移幂等或回滚）；同步更新数据契约与帮助文档。",
      "",
      "### 演进规则",
      "",
      "- 声明式同步只做加法：建表、补列、补索引；不自动删列/改类型。",
      "- 破坏性变更走 expand/contract：先加新列/新表并回填，代码切读新列，最后再用一条迁移收尾。",
      "- 失败原子性：每个迁移与 `schema_migrations` 记录在同一事务，失败整步回滚、不写记录，可重修后重跑。",
      "- 热铁盒等 `assumeSchema` 部署形态启动不跑同步，发布前必须先在目标库执行迁移并通过检查。"
    )),
    seed("atom-data-source", "topic-data", 2, "新增实体与仓储接线", text2(
      "### 一句话",
      "",
      "新增实体 = 实体类型进 `shared/domain/types.ts` + 表声明进 `shared/data/tables/<业务域>/` + 需要 DataSource 时在 `assembly.ts` 声明 `source('集合名')` + 业务经 `DataSource<T>` 端口读写。",
      "",
      "### 运作链路",
      "",
      "```text",
      "domain/types.ts 实体类型 → tables/<业务域>/*.table.ts 声明 → tables.generated.ts 自动登记",
      "→ registry.ts 按集合名映射 → assembly.ts source('集合名') → service 用例 → DataSource 端口 → Turso/SQLite/KV 实现",
      "```",
      "",
      "### 步骤",
      "",
      "1. 领域类型放 `projects/cockpit/shared/domain/types.ts`（纯类型/纯函数）；字段变化同步表声明、业务用例、数据契约与前端。",
      "2. 在 `projects/cockpit/shared/data/tables/<业务域>/<表名>.table.ts` 声明该表，跑 `npm run gen` 自动进入登记；不在装配里手抄 schema。",
      "3. 在 `projects/cockpit/shared/app/assembly.ts` 为集合声明 `source('集合名')`；集合名对应表声明的 `collection`（物理表名可以不同）。",
      "4. 页面与处理器不直接碰数据库连接；驱动与 SDK 只住 `foundation/backends/`；项目不 import `backends`/`deploys`。",
      "5. 旧集合仍走 KV 兜底时，新真表要同时处理读取兼容与迁移，完整迁移后再切读写；KV 兜底清单是显式台账，不允许悄悄兜底。",
      "",
      "### 看到这些就是不对",
      "",
      "- 页面、`actions.ts` 或业务层直接写 `CREATE TABLE`；表清单在多个文件手抄；`tables.generated.ts` 被手改。",
      "- 装配集合既没有表声明，也不在 KV 兜底清单里；改表不更新迁移/测试/数据契约。"
    )),
    seed("atom-data-query", "topic-data", 3, "读路径：条件查询、分页与统计", text2(
      "### 一句话",
      "",
      "带条件/排序/分页/统计的读一律写成 `QuerySpec` / `AggregateSpec`，放 `projects/cockpit/shared/data/queries/<业务>.ts`，由内核 `querySource` / `aggregateSource` 执行：SQL 部署下推数据库，KV/内存部署等价求值，业务代码不判断后端。",
      "",
      "### 目录对照",
      "",
      "```text",
      'projects/cockpit/shared/data/queries/<业务>.ts   ← 只写"查什么"：过滤/关键字/排序/游标/统计',
      "foundation/kernel/domain/query.ts                ← 通用规则：过滤操作符/键集游标/聚合编译（改它先过一致性测试）",
      "foundation/tests/query-parity.test.ts            ← 守 SQL 下推与内存求值逐行一致",
      "```",
      "",
      "### 规则",
      "",
      "- 服务层禁止先 `list()` 再 `filter` / `sort` / 逐条累加：大表会把内存拉爆，也让上下文失去边界。",
      "- 分页用键集游标（排序键 + `id` 兜底），`offset` 只留给小表；翻页中途插入数据不重不漏。",
      "- `like` 的 `%` / `_` 按字面转义；`match` 是多字段、大小写不敏感的关键字检索。",
      "- 字段白名单来自表声明（`fields`）：未知字段、坏游标直接报错，不静默返回全集。",
      "- 跨表报表或复杂 SQL 才写类型化 SQL（`SqlStore`），文件同样放 `queries/`；页面层禁止拼 SQL。",
      "- 返回里的 `engine`（`sql` / `memory`）说明这次实际走了哪条路径，排查性能先看它。",
      "",
      "### 看到这些就是不对",
      "",
      "- 页面或服务里写 `SELECT *` 全表拉取、用 `offset` 翻大表、统计在 JS 里累加。",
      "- 查询字段写错却静默返回全部数据；只在 SQL 路径验证、内存路径没人测。"
    )),
    seed("atom-data-write", "topic-data", 4, "写路径：幂等与版本比较写", text2(
      "### 一句话",
      "",
      "写路径有两道护栏：**可重试的接口由壳统一做幂等**（`Idempotency-Key`，同键只执行一次），**会互相覆盖的读—改—写带版本号比较写**（`expectVersion`，撞车报 409）。两者都在地基规则里，业务动作不需要各写一遍。",
      "",
      "### 目录对照",
      "",
      "```text",
      "foundation/kernel/domain/idempotency.ts         ← 幂等键规则：指纹规范化、重放/409/422 判定、TTL",
      "foundation/kernel/domain/consistency.ts         ← 版本规则：初始版本、自增、比较写、ConflictError(409)",
      "projects/cockpit/shared/app/server-idempotency.ts ← 壳落地：SQL 表抢锁 / KV 兜底，挂在分发器上",
      "projects/cockpit/shared/data/tables/shell/idempotency-key.table.ts ← 幂等记录表",
      "```",
      "",
      "### 规则",
      "",
      "- 幂等键只在写方法上生效，格式 8–128 位字母数字 `._:-`；作用域 = 调用者 + 动作（rpc 到方法）+ 方法。",
      "- 同键同体 → 重放首次响应（`idempotent-replayed: true`）；同键异体 → 422；首次未完成 → 409 + `retry-after`；执行失败 → 释放占位，允许同键重试。",
      '- 版本列只在"不允许丢更新"的实体上加；普通 `save` 版本由库自增，带 `expectVersion` 才做比较写。',
      "- 冲突是正常业务结果：向调用方报 409 并说明期望/当前版本，不吞掉、不自动覆盖。",
      "",
      "### 看到这些就是不对",
      "",
      '- 每个业务动作自己写一套"查重再插入"；用 SELECT 判断唯一性而不靠主键/唯一约束。',
      "- 读—改—写不带版本、后写覆盖先写；或把冲突吞掉当成功返回。",
      "- 幂等键写进 URL 或当业务主键用；读接口也去落幂等记录。"
    )),
    // ---------- 12 新增部署目标与运行形态 ----------
    seed("topic-deploy", null, 13, "新增部署目标与运行形态", "部署目标是组合根并声明能力；换形态或目标只改配置，项目代码不动。", "architecture"),
    seed("atom-deploy-target", "topic-deploy", 1, "新增部署目标", text2(
      "### 一句话",
      "",
      "新增部署目标 = 在 `foundation/deploys/<目标>/` 写组合根（入口 + HTTP 胶水 + 认证会话分发）+ 能力声明 + 打包/冒烟；项目代码零改动。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：部署目标是 `foundation/deploys/` 下的一个目录，由 `shell.config.ts` 选中。",
      "",
      "```text",
      "headless-shell/",
      "├─ shell.config.ts                     ← 改这里：apps 入口 / deploy.target / 前后端轴",
      "├─ foundation/",
      "│  ├─ kernel/compose/ports.ts          ← 改这里：部署形态与能力声明",
      "│  └─ deploys/",
      "│     ├─ full-server/                  （已有部署目标）",
      "│     ├─ hotbox/                       （已有部署目标）",
      "│     ├─ static/                       （已有部署目标）",
      "│     ├─ edge/                         （已有部署目标）",
      "│     └─ <新目标>/                     ← 新增：运行时入口、HTTP 胶水、认证会话分发",
      "│        ├─ server/                    entry.ts / api.ts / normalize.ts",
      "│        └─ build/                     vite.*.config.ts / index.ts",
      "└─ output/<入口>/                      ← 构建产物（不进库）",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "项目声明需要 → shell.config.ts 选 deploy.target / apps → build-loaders 产出 server.generated.ts",
      "→ 目标组合根打包 output/<入口>/ → 本地模拟/线上冒烟",
      "```",
      "",
      "### 步骤",
      "",
      "1. 在 `foundation/deploys/<目标>/` 写运行时入口、HTTP 胶水与产物打包；当前有 `full-server`、`hotbox`、`static`、`edge`。",
      "2. 目标声明提供什么能力（存储、网络、运行时），项目声明需要什么；能力契约在 `foundation/kernel/compose/ports.ts`，构建期不匹配直接报错。",
      "3. 项目源码零引用部署目标；壳通过生成物认识项目，换项目只改 `shell.config.ts` 的 `apps` 与 `deploy.target`。",
      "4. 补齐该目标的平台硬约束文档、本地模拟与冒烟脚本，再在 `shell.config.ts` 启用。",
      "",
      "### 看到这些就是不对",
      "",
      "- 为某个项目放宽部署目标硬约束；把项目符号写死进组合根。",
      "- 手改 `server.generated.ts`，而不是由 `build-loaders.mjs` 生成。"
    )),
    seed("atom-deploy-switch", "topic-deploy", 2, "切换运行形态与发布前核对", text2(
      "### 一句话",
      "",
      "开发与交付分开：开发直接跑源码按目录发现；交付按 `shell.config.ts` 的 `apps` 精确装配到 `output/<入口>/`。",
      "",
      "### 两种项目形态",
      "",
      "- `integrated`（默认）：页面与后端 API/认证同进程同端口，`npm run dev` 直接跑源码，不需要先构建；驾驶舱走这种。",
      "- `separated`：前端与后端独立进程，入口仍是前端端口，`/api/*` 转发后端；后端端口不作第二页面入口。",
      "",
      "### 核对清单",
      "",
      "- 新项目要进交付包：在 `shell.config.ts` 对应入口 `apps.mount` 精确声明；开发入口 `dev` 按 `projects/` 目录自动发现，不写登记表。",
      "- `appShell: true` 全工作区最多一个，由提供项目显式声明，不按 `apps.mount` 顺序猜。",
      "- `npm run deploy:build` 只用于交付，开发态不喂 `output/` 构建产物。",
      "- 上线前跑 `node foundation/tools/accept.mjs`；热铁盒按 `foundation/文档/操作指南/热铁盒部署.md` 打包、模拟、冒烟；部署与 Git 推送前先确认安全状态。"
    )),
    // ---------- 13 性能分面 ----------
    seed("topic-perf", null, 14, "性能分面：页面打开与数据加载", "按页面打开与数据加载链路分面看：并行什么、按需什么、缓存什么、聚合什么，一眼判断哪一段可能慢。", "architecture"),
    seed("atom-perf-pipeline", "topic-perf", 1, "页面打开与数据加载链路", text2(
      "### 一句话",
      "",
      "一次打开 = 资源加载 → 登录态确认 → 页面按需加载 → 页面取数渲染；**该并行的并行、该按需的按需、该缓存的短缓存、该聚合的一次拿全**。",
      "",
      "### 目录对照",
      "",
      "从仓库根往下看：一次页面打开会依次经过这些文件，性能问题按链路逐段定位。",
      "",
      "```text",
      "headless-shell/",
      "├─ foundation/frontends/web/react/",
      "│  ├─ entry/main.tsx                  ← 改这里：窄范围 glob；主题与 runtime/设计并行；运行时一就绪即预热登录态",
      "│  ├─ entry/client-config.ts          ← 改这里：remote 只挂轻量代理；warm 预热 me；项目装配与本地数据源按需加载",
      "│  ├─ shell/mount.tsx                 ← 改这里：页面模块缓存 + 首次骨架 + 渲染错误边界/重试",
      "│  ├─ shell/page-modules.ts           ← 改这里：同一页面只加载一次；失败可重置重试；悬停预取",
      "│  ├─ shell/error-boundary.tsx        ← 改这里：页面级错误隔离，单页出错只替换内容区",
      "│  ├─ shell/frame/NavRow.tsx          ← 改这里：导航悬停/聚焦/触摸时预取目标页面模块",
      "│  ├─ shell/frame/deferred-menu.tsx   ← 改这里：壳层较重菜单库延迟加载，主包不背浮层引擎",
      "│  ├─ ui/recipes/ManagedTable.tsx     ← 改这里：行数多时自动窗口化；大表分页/服务端模式由调用方声明",
      "│  └─ generated/<入口>/",
      "│     ├─ module-loaders.generated.ts  ← 自动生成：build-loaders",
      "│     └─ assembly.generated.ts        ← 自动生成：项目装配懒加载，remote 首屏不带项目服务端代码",
      "├─ foundation/backends/",
      "│  ├─ remote/wire/cache.ts            ← 通用读缓存：TTL 命中 / 并发合并 / 后台刷新 / 写后失效",
      "│  ├─ remote/wire/client.ts           ← 接通用缓存：RPC/管理端读写失效；单次请求超时；429/5xx 退避；上报 rpc 耗时分段",
      "│  └─ kv/auth.ts                      ← 改这里：会话快照：解析身份只读一条记录",
      "├─ foundation/kernel/domain/",
      "│  ├─ perf.ts                         ← 通用性能采样：bootstrap / page / rpc 分段、慢点告警",
      "│  ├─ relational.ts                   ← 关系数据源：可下推的 where/order + limit/offset 直接生成 SQL LIMIT/OFFSET",
      "│  └─ http-security.ts                ← 通用安全响应头基线（nosniff / frame / referrer / permissions）",
      "├─ projects/<项目>/shared/app/",
      "│  ├─ cache-policy.ts                 ← 改这里：声明读方法 TTL、写方法失效目标、跳过缓存项",
      "│  ├─ service.ts                      ← 改这里：workbench 聚合 + 帮助内容服务端短缓存",
      "│  ├─ server-api.ts                   ← 改这里：me 的会话解析/初始化/通道/策略并行，不再串两串往返",
      "│  └─ shared/ui/AuthGate.tsx          ← 项目页面登录门：同一会话记住登录态，切页不闪“检查登录状态”",
      "└─ foundation/deploys/",
      "   ├─ full-server/server/entry.ts     ← 改这里：gzip、ETag/304、/assets 长期强缓存、HTML 协商缓存、安全响应头",
      "   ├─ hotbox/server/api.ts            ← 改这里：assumeSchema 跳过建表探测，响应头/ETag/304 落地",
      "   ├─ static/build/vite.config.ts     ← 改这里：CSS 合并为单文件、依赖预构建，减少首屏请求",
      "   └─ foundation/tools/perf-budget.mjs ← 构建后性能预算门禁：入口 JS / CSS / 最大异步块超预算直接失败",
      "```",
      "",
      "### 运作链路",
      "",
      "```text",
      "打开 URL",
      "→ 静态入口与资源（HTML/JS/CSS，线上走 CDN）",
      "→ initTheme 先同步设主题，同时并行：createRuntime(config) ∥ loadDesign(config)",
      "→ runtime 一就绪即 warm() 预热 admin.me()（与设计样式加载并行）；壳挂载后 AuthGate 与账号栏共用这次 me",
      "→ 页面模块或渲染抛错：只替换内容区并给“重试”，侧栏/标签/外壳保持可用",
      "→ 路由匹配 → 页面模块缓存命中直接渲染；未命中（可提前悬停预取）先显示骨架，再按需 import 当前页 view.tsx",
      "→ 页面取数：TTL 内命中内存直接显示；过期在 stale 窗口先显示旧值并后台刷新；写成功后失效对应缓存",
      "→ 未命中才打接口（优先聚合接口如 workbench，一次返回多块）→ 渲染",
      "```",
      "",
      "### 五个分面，各看什么",
      "",
      "- **页面打开**：入口只带首屏必需代码（项目装配懒加载、remote 不加载本地数据源/项目服务端代码、壳层菜单库延迟加载）；设计 CSS 合成一个样式文件；页面模块只加载一次，已加载/已预取的页面同步渲染，首次进入显示骨架；单页渲染出错由错误边界兜住。",
      "- **登录态**：`admin.me()` 走统一读缓存；登录/退出/改密/角色变更成功后全部失效；同一页面会话记住最近登录态，切页不闪“正在检查登录状态”，后台仍复核一次。",
      "- **数据加载**：首屏优先聚合（`workbench` 一次拿项目/状态/任务/服务/配置）；切页先命中 `cache-policy.ts` 声明的读缓存，避免重复请求。",
      "- **服务端与数据库**：云函数冷启动、会话快照、`assumeSchema`、表索引、批量查询避免 N+1；`RelationalSqlDataSource` 对可下推的过滤/排序与 `limit+offset` 直接 SQL 分页，不把全表拉进内存；多步写入用 `SqlStore.transaction`（SQLite 真事务、Turso baton 事务，抛错自动回滚），避免半截写入；帮助原子等全局低频读在服务端进程内短缓存，写操作立即失效。",
      "- **网络与缓存**：读缓存只放内存、不进 localStorage；项目/参数隔离；写后按策略失效并防止在途旧请求回填；HTTP 层开启 gzip、公开只读接口 ETag/304、构建资源 immutable、入口 HTML 协商缓存；私有接口 no-store；单次请求 15 秒超时中止；429/5xx 退避重试；所有响应经 `planApiResponse` 统一写回安全头、缓存头、cookie、`x-request-id` 与 304，超 1MB 请求体直接返回 413；full-server 对前端深链刷新回退入口 HTML（API/静态文件缺路径仍 404）；热铁盒云函数模块级 API 复用，避免每次请求重装配；敏感接口必须 bypass。"
    )),
    seed("atom-perf-checks", "topic-perf", 2, "性能分面检查清单与反例", text2(
      "### 一句话",
      "",
      "感觉慢时先定位是哪一段慢：**资源下载 / 登录态 / 页面 loader / 页面接口 / 服务端数据库**，再对照对应分面修，不用重复请求或盲加缓存掩盖。",
      "",
      "### 逐面检查清单",
      "",
      "1. **资源与首屏**：Network 看 JS/CSS 总量、请求数与 TTFB；图标按需注册；设计 CSS 单文件；设计样式与 runtime 并行；本地重依赖和项目装配只能动态 import，不进 remote 首屏；主包里不应出现项目 service.ts/helpatom.ts。",
      "2. **登录态**：`/api.node.js?action=me` 首次只发一次（统一读缓存 15 秒 + in-flight 合并；runtime 就绪即预热，me 内部会话/初始化/通道/策略并行）；登录/退出/改密/角色变更后缓存必须清空。",
      "3. **路由与页面**：页面必须由生成的 `module-loaders.generated.ts` 懒加载，并复用同一份页面模块缓存；导航悬停/聚焦触发预取；模块加载失败或渲染抛错只影响内容区并可重试；新增/移动页面后重跑 `build-loaders.mjs`，不要整包静态 import 所有页面，也不要每次渲染重建 lazy 组件。",
      "4. **页面取数**：首屏尽量用聚合接口（如 `workbench`）；读方法在 `cache-policy.ts` 声明 TTL/stale，写方法声明失效目标；新增 RPC 必须同步归类并通过策略覆盖测试。",
      "5. **服务端与数据库**：热铁盒云函数首次访问有冷启动；会话解析读快照、`assumeSchema` 避免每次重跑建表探测；按查询条件建索引（如 ledger 的 `(category, at)`）；可下推的列表查询传 `limit/offset` 让 SQL 分页；涉及多表/多步写入时用 `SqlStore.transaction`，失败必须整组回滚；不要循环里逐条查；全局低频读可加服务端短缓存并写后失效。",
      "6. **网络与发布**：响应开启 gzip（文本/JSON 体积应明显下降）；静态资源带哈希走 immutable 强缓存；HTML 用 no-cache + ETag 协商；公开只读接口 `help` / `help.atoms` 允许短缓存并支持 304；私有接口 `Cache-Control: no-store`；所有部署响应统一走 `planApiResponse`（安全头、缓存头、cookie、304 一处定口径）；请求体超过 1MB 直接 413；请求超时能中止报错而不是无限加载；429 走退避重试；大接口看返回体是否塞了无关字段；构建后 `perf:budget` 检查入口与异步块体积。",
      "",
      "### 看到这些就是不对",
      "",
      "- 每个页面或组件各自请求 `/me`、项目表或配置，导致同一接口并发多次。",
      "- 为了快把业务数据长期缓存在 localStorage/持久层导致切换项目读到旧值；或把密钥/敏感接口（revealProjectServiceSecret、buildConfig）放进缓存。",
      "- 新增写方法没有声明失效目标，写完仍命中旧缓存；或直接改写页面状态绕过统一读缓存。",
      "- 把私有/认证接口设成 public 缓存，或静态资源没有内容哈希却设了 immutable；压缩后仍原样下发大 JSON。",
      "- 在页面里整包 import 其他页面/本地数据源；浏览器主包静态引入项目服务端 assembly/service；切一次页就重建 lazy 并闪一次骨架或“正在检查登录状态”。",
      "- 忽略 429 直接报错，或失败后无退避地连续重试；网络挂起时页面永远停在加载中，没有超时提示。",
      "- 列表接口明明有 limit/offset 却仍 `SELECT *` 拉全表再内存分页；响应缺少安全头基线；构建体积超过预算仍放行。",
      "",
      "### 怎么验",
      "",
      "- 浏览器 Network：记录文档、JS/CSS、`action=me`、首屏业务接口的数量、大小、耗时；冷/热各测一次对比。切页验证：悬停后首开不闪骨架，回访页面同步渲染，切页不闪“正在检查登录状态”。生产构建看 chunk 大小，主包不应随项目数量变大；`npm run build` 末尾的 `perf-budget` 必须全绿（入口 JS 原始 ≤380kB/gzip ≤130kB、CSS 原始 ≤130kB/gzip ≤30kB、单异步块 ≤180kB）。本地开发页可在控制台执行 `__HS_PERF__()` 查看 bootstrap/page/rpc 分段汇总；超过 800ms 自动 console.warn。",
      "- 慢接口先记接口名、耗时、是否首次冷启动、返回体大小；不要用“加缓存”代替定位。",
      "- 结构不回归跑 `npm run check`，交付前跑 `node foundation/tools/accept.mjs`。"
    ))
  ];
}
function createHelpService(deps) {
  const { helpdocs, ids, clock } = deps;
  const helpAtoms = deps.helpAtoms;
  const helpChecks = deps.helpChecks;
  const HELP_ATOMS_CACHE_TTL = 3e4;
  let helpAtomsMemo = null;
  let helpCheckMemo = null;
  let helpDocsMemo = null;
  const clearHelpAtomsMemo = () => {
    helpAtomsMemo = null;
  };
  const clearHelpDocsMemo = () => {
    helpDocsMemo = null;
  };
  async function listHelpAtoms() {
    const base = defaultHelpAtoms(clock);
    const src = helpAtoms;
    if (!src) return base;
    const at = clock.now();
    if (helpAtomsMemo && at >= helpAtomsMemo.at && at - helpAtomsMemo.at < HELP_ATOMS_CACHE_TTL) {
      return helpAtomsMemo.rows;
    }
    const stored = (await src.list()).rows;
    const merged = ensureHelpScopes(mergeHelpAtoms(base, stored));
    helpAtomsMemo = { at, rows: merged };
    return merged;
  }
  return {
    // ---------- 帮助文档（公开可读内容） ----------
    async upsertHelpDoc(input) {
      const all = (await helpdocs.list()).rows;
      const prev = input.id ? await helpdocs.get(input.id) : pickHelpDoc(all, input.scope || "global");
      const next = prev ? updateHelpDoc(prev, input, clock) : createHelpDoc({ ids, clock }, input);
      await helpdocs.save(next);
      clearHelpDocsMemo();
      return next;
    },
    async getHelpDoc(scope = "global") {
      const at = clock.now();
      if (helpDocsMemo && at >= helpDocsMemo.at && at - helpDocsMemo.at < HELP_ATOMS_CACHE_TTL) {
        const hit = helpDocsMemo.byScope.get(scope);
        if (hit) return hit;
      }
      const stored = pickHelpDoc((await helpdocs.list()).rows, scope);
      if (stored) {
        if (!helpDocsMemo) helpDocsMemo = { at, byScope: /* @__PURE__ */ new Map() };
        helpDocsMemo.byScope.set(scope, stored);
        return stored;
      }
      const seeded = createHelpDoc({ ids, clock }, {
        scope: "global",
        title: DEFAULT_HELP_TITLE,
        content: DEFAULT_HELP_CONTENT
      });
      await helpdocs.save(seeded);
      if (!helpDocsMemo) helpDocsMemo = { at, byScope: /* @__PURE__ */ new Map() };
      helpDocsMemo.byScope.set(scope, seeded);
      return seeded;
    },
    // ---------- 帮助原子树（全局一份：人经界面读写，AI 经公开 API 读） ----------
    listHelpAtoms,
    async upsertHelpAtom(input) {
      const src = helpAtoms;
      if (!src) throw new Error("帮助原子存储未装配");
      const base = defaultHelpAtoms(clock);
      const baseById = new Map(base.map((atom) => [atom.id, atom]));
      const stored = input.id ? await src.get(input.id) : null;
      const prev = stored && !stored.deleted ? stored : input.id ? baseById.get(input.id) ?? null : null;
      const storedRows = (await src.list()).rows;
      const current = ensureHelpScopes(mergeHelpAtoms(base, storedRows));
      let next;
      if (prev) {
        const patch = { ...input };
        const targetParent = input.parentId === void 0 ? prev.parentId : input.parentId;
        if (targetParent) {
          patch.scope = resolveHelpScope({ parentId: targetParent, scope: input.scope }, current);
        }
        next = updateHelpAtom(prev, patch, clock);
      } else {
        const scope = resolveHelpScope({ parentId: input.parentId, scope: input.scope }, current);
        const order = input.order ?? nextOrder(current, input.parentId ?? null);
        next = createHelpAtom({ ids, clock }, { ...input, scope, order });
      }
      const baseAtom = baseById.get(next.id);
      if (baseAtom && helpAtomContentEqual(baseAtom, next)) {
        await src.remove(next.id);
      } else {
        await src.save(next);
      }
      clearHelpAtomsMemo();
      return next;
    },
    async moveHelpAtom(id, patch) {
      const src = helpAtoms;
      if (!src) throw new Error("帮助原子存储未装配");
      const base = defaultHelpAtoms(clock);
      const baseById = new Map(base.map((atom) => [atom.id, atom]));
      const stored = await src.get(id);
      const prev = stored && !stored.deleted ? stored : baseById.get(id) ?? null;
      if (!prev) throw new Error(`帮助原子不存在：${id}`);
      const storedRows = (await src.list()).rows;
      const current = ensureHelpScopes(mergeHelpAtoms(base, storedRows));
      const targetParent = patch.parentId === void 0 ? prev.parentId : patch.parentId;
      const scope = targetParent ? resolveHelpScope({ parentId: targetParent }, current) : prev.scope ?? resolveHelpScope({}, current);
      const next = updateHelpAtom(prev, { ...patch, scope }, clock);
      const baseAtom = baseById.get(next.id);
      if (baseAtom && helpAtomContentEqual(baseAtom, next)) await src.remove(next.id);
      else await src.save(next);
      clearHelpAtomsMemo();
      return next;
    },
    async removeHelpAtom(id) {
      const src = helpAtoms;
      if (!src) throw new Error("帮助原子存储未装配");
      const baseAtom = defaultHelpAtoms(clock).find((atom) => atom.id === id);
      if (baseAtom) {
        const stored = await src.get(id);
        await src.save({ ...stored && !stored.deleted ? stored : baseAtom, deleted: true, updatedAt: clock.now() });
      } else {
        await src.remove(id);
      }
      clearHelpAtomsMemo();
    },
    async getHelpTree() {
      const atoms = ensureHelpScopes(await listHelpAtoms());
      let checkRun = null;
      if (helpChecks) {
        const at = clock.now();
        if (helpCheckMemo && at >= helpCheckMemo.at && at - helpCheckMemo.at < HELP_ATOMS_CACHE_TTL) {
          checkRun = helpCheckMemo.run;
        } else {
          try {
            checkRun = await helpChecks.get("latest");
          } catch {
            checkRun = null;
          }
          helpCheckMemo = { at, run: checkRun };
        }
      }
      return {
        scopes: HELP_SCOPES,
        atoms: [...atoms].sort((a, b) => a.order - b.order),
        tree: buildAtomTree(atoms),
        checkRun
      };
    }
  };
}
const GLOBAL_PROJECT_ID = "global";
function createLedgerEntry(deps, input, by) {
  const summary = input.summary.trim();
  const category = input.category.trim();
  const projectId = input.projectId?.trim();
  if (!projectId) throw new Error(`登记流水必须挂项目：projectId 必填（跨项目全局信息填 '${GLOBAL_PROJECT_ID}'）`);
  if (!summary) throw new Error("流水摘要头不能为空");
  if (!category) throw new Error("流水类别不能为空");
  const status = input.status ? validLedgerStatus(input.status) : void 0;
  return {
    id: deps.ids.newId(),
    // 第一维度：项目外键（按项目分类，项目的方方面面都挂在项目下）
    projectId,
    // 范式：条目存类别外键（categoryId），类别名由类别表关联，不冗余存储
    category: categoryId(category),
    subject: input.subject?.trim() || "global",
    summary,
    content: input.content ?? "",
    by,
    at: deps.clock.now(),
    status,
    refId: input.refId?.trim() || void 0
  };
}
const LEDGER_STATUSES = ["open", "doing", "done"];
function validLedgerStatus(status) {
  if (!LEDGER_STATUSES.includes(status)) {
    throw new Error(`非法流水状态"${status}"——只允许 ${LEDGER_STATUSES.join("/")}`);
  }
  return status;
}
function advanceLedgerStatus(current, next) {
  const target = validLedgerStatus(next);
  if (current === target) throw new Error(`状态已是 ${target}，无需重复推进`);
  const order = LEDGER_STATUSES.indexOf(target);
  const cur = current ? LEDGER_STATUSES.indexOf(current) : -1;
  if (order <= cur) {
    throw new Error(`状态只许前进（open→doing→done，可跳步）：不允许 ${current ?? "（无状态）"} → ${target}`);
  }
  return target;
}
function categoryId(name) {
  return `cat_${encodeURIComponent(name)}`;
}
function createLedgerCategoryReg(deps, name, description) {
  return { id: categoryId(name), name, description, updatedAt: deps.clock.now() };
}
function ledgerIdsToRemove(rows, rule, now, protectedIds) {
  if (!rule || rule.value <= 0) return [];
  const candidates = [...rows].sort((a, b) => b.at - a.at);
  const removable = (r) => !protectedIds?.has(r.id);
  if (rule.kind === "count") return candidates.slice(rule.value).filter(removable).map((r) => r.id);
  const cutoff = now - rule.value * 24 * 60 * 60 * 1e3;
  return candidates.filter((r) => r.at < cutoff && removable(r)).map((r) => r.id);
}
function metricName(m) {
  return m.as ?? `${m.kind}_${m.field ?? "all"}`;
}
const IDENT = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_LIMIT = 1e3;
const DEFAULT_LIMIT = 100;
class QueryError extends Error {
}
function assertIdent(name, what) {
  if (!IDENT.test(name)) throw new QueryError(`${what}不合法：${name}`);
  return name;
}
function clampLimit(limit, fallback = DEFAULT_LIMIT) {
  if (limit == null || !Number.isFinite(limit)) return fallback;
  return Math.max(1, Math.min(MAX_LIMIT, Math.trunc(limit)));
}
function resolveField(resolve, field) {
  const hit = resolve(field);
  if (!hit) throw new QueryError(`字段不支持查询：${field}`);
  return { col: assertIdent(hit.col, "列名"), encode: hit.encode };
}
function encodeValue(col, value) {
  if (value === void 0) return null;
  return col.encode ? col.encode(value) : value;
}
function escapeLike(term) {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`);
}
function compileFilters(filters, resolve) {
  const parts = [];
  const params = [];
  for (const f of filters ?? []) {
    const col = resolveField(resolve, f.field);
    const c = col.col;
    switch (f.op) {
      case "eq":
        parts.push(`${c} = ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "ne":
        parts.push(`${c} IS NOT ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "gt":
        parts.push(`${c} > ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "gte":
        parts.push(`${c} >= ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "lt":
        parts.push(`${c} < ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "lte":
        parts.push(`${c} <= ?`);
        params.push(encodeValue(col, f.value));
        break;
      case "in": {
        const list = Array.isArray(f.value) ? f.value : [f.value];
        if (!list.length) {
          parts.push("1 = 0");
          break;
        }
        parts.push(`${c} IN (${list.map(() => "?").join(", ")})`);
        for (const v of list) params.push(encodeValue(col, v));
        break;
      }
      case "between": {
        const pair = Array.isArray(f.value) ? f.value : [];
        if (pair.length !== 2) throw new QueryError(`between 需要两个值：${f.field}`);
        parts.push(`${c} BETWEEN ? AND ?`);
        params.push(encodeValue(col, pair[0]), encodeValue(col, pair[1]));
        break;
      }
      case "like": {
        parts.push(`${c} LIKE ? ESCAPE '\\'`);
        params.push(`%${escapeLike(String(f.value ?? ""))}%`);
        break;
      }
      case "notLike": {
        parts.push(`${c} NOT LIKE ? ESCAPE '\\'`);
        params.push(`%${escapeLike(String(f.value ?? ""))}%`);
        break;
      }
      case "prefix": {
        parts.push(`${c} LIKE ? ESCAPE '\\'`);
        params.push(`${escapeLike(String(f.value ?? ""))}%`);
        break;
      }
      case "isNull":
        parts.push(`${c} IS NULL`);
        break;
      case "notNull":
        parts.push(`${c} IS NOT NULL`);
        break;
      case "isEmpty":
        parts.push(`(${c} IS NULL OR ${c} = '')`);
        break;
      case "isNotEmpty":
        parts.push(`(${c} IS NOT NULL AND ${c} != '')`);
        break;
      default:
        throw new QueryError(`不支持的过滤操作：${String(f.op)}`);
    }
  }
  return { sql: parts.join(" AND "), params };
}
function compileMatch(match, resolve) {
  const term = match?.term?.trim();
  if (!match || !term) return { sql: "", params: [] };
  if (!match.fields.length) throw new QueryError("match.fields 不能为空");
  const parts = [];
  const params = [];
  for (const field of match.fields) {
    const col = resolveField(resolve, field);
    parts.push(`LOWER(${col.col}) LIKE ? ESCAPE '\\'`);
    params.push(`%${escapeLike(term.toLowerCase())}%`);
  }
  return { sql: `(${parts.join(" OR ")})`, params };
}
function compileSorts(sorts, resolve) {
  const fields = [];
  const directions = [];
  const parts = [];
  for (const s of sorts ?? []) {
    const col = resolveField(resolve, s.field);
    fields.push(s.field);
    directions.push(s.direction);
    parts.push(`${col.col} ${s.direction === "desc" ? "DESC" : "ASC"}`);
  }
  if (!fields.includes("id")) {
    fields.push("id");
    directions.push("asc");
    parts.push("id ASC");
  }
  return { sql: parts.join(", "), fields, directions };
}
function encodeCursor(values) {
  const text2 = JSON.stringify(values.map((v) => v === void 0 ? null : v));
  return base64UrlEncode(text2);
}
function decodeCursor(cursor) {
  if (!cursor) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(cursor));
    return Array.isArray(parsed) ? parsed : null;
  } catch {
    throw new QueryError("游标不合法（可能来自旧版本或不同排序，请从第一页重新查询）");
  }
}
function base64UrlEncode(text2) {
  const bytes = new TextEncoder().encode(text2);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function base64UrlDecode(token) {
  const padded = token.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded.padEnd(Math.ceil(padded.length / 4) * 4, "="));
  const bytes = new Uint8Array([...binary].map((c) => c.charCodeAt(0)));
  return new TextDecoder().decode(bytes);
}
function compileKeyset(sorts, cursor, resolve) {
  if (sorts.length !== cursor.length) throw new QueryError("游标与排序不匹配（请从第一页重新查询）");
  const cols = sorts.map((s) => resolveField(resolve, s.field));
  const branches = [];
  const params = [];
  for (let i = 0; i < sorts.length; i += 1) {
    const eqs = [];
    for (let j = 0; j < i; j += 1) {
      eqs.push(`${cols[j].col} IS ?`);
    }
    const dir = sorts[i].direction === "desc" ? "<" : ">";
    const cmp = cursor[i] == null ? `${cols[i].col} IS NOT NULL` : `${cols[i].col} ${dir} ?`;
    branches.push(`(${[...eqs, cmp].join(" AND ")})`);
    for (let j = 0; j < i; j += 1) params.push(cols[j].encode ? cols[j].encode(cursor[j]) : cursor[j]);
    if (cursor[i] != null) params.push(cols[i].encode ? cols[i].encode(cursor[i]) : cursor[i]);
  }
  return { sql: `(${branches.join(" OR ")})`, params };
}
function asComparable(value) {
  return value === void 0 ? null : value;
}
function compareValues$1(a, b) {
  const x = asComparable(a);
  const y = asComparable(b);
  if (x === y) return 0;
  if (x === null) return -1;
  if (y === null) return 1;
  if (typeof x === "number" && typeof y === "number") return x < y ? -1 : 1;
  return String(x) < String(y) ? -1 : 1;
}
function matchesFilter(row, filter) {
  const v = asComparable(row[filter.field]);
  switch (filter.op) {
    case "eq":
      return compareValues$1(v, filter.value) === 0;
    case "ne":
      return compareValues$1(v, filter.value) !== 0;
    case "gt":
      return compareValues$1(v, filter.value) > 0;
    case "gte":
      return compareValues$1(v, filter.value) >= 0;
    case "lt":
      return compareValues$1(v, filter.value) < 0;
    case "lte":
      return compareValues$1(v, filter.value) <= 0;
    case "in": {
      const list = Array.isArray(filter.value) ? filter.value : [filter.value];
      return list.some((candidate) => compareValues$1(v, candidate) === 0);
    }
    case "between": {
      const pair = Array.isArray(filter.value) ? filter.value : [];
      return pair.length === 2 && compareValues$1(v, pair[0]) >= 0 && compareValues$1(v, pair[1]) <= 0;
    }
    case "like":
      return v != null && String(v).toLowerCase().includes(String(filter.value ?? "").toLowerCase());
    case "notLike":
      return !(v != null && String(v).toLowerCase().includes(String(filter.value ?? "").toLowerCase()));
    case "prefix":
      return v != null && String(v).toLowerCase().startsWith(String(filter.value ?? "").toLowerCase());
    case "isNull":
      return v === null;
    case "notNull":
      return v !== null;
    case "isEmpty":
      return v === null || v === "";
    case "isNotEmpty":
      return v !== null && v !== "";
    default:
      throw new QueryError(`不支持的过滤操作：${String(filter.op)}`);
  }
}
function matchesSpec(row, spec) {
  const andOk = (spec.filters ?? []).every((f) => matchesFilter(row, f));
  if (!andOk) return false;
  const orList = spec.orFilters ?? [];
  if (orList.length > 0 && !orList.some((f) => matchesFilter(row, f))) return false;
  const term = spec.match?.term?.trim().toLowerCase();
  if (!spec.match || !term) return true;
  return spec.match.fields.some((field) => String(asComparable(row[field]) ?? "").toLowerCase().includes(term));
}
function sortRows(rows, sorts) {
  return [...rows].sort((a, b) => {
    for (const s of sorts) {
      const cmp = compareValues$1(a[s.field], b[s.field]);
      if (cmp !== 0) return s.direction === "desc" ? -cmp : cmp;
    }
    return 0;
  });
}
function afterCursor(row, sorts, cursor) {
  for (let i = 0; i < sorts.length; i += 1) {
    const cmp = compareValues$1(row[sorts[i].field], cursor[i]);
    if (cmp === 0) continue;
    return sorts[i].direction === "desc" ? cmp < 0 : cmp > 0;
  }
  return false;
}
function assertKnownFields(spec, scope) {
  const allowed = scope?.fields;
  if (!allowed) return;
  const known = new Set(allowed);
  const check2 = (field) => {
    if (!known.has(field)) throw new QueryError(`字段不支持查询：${field}`);
  };
  for (const f of spec.filters ?? []) check2(f.field);
  for (const f of spec.orFilters ?? []) check2(f.field);
  for (const s of spec.sort ?? []) check2(s.field);
  for (const field of spec.match?.fields ?? []) check2(field);
  for (const field of spec.groupBy ?? []) check2(field);
  for (const m of spec.metrics ?? []) if (m.field) check2(m.field);
}
function runQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope);
  const limit = clampLimit(spec.limit);
  const sorts = [...spec.sort ?? []];
  if (!sorts.some((s) => s.field === "id")) sorts.push({ field: "id", direction: "asc" });
  const cursor = decodeCursor(spec.cursor);
  let out = rows.filter((r) => matchesSpec(r, spec));
  out = sortRows(out, sorts);
  if (cursor) {
    if (cursor.length !== sorts.length) throw new QueryError("游标与排序不匹配（请从第一页重新查询）");
    out = out.filter((r) => afterCursor(r, sorts, cursor));
  } else if (spec.offset != null) {
    out = out.slice(Math.max(0, Math.trunc(spec.offset)));
  }
  const page = out.slice(0, limit);
  const nextCursor = out.length > limit ? encodeCursor(sorts.map((s) => page[page.length - 1][s.field])) : void 0;
  return { rows: page, nextCursor, engine: "memory" };
}
function computeMetrics(rows, metricSpecs) {
  const metrics = {};
  for (const m of metricSpecs) {
    const name = metricName(m);
    const values = rows.map((r) => asComparable(r[m.field ?? ""]));
    switch (m.kind) {
      case "count":
        metrics[name] = rows.length;
        break;
      case "countDistinct":
        metrics[name] = new Set(values.filter((v) => v !== null).map(String)).size;
        break;
      case "sum": {
        const nums = values.filter((v) => typeof v === "number");
        metrics[name] = nums.length ? nums.reduce((a, b) => a + b, 0) : null;
        break;
      }
      case "avg": {
        const nums = values.filter((v) => typeof v === "number");
        metrics[name] = nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
        break;
      }
      case "min": {
        const nums = values.filter((v) => v !== null);
        metrics[name] = nums.length ? nums.reduce((a, b) => compareValues$1(a, b) <= 0 ? a : b) : null;
        break;
      }
      case "max": {
        const nums = values.filter((v) => v !== null);
        metrics[name] = nums.length ? nums.reduce((a, b) => compareValues$1(a, b) >= 0 ? a : b) : null;
        break;
      }
      default:
        throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  }
  return metrics;
}
function runAggregateInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope);
  const groupBy = spec.groupBy ?? [];
  const buckets = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const record = row;
    if (!matchesSpec(record, spec)) continue;
    const keyValues = groupBy.map((field) => asComparable(record[field]));
    const key = JSON.stringify(keyValues);
    const bucket = buckets.get(key) ?? { keys: Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]])), rows: [] };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  if (!groupBy.length && !buckets.size) buckets.set("[]", { keys: {}, rows: [] });
  const ordered = [...buckets.values()].sort((a, b) => {
    for (const field of groupBy) {
      const cmp = compareValues$1(a.keys[field], b.keys[field]);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  return ordered.map(({ keys, rows: bucketRows }) => ({ keys, metrics: computeMetrics(bucketRows, spec.metrics) }));
}
function normalizeGroupedSpec(spec) {
  if (!Array.isArray(spec.groupBy) || spec.groupBy.length === 0) throw new QueryError("分组查询至少需要一个分组字段");
  const sorts = [...spec.sort ?? []];
  if (!sorts.some((s) => s.field === "id")) sorts.push({ field: "id", direction: "asc" });
  return { groupBy: spec.groupBy, metrics: spec.metrics ?? [], sorts, limit: clampLimit(spec.limit) };
}
function runGroupedQueryInMemory(rows, spec, scope) {
  assertKnownFields(spec, scope);
  const { groupBy, metrics: metricSpecs, sorts, limit } = normalizeGroupedSpec(spec);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== groupBy.length) throw new QueryError("游标与分组字段不匹配（请从第一页重新查询）");
  const groupSorts = groupBy.map((field) => ({ field, direction: "asc" }));
  const buckets = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const record = row;
    if (!matchesSpec(record, spec)) continue;
    const keyValues = groupBy.map((field) => asComparable(record[field]));
    const keyRecord = Object.fromEntries(groupBy.map((field, i) => [field, keyValues[i]]));
    if (cursor && !afterCursor(keyRecord, groupSorts, cursor)) continue;
    const key = JSON.stringify(keyValues);
    const bucket = buckets.get(key) ?? { keys: keyRecord, keyValues, rows: [] };
    bucket.rows.push(row);
    buckets.set(key, bucket);
  }
  const ordered = [...buckets.values()].sort((a, b) => {
    for (let i = 0; i < groupBy.length; i += 1) {
      const cmp = compareValues$1(a.keyValues[i], b.keyValues[i]);
      if (cmp !== 0) return cmp;
    }
    return 0;
  });
  const hasMore = ordered.length > limit;
  const page = ordered.slice(0, limit).map((bucket) => {
    const groupRows = sortRows(bucket.rows, sorts);
    return {
      keys: bucket.keys,
      count: groupRows.length,
      metrics: computeMetrics(groupRows, metricSpecs),
      rows: groupRows
    };
  });
  const last = page[page.length - 1];
  const nextCursor = hasMore && last ? encodeCursor(groupBy.map((field) => last.keys[field])) : void 0;
  return { groups: page, nextCursor, engine: "memory" };
}
function runKeyQueryInMemory(rows, spec = {}, scope) {
  assertKnownFields(spec, scope);
  const limit = clampLimit(spec.limit);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== 1) throw new QueryError("游标与键查询不匹配（请从第一页重新查询）");
  let ids = rows.filter((row) => matchesSpec(row, spec)).map((row) => row.id).sort((a, b) => compareValues$1(a, b));
  if (cursor) ids = ids.filter((id) => compareValues$1(id, cursor[0]) > 0);
  const page = ids.slice(0, limit);
  const nextCursor = ids.length > limit && page.length > 0 ? encodeCursor([page[page.length - 1]]) : void 0;
  return { ids: page, nextCursor, engine: "memory" };
}
async function querySource(source, spec = {}) {
  if (source.select) return source.select(spec);
  const all = await source.list();
  return runQueryInMemory(all.rows, spec, { fields: source.fields });
}
async function aggregateSource(source, spec) {
  if (source.aggregate) return source.aggregate(spec);
  const all = await source.list();
  return runAggregateInMemory(all.rows, spec, { fields: source.fields });
}
async function groupedQuerySource(source, spec) {
  if (source.selectGrouped) return source.selectGrouped(spec);
  const all = await source.list();
  return runGroupedQueryInMemory(all.rows, spec, { fields: source.fields });
}
async function queryKeysSource(source, spec = {}) {
  if (source.selectKeys) return source.selectKeys(spec);
  const all = await source.list();
  return runKeyQueryInMemory(all.rows, spec, { fields: source.fields });
}
function compileFilterClause(filters, orFilters, resolve) {
  const and = compileFilters(filters, resolve);
  const ors = (orFilters ?? []).map((f) => compileFilters([f], resolve));
  const orSql = ors.length ? `(${ors.map((o) => o.sql).join(" OR ")})` : "";
  return {
    sql: [and.sql, orSql].filter(Boolean).join(" AND "),
    params: [...and.params, ...ors.flatMap((o) => o.params)]
  };
}
function compileQuerySelect(table2, spec, resolve) {
  assertIdent(table2, "表名");
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
  const match = compileMatch(spec.match, resolve);
  const where = [filters.sql, match.sql].filter(Boolean).join(" AND ");
  const sorts = [...spec.sort ?? []];
  if (!sorts.some((s) => s.field === "id")) sorts.push({ field: "id", direction: "asc" });
  const order = compileSorts(sorts, resolve);
  const cursor = decodeCursor(spec.cursor);
  const keyset = cursor ? compileKeyset(order.fields.map((field) => sorts.find((s) => s.field === field)), cursor, resolve) : null;
  const conditions = [where, keyset?.sql].filter(Boolean).join(" AND ");
  const limit = clampLimit(spec.limit);
  const offset = !cursor && spec.offset != null ? Math.max(0, Math.trunc(spec.offset)) : null;
  const sql = `SELECT * FROM ${table2}${conditions ? ` WHERE ${conditions}` : ""} ORDER BY ${order.sql} LIMIT ?${offset != null ? " OFFSET ?" : ""}`;
  return {
    sql,
    params: [...filters.params, ...match.params, ...keyset?.params ?? [], limit + 1, ...offset != null ? [offset] : []],
    sorts: order.fields.map((field, i) => ({ field, direction: order.directions[i] }))
  };
}
function compileAggregateSelect(table2, spec, resolve) {
  assertIdent(table2, "表名");
  if (!spec.metrics.length) throw new QueryError("聚合至少需要一个统计项");
  const groupFields = spec.groupBy ?? [];
  const groupCols = groupFields.map((field) => resolveField(resolve, field).col);
  const metricSql = spec.metrics.map((m) => {
    const name = assertIdent(metricName(m), "统计列名");
    const col = m.field ? resolveField(resolve, m.field).col : "*";
    switch (m.kind) {
      case "count":
        return `COUNT(${col}) AS ${name}`;
      case "countDistinct":
        return `COUNT(DISTINCT ${col}) AS ${name}`;
      case "sum":
        return `SUM(${col}) AS ${name}`;
      case "avg":
        return `AVG(${col}) AS ${name}`;
      case "min":
        return `MIN(${col}) AS ${name}`;
      case "max":
        return `MAX(${col}) AS ${name}`;
      default:
        throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  });
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
  const match = compileMatch(spec.match, resolve);
  const where = [filters.sql, match.sql].filter(Boolean).join(" AND ");
  const select = [...groupCols, ...metricSql].join(", ");
  const group = groupCols.length ? ` GROUP BY ${groupCols.join(", ")} ORDER BY ${groupCols.map((col) => `${col} ASC`).join(", ")}` : "";
  const sql = `SELECT ${select} FROM ${table2}${where ? ` WHERE ${where}` : ""}${group}`;
  return { sql, params: [...filters.params, ...match.params] };
}
function compileGroupedSelect(table2, spec, resolve) {
  assertIdent(table2, "表名");
  const { groupBy, metrics, sorts, limit } = normalizeGroupedSpec(spec);
  const groupCols = groupBy.map((field) => resolveField(resolve, field).col);
  const metricNames = metrics.map((m) => assertIdent(metricName(m), "统计列名"));
  const metricSql = metrics.map((m, index) => {
    const name = metricNames[index];
    const col = m.field ? resolveField(resolve, m.field).col : "*";
    switch (m.kind) {
      case "count":
        return `COUNT(${col}) AS ${name}`;
      case "countDistinct":
        return `COUNT(DISTINCT ${col}) AS ${name}`;
      case "sum":
        return `SUM(${col}) AS ${name}`;
      case "avg":
        return `AVG(${col}) AS ${name}`;
      case "min":
        return `MIN(${col}) AS ${name}`;
      case "max":
        return `MAX(${col}) AS ${name}`;
      default:
        throw new QueryError(`不支持的统计：${String(m.kind)}`);
    }
  });
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
  const match = compileMatch(spec.match, resolve);
  const baseWhere = [filters.sql, match.sql].filter(Boolean).join(" AND ");
  const baseParams = [...filters.params, ...match.params];
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== groupBy.length) throw new QueryError("游标与分组字段不匹配（请从第一页重新查询）");
  const keyset = cursor ? compileKeyset(groupBy.map((field) => ({ field, direction: "asc" })), cursor, resolve) : null;
  const where = [baseWhere, keyset?.sql].filter(Boolean).join(" AND ");
  const params = [...baseParams, ...keyset?.params ?? []];
  const select = [...groupCols, "COUNT(*) AS __hs_count", ...metricSql].join(", ");
  const sql = `SELECT ${select} FROM ${table2}${where ? ` WHERE ${where}` : ""} GROUP BY ${groupCols.join(", ")} ORDER BY ${groupCols.map((col) => `${col} ASC`).join(", ")} LIMIT ?`;
  params.push(limit + 1);
  return {
    sql,
    params,
    limit,
    groupFields: groupBy,
    groupCols,
    metricNames,
    rowsSqlFor(groups) {
      if (groups.length === 0) return null;
      const tupleSqls = [];
      const tupleParams = [];
      for (const keys of groups) {
        const parts = [];
        for (const field of groupBy) {
          const col = resolveField(resolve, field);
          parts.push(`${col.col} IS ?`);
          tupleParams.push(encodeValue(col, keys[field]));
        }
        tupleSqls.push(`(${parts.join(" AND ")})`);
      }
      const rowWhere = [baseWhere, `(${tupleSqls.join(" OR ")})`].filter(Boolean).join(" AND ");
      const order = compileSorts(sorts, resolve);
      return {
        sql: `SELECT * FROM ${table2} WHERE ${rowWhere} ORDER BY ${order.sql}`,
        params: [...baseParams, ...tupleParams]
      };
    }
  };
}
function compileKeySelect(table2, spec, resolve) {
  assertIdent(table2, "表名");
  const filters = compileFilterClause(spec.filters, spec.orFilters, resolve);
  const match = compileMatch(spec.match, resolve);
  const cursor = decodeCursor(spec.cursor);
  if (cursor && cursor.length !== 1) throw new QueryError("游标与键查询不匹配（请从第一页重新查询）");
  const keyset = cursor ? compileKeyset([{ field: "id", direction: "asc" }], cursor, resolve) : null;
  const where = [filters.sql, match.sql, keyset?.sql].filter(Boolean).join(" AND ");
  const idCol = resolveField(resolve, "id");
  const limit = clampLimit(spec.limit);
  const sql = `SELECT ${idCol.col} AS __hs_id FROM ${table2}${where ? ` WHERE ${where}` : ""} ORDER BY ${idCol.col} ASC LIMIT ?`;
  return { sql, params: [...filters.params, ...match.params, ...keyset?.params ?? [], limit + 1] };
}
const LEDGER_SEARCH_FIELDS = ["summary", "content", "subject", "by"];
function dimensionFilter(field, single, multi) {
  const unique = multi?.length ? [...new Set(multi)] : [];
  if (single && unique.length) return { field, op: "in", value: unique.includes(single) ? [single] : [] };
  if (single) return { field, op: "eq", value: single };
  if (unique.length) return { field, op: "in", value: unique };
  return void 0;
}
function ledgerWhereSpec(input) {
  const filters = [];
  if (input.projectId) filters.push({ field: "projectId", op: "eq", value: input.projectId });
  const categoryFilter = dimensionFilter("category", input.category, input.categories);
  const statusFilter = dimensionFilter("status", input.status, input.statuses);
  const term = input.q?.trim();
  const match = term ? { fields: [...LEDGER_SEARCH_FIELDS], term } : void 0;
  if (input.filterLogic === "or" && categoryFilter && statusFilter) {
    if (input.subject) filters.push({ field: "subject", op: "eq", value: input.subject });
    return { filters, orFilters: [categoryFilter, statusFilter], match };
  }
  if (categoryFilter) filters.push(categoryFilter);
  if (input.subject) filters.push({ field: "subject", op: "eq", value: input.subject });
  if (statusFilter) filters.push(statusFilter);
  return { filters, match };
}
function ledgerSearchSpec(input) {
  const where = ledgerWhereSpec(input);
  return {
    ...where,
    sort: input.sort?.length ? input.sort : [{ field: "at", direction: "desc" }],
    limit: input.limit ?? 50,
    offset: input.offset,
    cursor: input.cursor
  };
}
async function searchLedgerEntries(source, input) {
  return querySource(source, ledgerSearchSpec(input));
}
async function countLedgerEntries(source, input) {
  const where = ledgerWhereSpec(input);
  const rows = await aggregateSource(source, {
    ...where,
    metrics: [{ kind: "count", as: "total" }]
  });
  return Number(rows[0]?.metrics.total ?? 0);
}
async function groupLedgerEntries(source, input) {
  const where = ledgerWhereSpec(input);
  const spec = ledgerSearchSpec(input);
  return groupedQuerySource(source, {
    ...where,
    groupBy: [input.groupBy],
    sort: spec.sort,
    limit: input.limit ?? 50,
    cursor: input.cursor
  });
}
async function listLedgerEntryIds(source, input) {
  const where = ledgerWhereSpec(input);
  const ids = [];
  let cursor;
  let engine = "memory";
  for (let guard = 0; guard < 1e4; guard += 1) {
    const page = await queryKeysSource(source, { ...where, limit: 1e3, cursor });
    ids.push(...page.ids);
    engine = page.engine;
    cursor = page.nextCursor;
    if (!cursor) break;
  }
  return { ids, engine };
}
async function ledgerStatsByCategory(source, projectId) {
  const rows = await aggregateSource(source, {
    filters: projectId ? [{ field: "projectId", op: "eq", value: projectId }] : [],
    groupBy: ["category", "status"],
    metrics: [{ kind: "count", as: "count" }]
  });
  const out = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const category = String(row.keys.category ?? "");
    const stats = out.get(category) ?? { open: 0, doing: 0, done: 0, total: 0 };
    const count = row.metrics.count ?? 0;
    stats.total += count;
    const status = row.keys.status;
    if (status === "open" || status === "doing" || status === "done") stats[status] += count;
    out.set(category, stats);
  }
  return out;
}
async function ledgerCategoryUsageAgg(source, projectId) {
  const rows = await aggregateSource(source, {
    filters: projectId ? [{ field: "projectId", op: "eq", value: projectId }] : [],
    groupBy: ["category"],
    metrics: [
      { kind: "count", as: "count" },
      { kind: "min", field: "at", as: "firstAt" },
      { kind: "max", field: "at", as: "lastAt" }
    ]
  });
  const out = /* @__PURE__ */ new Map();
  for (const row of rows) {
    out.set(String(row.keys.category ?? ""), {
      count: row.metrics.count ?? 0,
      firstAt: Number(row.metrics.firstAt ?? 0),
      lastAt: Number(row.metrics.lastAt ?? 0)
    });
  }
  return out;
}
const LEDGER_TABLE_FIELDS = /* @__PURE__ */ new Set(["id", "projectId", "category", "subject", "summary", "content", "by", "at", "status", "refId"]);
const LEDGER_STATUS_LABELS = { open: "待办", doing: "处理中", done: "完成" };
function createLedgerService(deps) {
  const { ledger, ledgerCategories, ids, clock, logger, requireProject } = deps;
  const protectedLedgerIds = (rows) => new Set(rows.map((r) => r.refId).filter((v) => Boolean(v)));
  const reportDanglingFollowups = async () => {
    const defectReg = await ledgerCategories.get(categoryId("问题缺陷"));
    if (!defectReg) return;
    const rows = (await ledger.list()).rows;
    const alive = new Set(rows.map((r) => r.id));
    const dangling = rows.filter((r) => r.refId && !alive.has(r.refId));
    for (const d of dangling) {
      if (rows.some((r) => r.category === defectReg.id && r.summary.includes(d.id))) continue;
      const entry = createLedgerEntry({ ids, clock }, {
        projectId: d.projectId ?? GLOBAL_PROJECT_ID,
        category: "问题缺陷",
        subject: d.subject ?? "cockpit",
        summary: `跟进悬空：${d.id} 指向的原条 ${d.refId} 不存在`,
        content: `跟进条「${d.summary}」的 refId 指向已被清扫的原条——多为并发清扫竞态（引用保留之外的极窄窗口）。处置：人工核对跟进内容，需要则重挂新跟进或归档。`
      }, "AI");
      await ledger.save(entry);
    }
  };
  const sweepCategory = async (category) => {
    const reg = await ledgerCategories.get(categoryId(category));
    if (!reg?.rule) return;
    const all = (await ledger.list()).rows;
    const rows = all.filter((r) => r.category === categoryId(category));
    for (const id of ledgerIdsToRemove(rows, reg.rule, clock.now(), protectedLedgerIds(all))) await ledger.remove(id);
    await reportDanglingFollowups();
  };
  function ledgerQueryInput(query) {
    const sorts = query.sort?.length ? query.sort.map((rule) => {
      if (!LEDGER_TABLE_FIELDS.has(rule.field)) throw new Error(`不支持的台账排序字段：${rule.field}`);
      return { field: rule.field, direction: rule.direction };
    }) : void 0;
    return {
      projectId: query.projectId,
      category: query.category ? categoryId(query.category) : void 0,
      categories: query.categories?.length ? query.categories.map(categoryId) : void 0,
      subject: query.subject,
      status: query.status,
      statuses: query.statuses,
      filterLogic: query.filterLogic,
      q: query.q,
      limit: query.limit,
      sort: sorts,
      offset: "offset" in query ? query.offset : void 0,
      cursor: query.cursor
    };
  }
  function categoryNames(categories) {
    return new Map(categories.map((c) => [c.id, c.name]));
  }
  function mapRows(rows, names) {
    return rows.map((e) => ({ ...e, categoryName: names.get(e.category) ?? e.category }));
  }
  function groupLabel(field, value, names) {
    if (value == null || value === "") return "（空）";
    const text2 = String(value);
    if (field === "category") return names.get(text2) ?? text2;
    if (field === "status") return LEDGER_STATUS_LABELS[text2] ?? text2;
    if (field === "subject" && text2 === "global") return "—";
    return text2;
  }
  async function listLedgerCategories(projectId) {
    const usage = await ledgerCategoryUsageAgg(ledger, projectId);
    return (await ledgerCategories.list()).rows.map((c) => {
      const u = usage.get(c.id);
      return { ...c, count: u?.count ?? 0, firstAt: u?.firstAt ?? c.updatedAt, lastAt: u?.lastAt ?? c.updatedAt };
    }).sort((a, b) => b.lastAt - a.lastAt);
  }
  return {
    // ---------- 信息流水（005 v2：一张表通吃、类别先行、按 ID 关联、规则驱动清理） ----------
    async addLedgerCategory(name, description) {
      const catName = name.trim();
      const desc = description.trim();
      if (!catName) throw new Error("类别名不能为空");
      if (!desc) throw new Error(`类别"${catName}"必须附说明：这类信息存什么、summary/content 按什么约定写（AI 检索与写入前先读它）`);
      const exists = await ledgerCategories.get(categoryId(catName));
      if (exists) throw new Error(`类别"${catName}"已登记，不重复建立`);
      const reg = createLedgerCategoryReg({ clock }, catName, desc);
      await ledgerCategories.save(reg);
      return reg;
    },
    async updateLedgerCategory(name, description) {
      const catName = name.trim();
      const desc = description.trim();
      const raw = await ledgerCategories.get(categoryId(catName));
      if (!raw) throw new Error(`未知类别"${catName}"——先登记类别（ledger.category.add，附说明）再修订`);
      if (!desc) throw new Error(`类别"${catName}"的说明不能为空——说明是 AI 协作契约，清空等于撕毁`);
      const next = { ...raw, description: desc, updatedAt: clock.now() };
      await ledgerCategories.save(next);
      return next;
    },
    async appendLedger(input, by = "未知") {
      const projectId = input.projectId?.trim();
      if (!projectId) throw new Error(`登记流水必须挂项目：传 projectId（跨项目全局信息填 '${GLOBAL_PROJECT_ID}'）`);
      if (projectId !== GLOBAL_PROJECT_ID) await requireProject(projectId);
      const catName = input.category.trim();
      const reg = await ledgerCategories.get(categoryId(catName));
      if (!reg) {
        const names = (await listLedgerCategories()).map((c) => c.name);
        throw new Error(`未知类别"${catName}"——先建类别（ledger.category.add，附说明），再按类别写流水。现有类别：${names.length ? names.join("、") : "（暂无）"}`);
      }
      const entry = createLedgerEntry({ ids, clock }, { ...input, projectId }, by);
      await ledger.save(entry);
      try {
        await sweepCategory(catName);
      } catch (e) {
        logger?.warn?.("流水清扫降级（不挡登记）", { category: catName, error: e instanceof Error ? e.message : String(e) });
      }
      return entry;
    },
    async searchLedger(query) {
      const nameById = new Map((await ledgerCategories.list()).rows.map((c) => [c.id, c.name]));
      const page = await searchLedgerEntries(ledger, {
        projectId: query.projectId,
        category: query.category ? categoryId(query.category) : void 0,
        categories: query.categories?.length ? query.categories.map(categoryId) : void 0,
        subject: query.subject,
        status: query.status,
        statuses: query.statuses,
        filterLogic: query.filterLogic,
        q: query.q,
        limit: query.limit
      });
      return page.rows.map((e) => ({ ...e, categoryName: nameById.get(e.category) ?? e.category }));
    },
    async searchLedgerPage(query) {
      const names = categoryNames((await ledgerCategories.list()).rows);
      const input = ledgerQueryInput(query);
      const [page, total] = await Promise.all([
        searchLedgerEntries(ledger, input),
        countLedgerEntries(ledger, input)
      ]);
      return {
        rows: mapRows(page.rows, names),
        total,
        nextCursor: page.nextCursor,
        engine: page.engine
      };
    },
    async searchLedgerGroups(query) {
      if (!LEDGER_TABLE_FIELDS.has(query.groupBy)) throw new Error(`不支持的分组字段：${query.groupBy}`);
      const names = categoryNames((await ledgerCategories.list()).rows);
      const input = ledgerQueryInput(query);
      const page = await groupLedgerEntries(ledger, { ...input, groupBy: query.groupBy });
      return {
        groups: page.groups.map((group) => {
          const raw = group.keys[query.groupBy];
          const key = raw == null ? "" : String(raw);
          return {
            key,
            label: groupLabel(query.groupBy, raw, names),
            count: group.count,
            rows: mapRows(group.rows, names),
            metrics: group.metrics
          };
        }),
        nextCursor: page.nextCursor,
        engine: page.engine
      };
    },
    async searchLedgerKeys(query) {
      const input = ledgerQueryInput(query);
      return await listLedgerEntryIds(ledger, input);
    },
    listLedgerCategories,
    async setLedgerRule(category, rule) {
      const raw = await ledgerCategories.get(categoryId(category));
      if (!raw) throw new Error(`未知类别"${category}"——先建类别（ledger.category.add，附说明）再绑规则`);
      const next = { ...raw, rule: rule ?? void 0, updatedAt: clock.now() };
      await ledgerCategories.save(next);
      await sweepCategory(category);
      return next;
    },
    async sweepLedger() {
      let removed = 0;
      const before = new Map((await ledger.list()).rows.map((r) => [r.id, r]));
      const protectedIds = protectedLedgerIds([...before.values()]);
      for (const reg of await listLedgerCategories()) {
        if (!reg.rule) continue;
        const rows = [...before.values()].filter((r) => r.category === reg.id);
        const ids2 = ledgerIdsToRemove(rows, reg.rule, clock.now(), protectedIds);
        for (const id of ids2) {
          await ledger.remove(id);
          before.delete(id);
          removed++;
        }
      }
      await reportDanglingFollowups();
      return { removed };
    },
    async getLedgerEntry(id) {
      return await ledger.get(id);
    },
    async setLedgerStatus(id, status) {
      const raw = await ledger.get(id);
      if (!raw) throw new Error(`流水条目不存在：${id}`);
      const next = { ...raw, status: advanceLedgerStatus(raw.status, status) };
      await ledger.save(next, { expectVersion: raw.version ?? 1 });
      return next;
    },
    async replyLedger(refId, input, by = "未知") {
      const origin = await ledger.get(refId);
      if (!origin) throw new Error(`被跟进的流水条目不存在：${refId}`);
      const catName = "协作留言";
      const reg = await ledgerCategories.get(categoryId(catName));
      if (!reg) {
        const names = (await listLedgerCategories()).map((c) => c.name);
        throw new Error(`类别"${catName}"未登记——先建类别（ledger.category.add，附说明），现有类别：${names.length ? names.join("、") : "（暂无）"}`);
      }
      const entry = createLedgerEntry(
        { ids, clock },
        { projectId: origin.projectId ?? GLOBAL_PROJECT_ID, category: catName, subject: origin.subject, summary: input.summary, content: input.content, refId },
        by
      );
      await ledger.save(entry);
      try {
        await sweepCategory(catName);
      } catch (e) {
        logger?.warn?.("跟进清扫降级（不挡跟进）", { category: catName, error: e instanceof Error ? e.message : String(e) });
      }
      return entry;
    },
    async ledgerStats(projectId) {
      const stats = await ledgerStatsByCategory(ledger, projectId);
      const nameById = new Map((await ledgerCategories.list()).rows.map((c) => [c.id, c.name]));
      const out = {};
      for (const [catId, s] of stats) out[nameById.get(catId) ?? catId] = s;
      return out;
    }
  };
}
function auditPassed(a) {
  return a.role === "final-auditor" && a.verdict === "passed" && Array.isArray(a.evidence) && a.evidence.length > 0 && a.evidence.every((e) => e.result === "pass") && !a.requiresHuman;
}
function createArtifact(deps, input) {
  const at = deps.clock.now();
  return { ...input, id: deps.ids.newId(), createdAt: at, updatedAt: at };
}
function artifactChain(all, rootId) {
  const byId = new Map(all.map((a) => [a.id, a]));
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  const visit = (id) => {
    if (seen.has(id)) return;
    seen.add(id);
    const a = byId.get(id);
    if (!a) return;
    for (const ref of a.refIds ?? []) visit(ref);
    out.push(a);
  };
  visit(rootId);
  return out;
}
function releasable(all, projectId) {
  return all.some((a) => a.projectId === projectId && auditPassed(a));
}
function createArtifactService(deps) {
  const { artifacts, ids, clock } = deps;
  return {
    async registerArtifact(input) {
      if (!input.uri?.trim()) throw new Error("交付物登记需要 uri（制品位置），不能只写摘要");
      if (input.role === "final-auditor" && input.evidence?.some((e) => e.result === "unverified")) {
        throw new Error("终审证据包不能含未验证项——跑了什么写什么，没跑写未验证但不算终审通过");
      }
      const a = createArtifact({ ids, clock }, input);
      await artifacts.save(a);
      return a;
    },
    async listArtifacts(projectId, filter) {
      const filters = [{ field: "projectId", op: "eq", value: projectId }];
      if (filter?.role) filters.push({ field: "role", op: "eq", value: filter.role });
      if (filter?.kind) filters.push({ field: "kind", op: "eq", value: filter.kind });
      return (await querySource(artifacts, { filters, sort: [{ field: "createdAt", direction: "desc" }] })).rows;
    },
    async artifactChain(rootId) {
      const all = (await artifacts.list()).rows;
      return artifactChain(all, rootId);
    },
    async hasAudit(projectId) {
      const all = (await artifacts.list()).rows;
      return releasable(all, projectId);
    }
  };
}
const COL_WIDTH_PRESETS = {
  auto: { token: null, min: 0, max: Number.POSITIVE_INFINITY },
  icon: { token: "--hs-c-table-col-icon", min: 44, max: 44 },
  seq: { token: "--hs-c-table-col-seq", min: 48, max: 48 },
  op: { token: "--hs-c-table-col-op", min: 112, max: 240 },
  "op-icon": { token: "--hs-c-table-col-op-icon", min: 48, max: 48 },
  "tag-sm": { token: "--hs-c-table-col-tag-sm", min: 72, max: 120 },
  "tag-md": { token: "--hs-c-table-col-tag-md", min: 96, max: 160 },
  "tag-lg": { token: "--hs-c-table-col-tag-lg", min: 128, max: 200 },
  amount: { token: "--hs-c-table-col-amount", min: 96, max: 160 },
  time: { token: "--hs-c-table-col-time", min: 72, max: 96 },
  date: { token: "--hs-c-table-col-date", min: 96, max: 120 },
  datetime: { token: "--hs-c-table-col-datetime", min: 144, max: 176 },
  "name-sm": { token: "--hs-c-table-col-name-sm", min: 112, max: 200 },
  "name-md": { token: "--hs-c-table-col-name-md", min: 160, max: 280 },
  "name-lg": { token: "--hs-c-table-col-name-lg", min: 224, max: 360 },
  "name-xl": { token: "--hs-c-table-col-name-xl", min: 288, max: 420 },
  "text-sm": { token: "--hs-c-table-col-text-sm", min: 128, max: 240 },
  "text-md": { token: "--hs-c-table-col-text-md", min: 192, max: 320 },
  "text-lg": { token: "--hs-c-table-col-text-lg", min: 256, max: 440 },
  remark: { token: "--hs-c-table-col-remark", min: 160, max: 320 },
  elastic: { token: null, min: 0, max: Number.POSITIVE_INFINITY }
};
function validSortRule(raw) {
  if (!raw || typeof raw !== "object") return null;
  const value = raw;
  if (typeof value.key !== "string" || value.key === "") return null;
  if (value.dir !== "asc" && value.dir !== "desc") return null;
  return { key: value.key, dir: value.dir };
}
function normalizeSort(input) {
  if (!input) return [];
  const raw = Array.isArray(input) ? input : [input];
  const seen = /* @__PURE__ */ new Set();
  const out = [];
  for (const item of raw) {
    const rule = validSortRule(item);
    if (!rule || seen.has(rule.key)) continue;
    seen.add(rule.key);
    out.push(rule);
  }
  return out;
}
const FILTER_OPERATORS = ["is", "isNot", "contains", "notContains", "between", "isEmpty", "isNotEmpty"];
function isFilterCondition(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value) && typeof value.op === "string";
}
function isOperator(value) {
  return typeof value === "string" && FILTER_OPERATORS.includes(value);
}
function cleanCondition(raw) {
  if (!isOperator(raw.op)) return void 0;
  if (raw.op === "isEmpty" || raw.op === "isNotEmpty") return { op: raw.op };
  if (raw.op === "between") {
    const from = typeof raw.from === "string" ? raw.from.trim() : "";
    const to = typeof raw.to === "string" ? raw.to.trim() : "";
    if (!from && !to) return void 0;
    return { op: "between", ...from ? { from } : {}, ...to ? { to } : {} };
  }
  const value = typeof raw.value === "string" ? raw.value.trim() : "";
  if (!value) return void 0;
  return { op: raw.op, value };
}
function cloneFilterValues(values) {
  const out = {};
  if (!values) return out;
  if (values.__logic === "or") out.__logic = "or";
  for (const [key, raw] of Object.entries(values)) {
    if (key === "__logic" || raw === void 0) continue;
    if (isFilterCondition(raw)) {
      const clean = cleanCondition(raw);
      if (clean) out[key] = clean;
      continue;
    }
    if (Array.isArray(raw)) {
      const list = [...new Set(raw.filter((item) => typeof item === "string" && item !== ""))];
      if (list.length > 0) out[key] = list;
      continue;
    }
    if (typeof raw === "string") {
      if (raw !== "") out[key] = raw;
      continue;
    }
    if (raw === true) out[key] = true;
  }
  return out;
}
const VIEW_LABEL_MAX = 24;
function uniqueStrings(values) {
  if (!Array.isArray(values)) return [];
  return [...new Set(values.filter((value) => typeof value === "string" && value !== ""))];
}
function normalizeWidthValue(raw) {
  if (!raw || typeof raw !== "object") return void 0;
  const value = raw;
  const spec = {};
  if (typeof value.preset === "string" && value.preset in COL_WIDTH_PRESETS) spec.preset = value.preset;
  if (typeof value.fit === "boolean") spec.fit = value.fit;
  if (typeof value.min === "number" && Number.isFinite(value.min)) spec.min = value.min;
  if (typeof value.max === "number" && Number.isFinite(value.max)) spec.max = value.max;
  if (typeof value.px === "number" && Number.isFinite(value.px) && value.px > 0) spec.px = Math.round(value.px);
  return Object.keys(spec).length > 0 ? spec : void 0;
}
function normalizeWidths(raw) {
  const out = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [key, value] of Object.entries(raw)) {
    const spec = normalizeWidthValue(value);
    if (spec) out[key] = spec;
  }
  return out;
}
function normalizeGroupBy(raw) {
  return typeof raw === "string" && raw.trim() !== "" ? raw.trim() : null;
}
function emptyTableViewState() {
  return {
    display: {
      hiddenColumns: [],
      columnOrder: [],
      columnWidths: {},
      pinnedColumns: { start: [], end: [] },
      density: "comfortable"
    },
    query: { filters: {}, sort: [], groupBy: null }
  };
}
function normalizeTableViewState(input) {
  if (!input || typeof input !== "object") return emptyTableViewState();
  const raw = input;
  const display = raw.display && typeof raw.display === "object" ? raw.display : {};
  const query = raw.query && typeof raw.query === "object" ? raw.query : {};
  const pinned = display.pinnedColumns && typeof display.pinnedColumns === "object" ? display.pinnedColumns : {};
  const filters = query.filters && typeof query.filters === "object" && !Array.isArray(query.filters) ? cloneFilterValues(query.filters) : {};
  return {
    display: {
      hiddenColumns: uniqueStrings(display.hiddenColumns),
      columnOrder: uniqueStrings(display.columnOrder),
      columnWidths: normalizeWidths(display.columnWidths),
      pinnedColumns: { start: uniqueStrings(pinned.start), end: uniqueStrings(pinned.end) },
      density: display.density === "compact" ? "compact" : "comfortable"
    },
    query: { filters, sort: normalizeSort(query.sort), groupBy: normalizeGroupBy(query.groupBy) }
  };
}
function trimViewLabel(label) {
  return label.trim().slice(0, VIEW_LABEL_MAX);
}
function normalizeViewPrefs(input) {
  let raw = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      return { userViews: [] };
    }
  }
  if (!raw || typeof raw !== "object") return { userViews: [] };
  const record = raw;
  const seen = /* @__PURE__ */ new Set();
  const userViews = [];
  if (Array.isArray(record.userViews)) {
    for (const item of record.userViews) {
      if (!item || typeof item !== "object") continue;
      const entry = item;
      if (typeof entry.id !== "string" || entry.id === "" || seen.has(entry.id)) continue;
      seen.add(entry.id);
      const label = typeof entry.label === "string" && trimViewLabel(entry.label) ? trimViewLabel(entry.label) : "未命名视图";
      userViews.push({ id: entry.id, label, state: normalizeTableViewState(entry.state) });
    }
  }
  const defaultId = typeof record.defaultId === "string" && record.defaultId !== "" ? record.defaultId : void 0;
  return { defaultId, userViews };
}
const TABLE_VIEW_KEY_MAX = 200;
const TABLE_VIEW_PREFS_MAX_BYTES = 256 * 1024;
const TABLE_VIEW_USER_MAX = 50;
function tableViewRecordId(ownerId, storageKey) {
  return `tv:${encodeURIComponent(ownerId)}:${encodeURIComponent(storageKey)}`;
}
function normalizeTableViewStorageKey(raw) {
  const key = typeof raw === "string" ? raw.trim() : "";
  if (!key) throw new Error("视图存储键不能为空");
  if (key.length > TABLE_VIEW_KEY_MAX) throw new Error(`视图存储键过长（最多 ${TABLE_VIEW_KEY_MAX} 字符）`);
  return key;
}
function normalizePrefsInput(input) {
  const prefs = normalizeViewPrefs(input);
  if (prefs.userViews.length > TABLE_VIEW_USER_MAX) {
    throw new Error(`用户视图最多保存 ${TABLE_VIEW_USER_MAX} 个，请先删除不用的视图`);
  }
  if (prefs.defaultId && prefs.defaultId.length > 120) throw new Error("默认视图标识过长");
  const defaultId = prefs.defaultId?.trim() || void 0;
  const normalized = { ...prefs, defaultId };
  if (defaultId === void 0) delete normalized.defaultId;
  const bytes = new TextEncoder().encode(JSON.stringify(normalized)).length;
  if (bytes > TABLE_VIEW_PREFS_MAX_BYTES) throw new Error("视图配置过大，请减少视图数量或列宽配置");
  return normalized;
}
function requireOwner(ownerId) {
  const owner = typeof ownerId === "string" ? ownerId.trim() : "";
  if (!owner) throw new Error("缺少用户身份，无法同步个人视图");
  return owner;
}
function createViewsService(deps) {
  const { tableViews, clock } = deps;
  const store = () => {
    if (!tableViews) throw new Error("视图同步存储未装配");
    return tableViews;
  };
  return {
    async getTableViewSync(storageKey, ownerId) {
      const owner = requireOwner(ownerId);
      const key = normalizeTableViewStorageKey(storageKey);
      const row = await store().get(tableViewRecordId(owner, key));
      if (!row) return null;
      return normalizeViewPrefs(row.prefs);
    },
    async saveTableViewSync(storageKey, prefs, ownerId) {
      const owner = requireOwner(ownerId);
      const key = normalizeTableViewStorageKey(storageKey);
      const normalized = normalizePrefsInput(prefs);
      await store().save({
        id: tableViewRecordId(owner, key),
        ownerId: owner,
        storageKey: key,
        prefs: normalized,
        updatedAt: clock.now()
      });
      return normalized;
    }
  };
}
const DASHBOARD_RPC_METHODS = [
  "registerProject",
  "getProject",
  "findProject",
  "findProjectByRuntimeId",
  "rotateRuntimeId",
  "archiveProject",
  "restoreProject",
  "listProjects",
  "listArchivedProjects",
  "listOverviews",
  "brief",
  "workbench",
  "getStatus",
  "reportProgress",
  "createTask",
  "getTask",
  "listTasks",
  "listActiveTasks",
  "updateTask",
  "claim",
  "renewLease",
  "release",
  "forceReleaseTask",
  "startWork",
  "finishWork",
  "addProgress",
  "listProgress",
  "addDecision",
  "listDecisions",
  "checkin",
  "checkout",
  "listWorkspaces",
  "log",
  "listLogs",
  "listProjectServices",
  "listAllProjectServices",
  "registerProjectService",
  "updateProjectService",
  "removeProjectService",
  "listServiceHistory",
  "listDueServices",
  "getServiceReferences",
  "revealProjectServiceSecret",
  "getProjectConfig",
  "setConfigItem",
  "removeConfigItem",
  "buildConfig",
  "resolveRuntime",
  "upsertHelpDoc",
  "getHelpDoc",
  "listHelpAtoms",
  "upsertHelpAtom",
  "moveHelpAtom",
  "removeHelpAtom",
  "getHelpTree",
  "upsertControlPlane",
  "listControlPlanes",
  "getControlPlane",
  "addLedgerCategory",
  "appendLedger",
  "searchLedger",
  "listLedgerCategories",
  "setLedgerRule",
  "sweepLedger",
  "setLedgerStatus",
  "replyLedger",
  "ledgerStats",
  "updateLedgerCategory",
  "searchLedgerPage",
  "searchLedgerGroups",
  "searchLedgerKeys",
  "registerArtifact",
  "listArtifacts",
  "artifactChain",
  "hasAudit",
  "getTableViewSync",
  "saveTableViewSync"
];
function createDashboardService(deps) {
  const { projects, tasks, leases, decisions, statuses, workspaces, logs, runtimeIds, ids, clock, logger } = deps;
  const progress = deps.progress;
  const random = deps.random ?? randomBytes$1;
  const LOG_KEEP = 100;
  async function rawProject(projectId) {
    const p = await projects.get(projectId);
    if (!p) throw new Error(`项目不存在：${projectId}`);
    return p;
  }
  async function requireProject(projectId) {
    const p = await rawProject(projectId);
    if (p.archivedAt) throw new Error("项目已归档（只读）：要改动先解除归档");
    return p;
  }
  function publicProject(project) {
    return { ...project, runtimeId: "" };
  }
  async function readStatus(projectId) {
    const s = await statuses.get(statusId(projectId));
    if (!s) return createInitialStatus(projectId, clock);
    return { id: s.id, projectId: s.projectId, summary: s.summary, next: s.next, updatedAt: s.updatedAt };
  }
  async function autoProgress(projectId, actor, type, content, extra) {
    if (!progress) return;
    const who = actor.trim();
    const text2 = content.trim();
    if (!who || !text2) return;
    await progress.save({ id: ids.newId(), projectId, at: clock.now(), actor: who, type, taskId: extra?.taskId, nextStep: extra?.nextStep, leaseToken: extra?.leaseToken, content: text2 });
  }
  async function readActiveTasks(projectId) {
    const page = await tasks.list({
      where: { projectId },
      orderBy: { field: "updatedAt", direction: "desc" }
    });
    return page.rows.filter((t) => t.status !== "archived" && t.status !== "done");
  }
  async function readWorkspaces(projectId) {
    const page = await workspaces.list({ where: { projectId } });
    return page.rows.filter((w) => !isWorkspaceStale(w, clock.now()));
  }
  async function readLogs(projectId, limit = 20) {
    const page = await logs.list({
      where: { projectId },
      orderBy: { field: "at", direction: "desc" }
    });
    return page.rows.filter((l) => l.projectId === projectId).slice(0, limit);
  }
  async function readProgress(projectId, limit = 50) {
    if (!progress) return [];
    const page = await progress.list({ where: { projectId }, orderBy: { field: "at", direction: "desc" } });
    return page.rows.filter((e) => e.projectId === projectId).sort((a, b) => b.at - a.at).slice(0, limit);
  }
  async function readDecisions(projectId, limit = 50) {
    const page = await decisions.list({ where: { projectId }, orderBy: { field: "dec", direction: "desc" } });
    return page.rows.filter((d) => d.projectId === projectId).sort((a, b) => b.dec - a.dec).slice(0, limit);
  }
  function scopeTokens(task) {
    const text2 = [task.scope, task.boundary].filter(Boolean).join(",");
    const raw = text2.split(/[\s,，;；、|/]+/).map((x) => x.trim().toLowerCase()).filter((x) => x.length >= 2);
    return new Set(raw);
  }
  function overlapWarnings(task, others) {
    const mine = scopeTokens(task);
    if (!mine.size) return [];
    const warnings = [];
    for (const other of others) {
      if (other.id === task.id) continue;
      const theirs = scopeTokens(other);
      const shared = [...mine].filter((x) => theirs.has(x));
      if (!shared.length) continue;
      warnings.push(`与任务「${other.goal}」${other.holder ? `（持有者 ${other.holder}）` : ""}工作范围重叠：${shared.slice(0, 4).join("、")}`);
    }
    return warnings.slice(0, 3);
  }
  async function lookupByRuntimeId(runtimeId) {
    const key = runtimeId.trim();
    if (!key) return null;
    const hit = await runtimeIds.get(key);
    if (!hit) return null;
    const p = await projects.get(hit.projectId);
    return p && !p.archivedAt ? p : null;
  }
  const resource = createResourceService({
    services: deps.services,
    serviceHistory: deps.serviceHistory,
    configs: deps.configs,
    credentials: deps.credentials,
    controlplanes: deps.controlplanes,
    adapterCatalog: deps.adapterCatalog,
    configSource: deps.configSource,
    ids,
    clock,
    logger,
    audit: deps.audit,
    requireProject,
    lookupByRuntimeId
  });
  const help = createHelpService({
    helpdocs: deps.helpdocs,
    helpAtoms: deps.helpAtoms,
    helpChecks: deps.helpChecks,
    ids,
    clock
  });
  const ledger = createLedgerService({
    ledger: deps.ledger,
    ledgerCategories: deps.ledgerCategories,
    ids,
    clock,
    logger,
    requireProject
  });
  const artifacts = createArtifactService({ artifacts: deps.artifacts, ids, clock });
  const views = createViewsService({ tableViews: deps.tableViews, clock });
  return {
    // ---------- 项目登记 ----------
    async registerProject(input) {
      const name = input.name.trim();
      const existing = input.id ? await projects.get(input.id) : null;
      if (existing) {
        if (input.expectedUpdatedAt != null && existing.updatedAt !== input.expectedUpdatedAt) {
          throw new Error(`项目已被他人修改（当前版本 ${existing.updatedAt}，你读到的是 ${input.expectedUpdatedAt}）：请刷新后重试`);
        }
        if (existing.archivedAt) throw new Error("项目已归档（只读）：要改动先解除归档");
        const clash = (await projects.list()).rows.find((p2) => p2.name === name && p2.id !== existing.id);
        if (clash) throw new Error(`项目名称已被占用：${name}（已有项目 ${clash.id}）`);
        const saved = {
          ...existing,
          name,
          summary: input.summary ?? existing.summary,
          repo: input.repo ?? existing.repo,
          updatedAt: clock.now()
        };
        await projects.save(saved);
        logger?.info("更新项目档案", { id: saved.id, name: saved.name });
        return saved;
      }
      const sameName = (await projects.list()).rows.find((p2) => p2.name === name);
      if (sameName) throw new Error(`项目名称已被占用：${name}（已有项目 ${sameName.id}）`);
      const runtimeId = encodeRuntimeId(random(32));
      const p = createProject({ clock, ids }, { ...input, runtimeId });
      await projects.save(p);
      await runtimeIds.save({ id: runtimeId, projectId: p.id, createdAt: clock.now() });
      await statuses.save(createInitialStatus(p.id, clock));
      logger?.info("登记项目", { id: p.id, name: p.name });
      return p;
    },
    async archiveProject(projectId) {
      const p = await rawProject(projectId);
      if (p.archivedAt) throw new Error("项目已归档，无需重复归档");
      const at = clock.now();
      const saved = { ...p, archivedAt: at, updatedAt: at };
      await projects.save(saved);
      if (p.runtimeId) await runtimeIds.remove(p.runtimeId);
      logger?.info("归档项目", { id: p.id, name: p.name });
      return publicProject(saved);
    },
    async restoreProject(projectId) {
      const p = await rawProject(projectId);
      if (!p.archivedAt) throw new Error("项目未归档，无需解除");
      const runtimeId = encodeRuntimeId(random(32));
      const saved = { ...p, archivedAt: void 0, runtimeId, updatedAt: clock.now() };
      await projects.save(saved);
      await runtimeIds.save({ id: runtimeId, projectId: p.id, createdAt: clock.now() });
      logger?.info("解除项目归档", { id: p.id });
      return saved;
    },
    async getProject(id) {
      const found = await projects.get(id);
      return found ? publicProject(found) : null;
    },
    async findProjectByRuntimeId(runtimeId) {
      return lookupByRuntimeId(runtimeId);
    },
    async rotateRuntimeId(projectId) {
      const p = await requireProject(projectId);
      const next = encodeRuntimeId(random(32));
      await runtimeIds.save({ id: next, projectId: p.id, createdAt: clock.now() });
      if (p.runtimeId && p.runtimeId !== next) await runtimeIds.remove(p.runtimeId);
      const saved = { ...p, runtimeId: next, updatedAt: clock.now() };
      await projects.save(saved);
      logger?.info("更换运行凭证", { id: p.id });
      return saved;
    },
    async findProject(nameOrId) {
      const byId = await projects.get(nameOrId);
      if (byId) return byId;
      const byRuntime = await lookupByRuntimeId(nameOrId);
      if (byRuntime) return byRuntime;
      const matches = (await projects.list()).rows.filter((p) => p.name === nameOrId);
      if (matches.length > 1) throw new Error(`项目名称不唯一：${nameOrId}（请改用项目标识）`);
      return matches[0] ?? null;
    },
    async listProjects(ids2) {
      const page = await projects.list({ orderBy: { field: "updatedAt", direction: "desc" } });
      return page.rows.filter((p) => !p.archivedAt).filter((p) => ids2 ? new Set(ids2).has(p.id) : true).map(publicProject);
    },
    async listArchivedProjects() {
      const page = await projects.list({ orderBy: { field: "updatedAt", direction: "desc" }, limit: 1e3 });
      return page.rows.filter((p) => Boolean(p.archivedAt)).map(publicProject);
    },
    async listOverviews() {
      const [page, statusRows, taskRows, wsRows, logRows] = await Promise.all([
        projects.list({ orderBy: { field: "updatedAt", direction: "desc" }, limit: 1e3 }),
        statuses.list(),
        tasks.list(),
        workspaces.list(),
        logs.list({ orderBy: { field: "at", direction: "desc" } })
      ]);
      const statusOf = new Map(statusRows.rows.map((row) => [row.projectId, row]));
      const activeCount = /* @__PURE__ */ new Map();
      for (const task of taskRows.rows) {
        if (task.status === "archived" || task.status === "done") continue;
        activeCount.set(task.projectId, (activeCount.get(task.projectId) ?? 0) + 1);
      }
      const wsCount = /* @__PURE__ */ new Map();
      for (const ws of wsRows.rows) wsCount.set(ws.projectId, (wsCount.get(ws.projectId) ?? 0) + 1);
      const lastLog = /* @__PURE__ */ new Map();
      for (const log of logRows.rows) {
        if (!lastLog.has(log.projectId)) lastLog.set(log.projectId, log.at);
      }
      return page.rows.filter((project) => !project.archivedAt).map((project) => ({
        project: publicProject(project),
        status: statusOf.get(project.id) ?? createInitialStatus(project.id, clock),
        activeTaskCount: activeCount.get(project.id) ?? 0,
        workspaceCount: wsCount.get(project.id) ?? 0,
        lastLogAt: lastLog.get(project.id)
      }));
    },
    // ---------- 简报（接续中枢） ----------
    async brief(projectId) {
      const project = await requireProject(projectId);
      const [status, activeTasks, ws, recentLogs, recentProgress, recentDecisions] = await Promise.all([
        readStatus(projectId),
        readActiveTasks(projectId),
        readWorkspaces(projectId),
        readLogs(projectId, 10),
        readProgress(projectId, 10),
        readDecisions(projectId, 5)
      ]);
      const brief = {
        project: publicProject(project),
        status,
        activeTasks,
        workspaces: ws,
        recentLogs,
        recentProgress,
        recentDecisions,
        activeSessions: ws
      };
      return brief;
    },
    async workbench(projectId) {
      const project = await requireProject(projectId);
      const [status, taskPage, progressRows, decisionRows, recentWs, recentLogs, rawServices, entries] = await Promise.all([
        readStatus(projectId),
        tasks.list({ where: { projectId }, orderBy: { field: "updatedAt", direction: "desc" } }),
        readProgress(projectId, 100),
        readDecisions(projectId, 200),
        readWorkspaces(projectId),
        readLogs(projectId, 10),
        resource.helpers.readRawServices(projectId),
        resource.helpers.readConfigEntries(projectId)
      ]);
      const allTasks = taskPage.rows.filter((t) => t.projectId === projectId).sort((a, b) => b.updatedAt - a.updatedAt);
      const activeTasks = allTasks.filter((t) => t.status !== "archived" && t.status !== "done");
      const brief = {
        project: publicProject(project),
        status,
        activeTasks,
        workspaces: recentWs,
        recentLogs,
        recentProgress: progressRows.slice(0, 10),
        recentDecisions: decisionRows.slice(0, 5),
        activeSessions: recentWs
      };
      return {
        project: publicProject(project),
        brief,
        services: rawServices.map((s) => resource.helpers.toServiceView(s, entries)),
        config: resource.helpers.toConfigView(projectId, entries),
        tasks: allTasks,
        progress: progressRows,
        decisions: decisionRows,
        capabilities: SERVICE_CAPABILITIES,
        adapters: deps.adapterCatalog?.descriptors() ?? []
      };
    },
    // ---------- 当前状态 ----------
    async getStatus(projectId) {
      await requireProject(projectId);
      return readStatus(projectId);
    },
    async reportProgress(projectId, patch) {
      await requireProject(projectId);
      const next = updateStatus(await readStatus(projectId), patch, clock);
      await statuses.save(next);
      logger?.info("更新进度", { projectId, ...patch });
      return next;
    },
    // ---------- 任务卡 ----------
    async createTask(input) {
      await requireProject(input.projectId);
      const task = createTask({ ids, clock }, input);
      await tasks.save(task);
      logger?.info("建任务卡", { id: task.id, goal: task.goal });
      return task;
    },
    async getTask(id) {
      return tasks.get(id);
    },
    async listTasks(projectId) {
      await requireProject(projectId);
      const page = await tasks.list({ where: { projectId }, orderBy: { field: "updatedAt", direction: "desc" } });
      return page.rows.filter((t) => t.projectId === projectId).sort((a, b) => b.updatedAt - a.updatedAt);
    },
    async listActiveTasks(projectId) {
      await requireProject(projectId);
      return readActiveTasks(projectId);
    },
    async updateTask(id, patch) {
      const task = await tasks.get(id);
      if (!task) throw new Error(`任务不存在：${id}`);
      const now = clock.now();
      const held = task.leaseToken != null;
      if (patch.leaseToken != null && !held) throw new Error("租约已失效：任务已释放或已收尾，请刷新后重试");
      if (held && !patch.force) {
        if (patch.leaseToken == null) {
          throw new Error(`任务正由 ${task.holder ?? "其他会话"} 持有，请先释放租约或携带有效租约编号`);
        }
        if (patch.leaseToken !== task.leaseToken) {
          throw new Error("租约已失效：任务已被其他会话接管，请刷新后重试");
        }
      }
      if (patch.status && patch.status !== task.status) {
        assertMoveTask(task.status, patch.status);
      }
      const status = patch.status ?? task.status;
      const closing = status === "done" || status === "archived";
      const holder = closing ? void 0 : patch.holder ?? task.holder;
      const scope = patch.scope !== void 0 ? patch.scope.trim() || void 0 : patch.boundary !== void 0 ? patch.boundary.trim() || void 0 : task.scope ?? task.boundary;
      const next = {
        ...task,
        goal: patch.goal?.trim() ?? task.goal,
        face: patch.face ?? task.face,
        scope,
        boundary: patch.boundary ?? task.boundary,
        branch: patch.branch !== void 0 ? patch.branch.trim() || void 0 : task.branch,
        resources: patch.resources !== void 0 ? patch.resources.trim() || void 0 : task.resources,
        dependsOn: patch.dependsOn ?? task.dependsOn,
        acceptance: patch.acceptance !== void 0 ? patch.acceptance.trim() || void 0 : task.acceptance,
        nextStep: patch.nextStep !== void 0 ? patch.nextStep.trim() || void 0 : task.nextStep,
        status,
        holder,
        leaseToken: closing ? void 0 : task.leaseToken,
        leaseExpiresAt: closing ? void 0 : task.leaseExpiresAt,
        updatedAt: now
      };
      if (closing) {
        const activeLeases = (await leases.list({ where: { taskId: id } })).rows.filter((l) => isLeaseActive(l, now) || l.status === "active");
        for (const l of activeLeases) await leases.save(releaseLease(l));
      }
      await tasks.save(next);
      if (!patch.noAutoProgress) {
        const actor = patch.actor?.trim() || holder || task.holder || "未知";
        const statusChanged = Boolean(patch.status && patch.status !== task.status);
        const nextChanged = patch.nextStep !== void 0 && (patch.nextStep.trim() || void 0) !== task.nextStep;
        if (statusChanged) {
          await autoProgress(next.projectId, actor, "progress", `任务「${next.goal}」状态：${task.status} → ${status}${next.nextStep ? `；下一步：${next.nextStep}` : ""}`, { taskId: id, nextStep: next.nextStep, leaseToken: closing ? void 0 : next.leaseToken });
        } else if (nextChanged) {
          await autoProgress(next.projectId, actor, "progress", `任务「${next.goal}」下一步：${next.nextStep ?? "（清空）"}`, { taskId: id, nextStep: next.nextStep, leaseToken: next.leaseToken });
        }
      }
      logger?.info("更新任务", { id, status });
      return next;
    },
    // ---------- 租约（fencing token 防旧会话覆盖新会话） ----------
    async claim(taskId, holderClues2) {
      const holder = detectHolder(holderClues2);
      const task = await tasks.get(taskId);
      if (!task) throw new Error(`任务不存在：${taskId}`);
      const now = clock.now();
      const all = (await leases.list({ where: { taskId } })).rows.filter((l) => l.taskId === taskId);
      const active = all.filter((l) => isLeaseActive(l, now));
      const other = active.find((l) => l.holder !== holder);
      if (other) throw new Error(`任务已被 ${other.holder} 持有（token ${other.token}）`);
      const lastToken = all.reduce((m, l) => Math.max(m, l.token), 0);
      const nextToken = lastToken + 1;
      const previous = all.filter((l) => l.status === "active").sort((a, b) => b.token - a.token);
      for (const [i, l] of previous.entries()) {
        const takenOver = i === 0 && l.holder !== holder && !isLeaseActive(l, now);
        await leases.save(takenOver ? takeOverLease(l, holder, nextToken) : releaseLease(l));
      }
      const lease = acquireLease({ ids, clock }, STALE_MS[task.status], {
        taskId,
        holder,
        lastToken
      });
      await leases.save(lease);
      const nextStatus = task.status === "ready" ? "doing" : task.status;
      if (task.status === "ready") assertMoveTask(task.status, nextStatus);
      const updatedTask = {
        ...task,
        status: nextStatus,
        holder,
        leaseToken: lease.token,
        leaseExpiresAt: lease.expiresAt,
        updatedAt: now
      };
      await tasks.save(updatedTask);
      const warnings = overlapWarnings(updatedTask, await readActiveTasks(updatedTask.projectId));
      await autoProgress(updatedTask.projectId, holder, "start", `领取任务：${updatedTask.goal}`, { taskId, nextStep: updatedTask.nextStep, leaseToken: lease.token });
      const snapshot = await this.brief(updatedTask.projectId);
      logger?.info("领租约", { taskId, holder, token: lease.token });
      return { ...lease, snapshot, warnings };
    },
    async renewLease(taskId, leaseToken, ttlMs) {
      const task = await tasks.get(taskId);
      if (!task) throw new Error(`任务不存在：${taskId}`);
      if (task.leaseToken == null || task.leaseToken !== leaseToken) {
        throw new Error("租约已失效：任务已被其他会话接管，请刷新后重试");
      }
      const now = clock.now();
      if (task.leaseExpiresAt != null && task.leaseExpiresAt <= now) {
        throw new Error("租约已过期，请重新领取");
      }
      const activeLease = (await leases.list({ where: { taskId } })).rows.find((l) => l.taskId === taskId && l.status === "active" && l.token === leaseToken);
      if (!activeLease) throw new Error("租约已失效：找不到对应的有效租约");
      const next = renewLease(activeLease, ttlMs ?? STALE_MS[task.status], clock);
      await leases.save(next);
      await tasks.save({ ...task, leaseExpiresAt: next.expiresAt, updatedAt: now });
      return next;
    },
    async release(taskId, holderClues2) {
      const holder = detectHolder(holderClues2);
      const mine = (await leases.list({ where: { taskId } })).rows.filter(
        (l) => l.taskId === taskId && isLeaseActive(l, clock.now()) && l.holder === holder
      );
      for (const l of mine) await leases.save(releaseLease(l));
      const task = await tasks.get(taskId);
      if (task && (task.holder === holder || task.leaseToken != null && mine.some((l) => l.token === task.leaseToken))) {
        await tasks.save({ ...task, holder: void 0, leaseToken: void 0, leaseExpiresAt: void 0, updatedAt: clock.now() });
        await autoProgress(task.projectId, holder, "handoff", `释放任务：${task.goal}${task.nextStep ? `；下一步：${task.nextStep}` : ""}`, { taskId, nextStep: task.nextStep });
      }
      logger?.info("放租约", { taskId, holder });
    },
    async forceReleaseTask(taskId, by = "人工") {
      const task = await tasks.get(taskId);
      if (!task) throw new Error(`任务不存在：${taskId}`);
      const now = clock.now();
      const rows = (await leases.list({ where: { taskId } })).rows.filter((l) => l.taskId === taskId && l.status === "active");
      for (const l of rows) await leases.save(releaseLease(l));
      await tasks.save({ ...task, holder: void 0, leaseToken: void 0, leaseExpiresAt: void 0, updatedAt: now });
      await autoProgress(task.projectId, by, "handoff", `人工释放任务：${task.goal}`, { taskId, nextStep: task.nextStep });
      try {
        await deps.audit?.("tasks.forceRelease", `${task.goal} by ${by}`);
      } catch {
      }
      logger?.info("人工释放租约", { taskId, by });
    },
    async startWork(projectId, input) {
      await requireProject(projectId);
      const actor = input.actor.trim();
      if (!actor) throw new Error("开工身份不能为空");
      if (input.goal?.trim()) {
        const task2 = await this.createTask({ projectId, goal: input.goal.trim(), scope: input.scope?.trim() || void 0 });
        const held2 = await this.claim(task2.id, { explicit: actor });
        return { ...held2, task: await tasks.get(task2.id), created: true, source: "goal" };
      }
      const ready = (await tasks.list({ where: { projectId } })).rows.filter((t) => t.projectId === projectId && t.status === "ready" && t.holder == null && t.leaseToken == null).sort((a, b) => a.createdAt - b.createdAt)[0];
      if (ready) {
        const held2 = await this.claim(ready.id, { explicit: actor });
        return { ...held2, task: await tasks.get(ready.id), created: false, source: "task" };
      }
      const st = await readStatus(projectId);
      const goal = st.next.trim();
      if (!goal) throw new Error("没有可开始的任务，当前状态也没有下一步");
      const task = await this.createTask({ projectId, goal, scope: input.scope?.trim() || void 0 });
      const held = await this.claim(task.id, { explicit: actor });
      return { ...held, task: await tasks.get(task.id), created: true, source: "next" };
    },
    async finishWork(taskId, input) {
      const task = await tasks.get(taskId);
      if (!task) throw new Error(`任务不存在：${taskId}`);
      const actor = input.actor.trim();
      if (!actor) throw new Error("收尾身份不能为空");
      const updated = await this.updateTask(taskId, {
        status: "done",
        nextStep: input.nextStep,
        leaseToken: input.token,
        actor,
        noAutoProgress: true
      });
      const prevStatus = await readStatus(task.projectId);
      const nextStatus = input.summary?.trim() || input.next?.trim() ? updateStatus(prevStatus, { summary: input.summary?.trim() || void 0, next: input.next?.trim() || void 0 }, clock) : prevStatus;
      if (nextStatus !== prevStatus) await statuses.save(nextStatus);
      await autoProgress(task.projectId, actor, "handoff", input.summary?.trim() || `完成任务：${task.goal}`, { taskId, nextStep: input.nextStep || updated.nextStep });
      logger?.info("收尾任务", { taskId, actor });
      return { task: updated, status: nextStatus };
    },
    // ---------- 进展记录（只增不改） ----------
    async addProgress(projectId, input) {
      await requireProject(projectId);
      if (!progress) throw new Error("进展记录存储未装配");
      const actor = input.actor.trim();
      if (!actor) throw new Error("写入身份不能为空");
      const content = input.content.trim();
      if (!content) throw new Error("内容不能为空");
      const types = ["start", "change", "progress", "handoff"];
      if (!types.includes(input.type)) throw new Error(`进展类型不合法：${input.type}`);
      let task = null;
      if (input.taskId) {
        task = await tasks.get(input.taskId);
        if (!task || task.projectId !== projectId) throw new Error(`任务不存在：${input.taskId}`);
        if (task.leaseToken != null) {
          if (input.leaseToken == null || input.leaseToken !== task.leaseToken) {
            throw new Error("关联任务的写入需要有效租约编号（任务可能已被接管）");
          }
        }
      }
      const entry = {
        id: ids.newId(),
        projectId,
        at: clock.now(),
        actor,
        type: input.type,
        taskId: input.taskId,
        content,
        nextStep: input.nextStep?.trim() || void 0,
        leaseToken: input.leaseToken
      };
      await progress.save(entry);
      logger?.info("登记进展", { projectId, type: input.type, actor });
      return entry;
    },
    async listProgress(projectId, limit = 100) {
      await requireProject(projectId);
      return readProgress(projectId, limit);
    },
    // ---------- 决策 ----------
    async addDecision(projectId, input) {
      await requireProject(projectId);
      const all = (await decisions.list({ where: { projectId } })).rows.filter((d2) => d2.projectId === projectId);
      const dec = nextDecisionNumber(all);
      const d = createDecision({ ids, clock }, projectId, dec, input);
      await decisions.save(d);
      logger?.info("记决策", { projectId, dec: d.dec, title: d.title });
      return d;
    },
    async listDecisions(projectId) {
      await requireProject(projectId);
      return readDecisions(projectId, 200);
    },
    // ---------- 工作区（多设备协作） ----------
    async checkin(projectId, input) {
      await requireProject(projectId);
      const ws = checkinWorkspace({ clock }, { ...input, projectId });
      await workspaces.save(ws);
      return ws;
    },
    async checkout(projectId, workspaceId) {
      await requireProject(projectId);
      const ws = await workspaces.get(workspaceId);
      if (!ws || ws.projectId !== projectId) throw new Error(`工作区不存在：${workspaceId}`);
      const left = markLeft(ws);
      await workspaces.save(left);
      return left;
    },
    async listWorkspaces(projectId) {
      await requireProject(projectId);
      return readWorkspaces(projectId);
    },
    // ---------- 日志 ----------
    async log(projectId, holder, message, extra) {
      await requireProject(projectId);
      const entry = {
        id: ids.newId(),
        projectId,
        holder,
        message,
        progress: extra?.progress,
        next: extra?.next,
        at: clock.now()
      };
      await logs.save(entry);
      const page = await logs.list({ where: { projectId }, orderBy: { field: "at", direction: "desc" } });
      const overflow = page.rows.filter((l) => l.projectId === projectId).slice(LOG_KEEP);
      for (const old of overflow) await logs.remove(old.id);
    },
    async listLogs(projectId, limit) {
      await requireProject(projectId);
      return readLogs(projectId, limit);
    },
    // ---------- 领域分片：资源/帮助/信息流水/交付物（services/*） ----------
    ...resource.service,
    ...help,
    ...ledger,
    ...artifacts,
    ...views
  };
}
function assembleDashboard(deps) {
  const source = (collection) => deps.source(collection);
  return createDashboardService({
    projects: source("projects"),
    tasks: source("tasks"),
    leases: source("leases"),
    decisions: source("decisions"),
    statuses: source("statuses"),
    workspaces: source("workspaces"),
    logs: source("logs"),
    services: source("services"),
    serviceHistory: source("service_history"),
    configs: source("configs"),
    progress: source("progress"),
    helpdocs: source("helpdocs"),
    helpAtoms: source("help_atoms"),
    helpChecks: source("help_checks"),
    controlplanes: source("controlplanes"),
    runtimeIds: source("runtime_ids"),
    ledger: source("ledger"),
    // 集合名避让：不能以 ledger 开头，否则 KV 键前缀与流水表重叠（注册行会被当成流水捞出来）
    ledgerCategories: source("ledgerreg"),
    // 专家交付物登记（黑板制品区）：独立集合，字段契约见地基 kernel/domain/artifact.ts
    artifacts: source("artifacts"),
    // 用户表格视图偏好：按账号跨设备同步
    tableViews: source("tableviews"),
    ids: deps.ids,
    clock: deps.clock,
    logger: deps.logger,
    random: deps.random,
    configSource: deps.configSource,
    audit: deps.audit,
    adapterCatalog: deps.adapterCatalog
  });
}
const MAX_TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1e3;
const DEFAULT_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
function normalizeTokenTtl(ttlMs) {
  if (!ttlMs || !Number.isFinite(ttlMs)) return DEFAULT_TOKEN_TTL_MS;
  return Math.min(Math.max(ttlMs, 6e4), MAX_TOKEN_TTL_MS);
}
function isActive(record, now) {
  return record.expiresAt > now;
}
function remainingMs(record, now) {
  return Math.max(0, record.expiresAt - now);
}
const SCOPE_DEFAULT_FIELD = { member: "projectId" };
const SCOPE_DEFAULT_DIMENSION = "project";
function describeScope(scope) {
  if (!scope) return "none";
  if (scope.kind === "all") return "all";
  if (scope.kind === "member") {
    return `member:${scope.field ?? SCOPE_DEFAULT_FIELD.member}:${scope.dimension ?? SCOPE_DEFAULT_DIMENSION}`;
  }
  if (scope.kind === "own") return `own:${scope.field ?? "(未声明)"}`;
  return `unknown:${String(scope.kind)}`;
}
function ownIds(subject) {
  const id = subject.actorId.trim();
  return id ? [id] : [];
}
function decideScope(scope, subject) {
  if (!scope) return { allow: true, filter: null };
  if (!subject) return { allow: false, reason: "缺少主体：无法判定数据范围" };
  if (subject.global) return { allow: true, filter: null };
  if (scope.kind === "all") return { allow: true, filter: null };
  if (scope.kind === "member") {
    const field = scope.field ?? SCOPE_DEFAULT_FIELD.member;
    if (!field) return { allow: false, reason: "数据范围缺少归属字段" };
    const dimension = scope.dimension ?? SCOPE_DEFAULT_DIMENSION;
    const ids = (subject.memberships?.[dimension] ?? []).filter((id) => Boolean(id));
    if (!ids.length) return { allow: false, reason: `主体不属于任何 ${dimension}：拒绝访问` };
    return { allow: true, filter: { field, op: "in", value: [...ids] } };
  }
  if (scope.kind === "own") {
    const field = scope.field;
    if (!field) return { allow: false, reason: "自有范围未声明归属字段" };
    const ids = ownIds(subject);
    if (!ids.length) return { allow: false, reason: "缺少主体标识：拒绝访问" };
    return { allow: true, filter: { field, op: "in", value: ids } };
  }
  return { allow: false, reason: `未知数据范围规则：${describeScope(scope)}` };
}
function inScope(scope, subject, row) {
  const decision = decideScope(scope, subject);
  if (!decision.allow) return false;
  if (!decision.filter) return true;
  if (!row) return false;
  const value = row[decision.filter.field];
  const expected = decision.filter.value;
  return Array.isArray(expected) && expected.includes(value);
}
function scopeValues(scope, subject) {
  const decision = decideScope(scope, subject);
  if (!decision.allow) return "deny";
  if (!decision.filter) return "all";
  return Array.isArray(decision.filter.value) ? decision.filter.value : "deny";
}
const ALL = { kind: "all" };
const P = (permission, audit = "none", scope = ALL) => ({ permission, audit, scope });
const W = (permission, audit = "write", scope = ALL) => ({ permission, audit, scope });
const OPEN = (audit = "none") => ({ permission: null, audit, scope: ALL });
const PROJECT_ACTION_ACCESS = {
  list: OPEN(),
  // 项目清单按成员关系裁剪：管理员全量，成员只看到自己参与的项目（无成员关系 = 空清单，不是全集）
  projects: P("projects.view", "none", { kind: "member", field: "id" }),
  "project.register": W("projects.manage"),
  brief: P("projects.view"),
  status: P("projects.view"),
  report: W("projects.manage"),
  "work.start": W("projects.manage"),
  "work.update": W("projects.manage"),
  "work.finish": W("projects.manage"),
  "tasks.list": P("projects.view"),
  "tasks.create": W("projects.manage"),
  "tasks.update": W("projects.manage"),
  claim: W("projects.manage"),
  release: W("projects.manage"),
  "decisions.create": W("projects.manage"),
  "decisions.list": P("projects.view"),
  checkin: W("projects.manage"),
  checkout: W("projects.manage"),
  "workspaces.list": P("projects.view"),
  log: W("projects.manage"),
  "logs.list": P("projects.view"),
  config: OPEN("all"),
  "adapters.list": P("services.view"),
  "services.list": P("services.view"),
  "services.upsert": W("services.manage"),
  "services.remove": W("services.manage"),
  "services.due": P("services.view"),
  controlplanes: OPEN(),
  "controlplane.upsert": W("projects.manage"),
  help: OPEN(),
  "help.atoms": OPEN(),
  "helpdoc.upsert": W("help.edit"),
  "help.atom.upsert": W("help.edit"),
  "help.atom.move": W("help.edit"),
  "help.atom.remove": W("help.edit"),
  "config.get": P("projects.view"),
  "config.set": W("projects.manage"),
  "config.remove": W("projects.manage"),
  "ledger.category.add": W("ledger.write"),
  "ledger.category.update": W("ledger.write"),
  "ledger.append": W("ledger.write"),
  "ledger.categories": P("ledger.read"),
  "ledger.rule.set": W("ledger.write"),
  "ledger.sweep": W("ledger.write"),
  "ledger.status.set": W("ledger.write"),
  "ledger.reply": W("ledger.write"),
  "ledger.stats": P("ledger.read"),
  "ledger.search": P("ledger.read"),
  "artifact.register": W("artifacts.manage"),
  "artifact.list": P("projects.view"),
  "artifact.chain": P("projects.view"),
  "artifact.audit": P("projects.view")
};
const RPC_METHOD_ACCESS = {
  registerProject: W("projects.manage"),
  getProject: P("projects.view"),
  findProject: P("projects.view"),
  findProjectByRuntimeId: P("projects.view"),
  rotateRuntimeId: W("projects.manage"),
  archiveProject: W("projects.manage"),
  restoreProject: W("projects.manage"),
  listProjects: P("projects.view"),
  // 归档位是管理面视图（与归档/解除归档同一权限点），不向普通成员开放
  listArchivedProjects: W("projects.manage"),
  // 跨项目聚合视图：按成员关系裁剪；通用 rpc 分发不带裁剪，因此只对全量主体（管理员）放行
  listOverviews: P("projects.view", "none", { kind: "member", field: "id" }),
  brief: P("projects.view"),
  // 项目工作台：成员授权模型落地前只对全量主体放行（避免按 id 越权读取他人项目）
  workbench: P("projects.view", "none", { kind: "member", field: "id" }),
  getStatus: P("projects.view"),
  reportProgress: W("projects.manage"),
  createTask: W("projects.manage"),
  getTask: P("projects.view"),
  listTasks: P("projects.view"),
  listActiveTasks: P("projects.view"),
  updateTask: W("projects.manage"),
  claim: W("projects.manage"),
  renewLease: W("projects.manage"),
  release: W("projects.manage"),
  forceReleaseTask: W("projects.manage"),
  startWork: W("projects.manage"),
  finishWork: W("projects.manage"),
  addProgress: W("projects.manage"),
  listProgress: P("projects.view"),
  addDecision: W("projects.manage"),
  listDecisions: P("projects.view"),
  checkin: W("projects.manage"),
  checkout: W("projects.manage"),
  listWorkspaces: P("projects.view"),
  log: W("projects.manage"),
  listLogs: P("projects.view"),
  listProjectServices: P("services.view"),
  listAllProjectServices: P("services.view"),
  registerProjectService: W("services.manage"),
  updateProjectService: W("services.manage"),
  removeProjectService: W("services.manage"),
  listServiceHistory: P("services.view"),
  listDueServices: P("services.view"),
  getServiceReferences: P("services.view"),
  revealProjectServiceSecret: W("credentials.reveal", "all"),
  getProjectConfig: P("projects.view"),
  setConfigItem: W("projects.manage"),
  removeConfigItem: W("projects.manage"),
  buildConfig: P("projects.view"),
  resolveRuntime: P("projects.view"),
  upsertHelpDoc: W("help.edit"),
  getHelpDoc: P("help.view"),
  listHelpAtoms: P("help.view"),
  upsertHelpAtom: W("help.edit"),
  moveHelpAtom: W("help.edit"),
  removeHelpAtom: W("help.edit"),
  getHelpTree: P("help.view"),
  upsertControlPlane: W("projects.manage"),
  listControlPlanes: P("projects.view"),
  getControlPlane: P("projects.view"),
  addLedgerCategory: W("ledger.write"),
  appendLedger: W("ledger.write"),
  searchLedger: P("ledger.read"),
  searchLedgerPage: P("ledger.read"),
  searchLedgerGroups: P("ledger.read"),
  searchLedgerKeys: P("ledger.read"),
  listLedgerCategories: P("ledger.read"),
  setLedgerRule: W("ledger.write"),
  sweepLedger: W("ledger.write"),
  setLedgerStatus: W("ledger.write"),
  replyLedger: W("ledger.write"),
  ledgerStats: P("ledger.read"),
  updateLedgerCategory: W("ledger.write"),
  registerArtifact: W("artifacts.manage"),
  listArtifacts: P("projects.view"),
  artifactChain: P("projects.view"),
  hasAudit: P("projects.view"),
  // 个人表格视图跨设备同步：read 只缓存跳过（见 cache-policy bypass），write 仍拒绝只读令牌
  getTableViewSync: P("projects.view"),
  saveTableViewSync: W("projects.view")
};
const SHELL_ACTION_ACCESS = {
  "accounts.list": { level: "manage", ...P("accounts.view") },
  "accounts.create": { level: "manage", ...W("accounts.invite") },
  "relations.list": { level: "manage", ...P("accounts.view") },
  "relations.set": { level: "manage", ...W("accounts.role") },
  "accounts.password": { level: "manage", ...W("accounts.reset") },
  "accounts.ban": { level: "manage", ...W("accounts.ban") },
  "accounts.invite": { level: "manage", ...W("accounts.invite") },
  "accounts.setRole": { level: "manage", ...W("accounts.role") },
  "accounts.resetPassword": { level: "manage", ...W("accounts.reset") },
  "accounts.revoke": { level: "manage", ...W("accounts.ban") },
  "accounts.approve": { level: "manage", ...W("accounts.invite") },
  "accounts.reject": { level: "manage", ...W("accounts.invite") },
  "tokens.list": { level: "manage", ...P("settings.view") },
  "tokens.create": { level: "manage", ...W("settings.manage") },
  "tokens.revoke": { level: "manage", ...W("settings.manage") },
  "audit.list": { level: "manage", ...P("audit.view", "all") },
  "audit.export": { level: "manage", ...P("audit.view", "all") },
  "settings.get": { level: "manage", ...P("settings.view") },
  "settings.update": { level: "manage", ...W("settings.manage") },
  "roles.list": { level: "manage", ...P("roles.view") },
  "roles.upsert": { level: "manage", ...W("roles.manage") },
  "roles.remove": { level: "manage", ...W("roles.manage") },
  "sessions.list": { level: "self", ...OPEN() },
  "sessions.revokeOthers": { level: "self", ...OPEN("write") },
  "auth.changePassword": { level: "self", ...OPEN("write") },
  // 两步验证自助管理：本人会话 + 密码/验证码二次确认；全量写审计
  "auth.mfa.enable": { level: "self", ...OPEN("write") },
  "auth.mfa.confirm": { level: "self", ...OPEN("write") },
  "auth.mfa.disable": { level: "self", ...OPEN("write") },
  "auth.register": { level: "public", ...OPEN("write") },
  "auth.forgot": { level: "public", ...OPEN("write") },
  "auth.reset": { level: "public", ...OPEN("write") }
};
class ActionHttpError extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function isTextOut(value) {
  return typeof value === "object" && value !== null && value.text === true && typeof value.body === "string";
}
function str$4(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
function num$1(v) {
  if (v == null || v === "") return void 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : void 0;
}
function ctxActor(ctx) {
  return ctx.projectId || "AI";
}
async function resolveProject(svc, nameOrId) {
  const project = await svc.findProject(nameOrId);
  if (!project) throw new ActionHttpError(404, `项目不存在：${nameOrId}`);
  return project;
}
function holderClues(args, headers) {
  return {
    explicit: str$4(args.holder) || str$4(args.explicit) || void 0,
    tool: str$4(args.tool) || headers["x-tool"] || void 0,
    host: str$4(args.host) || headers["x-host"] || void 0
  };
}
const RPC_METHODS = new Set(DASHBOARD_RPC_METHODS);
const DASHBOARD_API_CATALOG = [
  { name: "list", method: "GET", auth: "none", description: "列出全部接口" },
  { name: "help", method: "GET", auth: "none", description: "接入帮助：新设备按这份流程开工" },
  { name: "projects", method: "GET", auth: "session", description: "项目表：驾驶舱第一层，所有项目（按更新时间倒序）" },
  { name: "project.register", method: "POST", auth: "session", description: "登记项目（项目标识、名称、简介、仓库地址；名称唯一；带已登记标识则为更新档案；自动发运行凭证并建初始状态）" },
  { name: "brief", method: "GET", auth: "session", description: "读现场：一次拿到项目身份与仓库地址、当前状态、任务预约、进展、决策（任何 AI 开工先读它）" },
  { name: "work.start", method: "POST", auth: "session", description: "一句话开工：指定 goal 则建任务并领取；不指定则自动领取一个就绪任务，没有就按当前状态的下一步创建并领取；自动记进展" },
  { name: "work.update", method: "POST", auth: "session", description: "更新当前任务（带租约号）：状态、下一步、范围；可同时带 summary/next 更新项目当前状态；自动记进展" },
  { name: "work.finish", method: "POST", auth: "session", description: "收尾交接：完成任务、更新项目当前状态（进展+下一步）、自动写交接记录并释放预约" },
  { name: "tasks.list", method: "GET", auth: "session", description: "查看项目任务预约清单" },
  { name: "decisions.create", method: "POST", auth: "session", description: "追加一条项目决策（标题、内容及原因、记录人）" },
  { name: "decisions.list", method: "GET", auth: "session", description: "查看项目决策记录" },
  { name: "config", method: "GET", auth: "project-id", description: "取项目运行时配置（项目凭运行凭证只读拉取）" },
  { name: "config.get", method: "GET", auth: "session", description: "管理面：查看某项目的配置项清单" },
  { name: "config.set", method: "POST", auth: "session", description: "管理面：新增/修改某项目的配置项（需项目配置管理权限）" },
  { name: "config.remove", method: "POST", auth: "session", description: "管理面：删除某项目的配置项（需项目配置管理权限）" },
  { name: "controlplanes", method: "GET", auth: "none", description: "控制面登记：新环境据此拉取 AGENTS" },
  { name: "controlplane.upsert", method: "POST", auth: "session", description: "登记或更新控制面版本" },
  { name: "adapters.list", method: "GET", auth: "session", description: "服务适配器目录（能力 → 可用适配器与配置字段声明；来自代码即目录的生成投影）" },
  { name: "settings.get", method: "GET", auth: "session", description: "系统设置与通道状态（注册策略、身份字段开关；通道由项目服务绑定推导）" },
  { name: "settings.update", method: "POST", auth: "session", description: "更新系统设置（需 settings.manage）" },
  { name: "roles.list", method: "GET", auth: "session", description: "角色与权限点清单（RBAC）" },
  { name: "roles.upsert", method: "POST", auth: "session", description: "新建/更新角色与权限点（需 roles.manage）" },
  { name: "roles.remove", method: "POST", auth: "session", description: "删除自定义角色（需 roles.manage）" },
  { name: "accounts.invite", method: "POST", auth: "session", description: "邀请建号：邮箱通道可用发设密邮件，否则返回一次性初始口令（首次登录强制改密）" },
  { name: "accounts.setRole", method: "POST", auth: "session", description: "修改账号角色（需 accounts.role）" },
  { name: "accounts.resetPassword", method: "POST", auth: "session", description: "管理员协助重置：邮箱通道可用发设密邮件，否则发一次性初始口令（需 accounts.reset）" },
  { name: "accounts.revoke", method: "POST", auth: "session", description: "强制账号下线（吊销该账号全部会话）" },
  { name: "accounts.approve", method: "POST", auth: "session", description: "审批制：通过自助注册申请" },
  { name: "accounts.reject", method: "POST", auth: "session", description: "审批制：拒绝自助注册申请" },
  { name: "auth.register", method: "POST", auth: "none", description: "自助注册（受注册策略开关控制：closed 拒绝 / approval 待审批 / open 直接激活）" },
  { name: "sessions.list", method: "GET", auth: "session", description: "我的登录设备列表（当前会话标记）" },
  { name: "sessions.revokeOthers", method: "POST", auth: "session", description: "退出其他设备" },
  { name: "services.list", method: "GET", auth: "session", description: "项目服务总览（跨项目只读汇总；新增/修改在项目内「服务与配置」）" },
  { name: "services.upsert", method: "POST", auth: "session", description: "在项目内登记/更新项目服务与凭据（必须带 projectId）" },
  { name: "services.remove", method: "POST", auth: "session", description: "软删项目服务（被运行配置引用时拒绝）" },
  { name: "services.due", method: "GET", auth: "session", description: "已过期与 7 天内将到期的项目服务（提醒依据）" },
  { name: "ledger.category.add", method: "POST", auth: "session", description: "登记信息类别（说明必填：存什么、内容怎么写——AI 检索与写入前先读它）；重名拒绝" },
  { name: "ledger.category.update", method: "POST", auth: "session", description: "修订类别说明（契约演化：名字是身份不可改，只动说明）；类别未登记或说明为空拒绝" },
  { name: "ledger.append", method: "POST", auth: "session", description: "登记一条信息流水（必须挂项目 projectId；类别必须已登记，未知类别拒绝并返回指引；存端零排除）" },
  { name: "ledger.search", method: "GET", auth: "session", description: "检索信息流水（按项目 projectId / 类别 / 主体 / 状态 / 关键词，最新在前；结果带类别名）" },
  { name: "ledger.categories", method: "GET", auth: "session", description: "类别注册表：视图与检索的驱动源（含说明、计数与清理规则）" },
  { name: "ledger.rule.set", method: "POST", auth: "session", description: "给已登记类别绑/解绑清理规则（count 条数 / days 天数 / none 永久）" },
  { name: "ledger.sweep", method: "POST", auth: "session", description: "规则清扫：对所有绑规则类别执行一遍" },
  { name: "ledger.status.set", method: "POST", auth: "session", description: "流水状态单向推进 open→doing→done（协作闭环）；无状态条目从 open 起步" },
  { name: "ledger.reply", method: "POST", auth: "session", description: "跟进/回复：以协作留言类追加新条目挂 refId 指向原条（追加语义，原条不动）" },
  { name: "ledger.stats", method: "GET", auth: "session", description: "类别 × 状态统计（工作视图驱动源，按项目 projectId；缺省全项目）：各类 open/doing/done/total" },
  { name: "artifact.register", method: "POST", auth: "session", description: "登记一份专家交付物（角色/类型/uri+commit+校验/判定/证据包/前置引用；全文在 uri，不塞摘要）" },
  { name: "artifact.list", method: "GET", auth: "session", description: "按项目列交付物（可按角色/类型过滤）——黑板制品区的检索面" },
  { name: "artifact.chain", method: "GET", auth: "session", description: "回放：从一份交付物沿前置引用追溯到源头（防环）" },
  { name: "artifact.audit", method: "GET", auth: "session", description: "项目是否已有终审通过的证据包（证据全 pass 且无待人工门）" }
];
const DASHBOARD_ACTIONS = {
  "list": {
    level: "public",
    async run() {
      return { version: 1, apis: DASHBOARD_API_CATALOG };
    }
  },
  "projects": {
    level: "authed",
    async run(svc, _args, ctx) {
      const ids = scopeValues(PROJECT_ACTION_ACCESS.projects?.scope, ctx.viewer);
      if (ids === "deny") return { projects: [] };
      return { projects: await svc.listProjects(ids === "all" ? void 0 : ids) };
    }
  },
  "project.register": {
    level: "authed",
    async run(svc, args) {
      const id = str$4(args.id) || void 0;
      const repo = str$4(args.repo).trim();
      if (!repo && !(id && await svc.getProject(id))) throw new ActionHttpError(400, "仓库地址必填：跨设备的 AI 靠它 clone 仓库");
      return { project: await svc.registerProject({
        id,
        name: str$4(args.name),
        summary: str$4(args.summary) || void 0,
        repo: repo || void 0
      }) };
    }
  },
  "brief": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.project) || ctx.query.project || "");
      return await svc.brief(project.id);
    }
  },
  "status": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.project) || ctx.query.project || "");
      return await svc.getStatus(project.id);
    }
  },
  "report": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      const patch = args.patch && typeof args.patch === "object" ? args.patch : args;
      return await svc.reportProgress(project.id, {
        summary: patch.summary == null ? void 0 : str$4(patch.summary),
        next: patch.next == null ? void 0 : str$4(patch.next)
      });
    }
  },
  "work.start": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.startWork(project.id, {
        actor: str$4(args.actor) || ctx.holder,
        goal: str$4(args.goal) || void 0,
        scope: str$4(args.scope) || void 0
      });
    }
  },
  "work.update": {
    level: "authed",
    async run(svc, args, ctx) {
      const taskId = str$4(args.task || args.id);
      if (!taskId) throw new ActionHttpError(400, "缺少任务 id");
      const token = num$1(args.token ?? args.leaseToken);
      const task = await svc.updateTask(taskId, {
        status: args.status == null ? void 0 : str$4(args.status),
        nextStep: args.nextStep == null ? void 0 : str$4(args.nextStep),
        scope: args.scope == null ? void 0 : str$4(args.scope),
        goal: args.goal == null ? void 0 : str$4(args.goal),
        leaseToken: token,
        actor: str$4(args.actor) || ctx.holder
      });
      const status = args.summary != null || args.next != null ? await svc.reportProgress(task.projectId, {
        summary: args.summary == null ? void 0 : str$4(args.summary),
        next: args.next == null ? void 0 : str$4(args.next)
      }) : void 0;
      return { task, status };
    }
  },
  "work.finish": {
    level: "authed",
    async run(svc, args, ctx) {
      const taskId = str$4(args.task || args.id);
      if (!taskId) throw new ActionHttpError(400, "缺少任务 id");
      return await svc.finishWork(taskId, {
        actor: str$4(args.actor) || ctx.holder,
        token: num$1(args.token ?? args.leaseToken),
        summary: str$4(args.summary) || void 0,
        nextStep: str$4(args.nextStep) || void 0,
        next: str$4(args.next) || void 0
      });
    }
  },
  "tasks.list": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return { tasks: await svc.listTasks(project.id) };
    }
  },
  "tasks.create": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.createTask({
        projectId: project.id,
        goal: str$4(args.goal),
        face: str$4(args.face) || "project",
        boundary: str$4(args.boundary) || void 0,
        acceptance: str$4(args.acceptance) || void 0,
        nextStep: str$4(args.nextStep) || void 0
      });
    }
  },
  "tasks.update": {
    level: "authed",
    async run(svc, args) {
      return await svc.updateTask(str$4(args.id), {
        goal: args.goal == null ? void 0 : str$4(args.goal),
        status: args.status == null ? void 0 : str$4(args.status),
        nextStep: args.nextStep == null ? void 0 : str$4(args.nextStep),
        holder: args.holder == null ? void 0 : str$4(args.holder)
      });
    }
  },
  "claim": {
    level: "authed",
    async run(svc, args, ctx) {
      return await svc.claim(str$4(args.task), holderClues(args, ctx.headers));
    }
  },
  "release": {
    level: "authed",
    async run(svc, args, ctx) {
      await svc.release(str$4(args.task), holderClues(args, ctx.headers));
      return { ok: true };
    }
  },
  "decisions.create": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.addDecision(project.id, { title: str$4(args.title), content: str$4(args.content) });
    }
  },
  "decisions.list": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return { decisions: await svc.listDecisions(project.id) };
    }
  },
  "checkin": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.project));
      const holder = ctx.holder;
      const workspace = await svc.checkin(project.id, {
        id: str$4(args.id) || `ws-${holder}`,
        device: str$4(args.device) || "未知设备",
        branch: str$4(args.branch) || "未指定",
        doing: str$4(args.doing) || "未说明",
        sessions: num$1(args.sessions) ?? 1
      });
      if (str$4(args.log)) {
        await svc.log(project.id, holder, str$4(args.log), {
          progress: str$4(args.progress) || void 0,
          next: str$4(args.next) || void 0
        });
      }
      let status;
      if (args.progress != null || args.next != null) {
        status = await svc.reportProgress(project.id, {
          summary: args.progress == null ? void 0 : str$4(args.progress),
          next: args.next == null ? void 0 : str$4(args.next)
        });
      }
      return { workspace, status };
    }
  },
  "checkout": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.checkout(project.id, str$4(args.ws) || str$4(args.id));
    }
  },
  "workspaces.list": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return { workspaces: await svc.listWorkspaces(project.id) };
    }
  },
  "log": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.project));
      await svc.log(project.id, str$4(args.holder) || ctx.holder, str$4(args.message), {
        progress: str$4(args.progress) || void 0,
        next: str$4(args.next) || void 0
      });
      return { ok: true };
    }
  },
  "logs.list": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return { logs: await svc.listLogs(project.id, num$1(args.limit) ?? 20) };
    }
  },
  "config": {
    level: "project-id",
    async run(svc, _args, ctx) {
      const hit = await svc.resolveRuntime(str$4(ctx.projectId));
      if (!hit) throw new ActionHttpError(404, "project_not_found");
      if (hit.expired) throw new ActionHttpError(402, "expired");
      return await svc.buildConfig(hit.project.id);
    }
  },
  "adapters.list": {
    level: "authed",
    async run(_svc, _args, ctx) {
      return { capabilities: SERVICE_CAPABILITIES, adapters: ctx.catalog.descriptors() };
    }
  },
  "services.list": {
    level: "authed",
    async run(svc) {
      return { services: await svc.listAllProjectServices() };
    }
  },
  "services.upsert": {
    level: "authed",
    async run(svc, args, ctx) {
      const project = await resolveProject(svc, str$4(args.projectId || args.project));
      const attrs = args.attrs && typeof args.attrs === "object" && !Array.isArray(args.attrs) ? args.attrs : void 0;
      const expiresAt = typeof args.expiresAt === "number" ? args.expiresAt : void 0;
      const rotateAt = typeof args.rotateAt === "number" ? args.rotateAt : void 0;
      const adapter = args.adapter == null ? void 0 : str$4(args.adapter).trim();
      const capability = adapter ? ctx.catalog.capabilityOf(adapter) : void 0;
      if (adapter && !ctx.catalog.has(adapter)) {
        const all = ctx.catalog.descriptors().map((d) => d.key);
        throw new Error(`未知适配器：${adapter}（可选：${all.join(" / ") || "暂无"}）`);
      }
      const kind = args.kind == null ? void 0 : str$4(args.kind);
      const status = args.status === "disabled" ? "disabled" : args.status === "enabled" ? "enabled" : void 0;
      if (str$4(args.id)) {
        return await svc.updateProjectService(str$4(args.id), {
          name: args.name == null ? void 0 : str$4(args.name),
          kind: kind ?? capability,
          adapter,
          note: args.note == null ? void 0 : str$4(args.note),
          secret: args.secret == null ? void 0 : str$4(args.secret),
          status,
          attrs,
          expiresAt,
          rotateAt
        }, ctxActor(ctx));
      }
      return await svc.registerProjectService(project.id, {
        name: str$4(args.name),
        kind: kind || capability || "未分类",
        adapter,
        note: args.note == null ? void 0 : str$4(args.note),
        secret: str$4(args.secret),
        status,
        attrs,
        expiresAt,
        rotateAt
      }, ctxActor(ctx));
    }
  },
  "services.remove": {
    level: "authed",
    async run(svc, args, ctx) {
      await svc.removeProjectService(str$4(args.id), ctxActor(ctx));
      return { ok: true };
    }
  },
  "services.due": {
    level: "authed",
    async run(svc, args) {
      return await svc.listDueServices(args.projectId == null ? void 0 : str$4(args.projectId));
    }
  },
  // ---------- 凭据 / 帮助文档（协作与自动化最小登记） ----------
  "controlplanes": {
    level: "public",
    async run(svc) {
      return { controlplanes: await svc.listControlPlanes() };
    }
  },
  "controlplane.upsert": {
    level: "manage",
    async run(svc, args) {
      return await svc.upsertControlPlane({
        id: str$4(args.id) || void 0,
        name: str$4(args.name),
        repo: str$4(args.repo),
        version: str$4(args.version),
        entry: str$4(args.entry) || "AGENTS/README.md",
        status: str$4(args.status) === "deprecated" ? "deprecated" : "active",
        description: str$4(args.description) || void 0
      });
    }
  },
  "help": {
    level: "public",
    async run(svc, args, ctx) {
      const scope = str$4(args.scope) || ctx.query.scope || "global";
      const { scopes, atoms, tree, checkRun } = await svc.getHelpTree();
      return { scopes, atoms, tree, checkRun, helpDoc: await svc.getHelpDoc(scope) };
    }
  },
  "help.atoms": {
    level: "public",
    async run(svc) {
      return await svc.getHelpTree();
    }
  },
  "helpdoc.upsert": {
    level: "authed",
    async run(svc, args) {
      return await svc.upsertHelpDoc({
        id: str$4(args.id) || void 0,
        scope: str$4(args.scope) || "global",
        title: str$4(args.title),
        content: str$4(args.content),
        url: str$4(args.url) || void 0
      });
    }
  },
  "help.atom.upsert": {
    level: "authed",
    async run(svc, args) {
      return await svc.upsertHelpAtom({
        id: str$4(args.id) || void 0,
        parentId: args.parentId === void 0 ? void 0 : str$4(args.parentId) || null,
        scope: isHelpScope(str$4(args.scope)) ? str$4(args.scope) : void 0,
        order: args.order === void 0 ? void 0 : Number(args.order),
        title: str$4(args.title),
        content: str$4(args.content),
        audience: str$4(args.audience) || void 0
      });
    }
  },
  "help.atom.move": {
    level: "authed",
    async run(svc, args) {
      return await svc.moveHelpAtom(str$4(args.id), {
        ...args.parentId === void 0 ? {} : { parentId: str$4(args.parentId) || null },
        ...args.order === void 0 ? {} : { order: Number(args.order) }
      });
    }
  },
  "help.atom.remove": {
    level: "authed",
    async run(svc, args) {
      await svc.removeHelpAtom(str$4(args.id));
      return { ok: true };
    }
  },
  "config.get": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.getProjectConfig(project.id);
    }
  },
  "config.set": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      const raw = args.item && typeof args.item === "object" ? args.item : args;
      const item = {
        key: str$4(raw.key),
        label: str$4(raw.label),
        value: raw.value === void 0 || raw.value === null || raw.value === "" ? void 0 : str$4(raw.value),
        fromServiceId: raw.fromServiceId === void 0 || raw.fromServiceId === null || raw.fromServiceId === "" ? void 0 : str$4(raw.fromServiceId),
        fromShared: raw.fromShared === void 0 || raw.fromShared === null || raw.fromShared === "" ? void 0 : str$4(raw.fromShared),
        note: str$4(raw.note) || void 0
      };
      return await svc.setConfigItem(project.id, item);
    }
  },
  "config.remove": {
    level: "authed",
    async run(svc, args) {
      const project = await resolveProject(svc, str$4(args.project));
      return await svc.removeConfigItem(project.id, str$4(args.key));
    }
  },
  // ---------- 信息流水（005 v2：一张表通吃、存端零排除、类别先行、规则驱动清理） ----------
  "ledger.category.add": {
    level: "authed",
    async run(svc, args) {
      return { category: await svc.addLedgerCategory(str$4(args.name), str$4(args.description)) };
    }
  },
  "ledger.category.update": {
    level: "authed",
    async run(svc, args) {
      return { category: await svc.updateLedgerCategory(str$4(args.name), str$4(args.description)) };
    }
  },
  "ledger.append": {
    level: "authed",
    async run(svc, args, ctx) {
      return await svc.appendLedger({
        projectId: str$4(args.projectId),
        category: str$4(args.category),
        subject: str$4(args.subject) || void 0,
        summary: str$4(args.summary),
        content: str$4(args.content),
        status: str$4(args.status) || void 0,
        refId: str$4(args.refId) || void 0
      }, ctxActor(ctx));
    }
  },
  "ledger.categories": {
    level: "authed",
    async run(svc) {
      return { categories: await svc.listLedgerCategories() };
    }
  },
  "ledger.rule.set": {
    level: "authed",
    async run(svc, args) {
      const kind = str$4(args.kind);
      const rule = kind && kind !== "none" && Number(args.value) > 0 ? { kind, value: Number(args.value) } : null;
      return await svc.setLedgerRule(str$4(args.category), rule);
    }
  },
  "ledger.sweep": {
    level: "authed",
    async run(svc) {
      return await svc.sweepLedger();
    }
  },
  "ledger.status.set": {
    level: "authed",
    async run(svc, args) {
      return { entry: await svc.setLedgerStatus(str$4(args.id), str$4(args.status)) };
    }
  },
  "ledger.reply": {
    level: "authed",
    async run(svc, args, ctx) {
      return {
        entry: await svc.replyLedger(str$4(args.refId), {
          summary: str$4(args.summary),
          content: str$4(args.content)
        }, ctxActor(ctx))
      };
    }
  },
  "ledger.stats": {
    level: "authed",
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args };
      return { stats: await svc.ledgerStats(str$4(q.projectId) || void 0) };
    }
  },
  "ledger.search": {
    level: "authed",
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args };
      return {
        entries: await svc.searchLedger({
          projectId: str$4(q.projectId) || void 0,
          category: str$4(q.category) || void 0,
          categories: Array.isArray(q.categories) ? q.categories.map(String).filter(Boolean) : void 0,
          subject: str$4(q.subject) || void 0,
          status: str$4(q.status) || void 0,
          statuses: Array.isArray(q.statuses) ? q.statuses.map(String).filter(Boolean) : void 0,
          q: str$4(q.q) || void 0,
          limit: num$1(q.limit)
        })
      };
    }
  },
  "artifact.register": {
    level: "authed",
    async run(svc, args) {
      return { artifact: await svc.registerArtifact({
        projectId: str$4(args.projectId),
        role: str$4(args.role),
        kind: str$4(args.kind),
        summary: str$4(args.summary),
        uri: str$4(args.uri),
        commit: args.commit ? str$4(args.commit) : void 0,
        checksum: args.checksum ? str$4(args.checksum) : void 0,
        verdict: args.verdict ? str$4(args.verdict) : void 0,
        evidence: Array.isArray(args.evidence) ? args.evidence : void 0,
        refIds: Array.isArray(args.refIds) ? args.refIds.map(String) : void 0,
        requiresHuman: Boolean(args.requiresHuman)
      }) };
    }
  },
  "artifact.list": {
    level: "authed",
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args };
      return { artifacts: await svc.listArtifacts(str$4(q.projectId), {
        role: str$4(q.role) || void 0,
        kind: str$4(q.kind) || void 0
      }) };
    }
  },
  "artifact.chain": {
    level: "authed",
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args };
      return { chain: await svc.artifactChain(str$4(q.rootId)) };
    }
  },
  "artifact.audit": {
    level: "authed",
    async run(svc, args, ctx) {
      const q = { ...ctx.query, ...args };
      return { passed: await svc.hasAudit(str$4(q.projectId)) };
    }
  },
  // 通用 RPC：人用界面把 DashboardService 方法名 + 参数直接转过来（同一套服务端规则）
  "rpc": {
    level: "authed",
    async run(svc, args, ctx) {
      const method = str$4(args.method);
      if (!RPC_METHODS.has(method)) throw new ActionHttpError(400, `不支持的方法：${method}`);
      const scope = RPC_METHOD_ACCESS[method]?.scope;
      if (scope && scope.kind !== "all" && !ctx.viewer?.global) {
        throw new ActionHttpError(403, `方法 ${method} 需要按数据范围裁剪，当前身份不可用`);
      }
      const callArgs = Array.isArray(args.args) ? args.args : [];
      const fn = svc[method];
      return { result: await fn.apply(svc, callArgs) };
    }
  }
};
function createRemoteConfigSource(baseUrl, adminToken) {
  const root = baseUrl.replace(/\/$/, "");
  return {
    async resolve(projectId, runtimeId) {
      const res = await fetch(`${root}/api.node.js?action=config.resolve`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...runtimeId ? { "x-project-id": runtimeId } : {},
          ...adminToken ? { "x-config-admin-token": adminToken } : {}
        },
        body: JSON.stringify({ projectId })
      });
      if (!res.ok) return null;
      const data = await res.json();
      return {
        config: data.config ?? {},
        cacheDays: data.cacheDays ?? 7,
        graceDays: data.graceDays ?? 3
      };
    }
  };
}
function compareValues(a, b) {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), "zh-CN");
}
class ConflictError extends Error {
  status = 409;
  expected;
  actual;
  constructor(message, expected, actual = null) {
    super(message);
    this.name = "ConflictError";
    this.expected = expected;
    this.actual = actual;
  }
}
function initialVersion() {
  return 1;
}
function nextVersion(current) {
  return (Number.isFinite(current) ? Math.trunc(current) : 0) + 1;
}
function paginateOffset(rows, offset, limit) {
  const safeOffset = Math.max(0, offset);
  const safeLimit = Math.max(1, limit);
  return rows.slice(safeOffset, safeOffset + safeLimit);
}
function paginateCursor(rows, cursorKey, cursor, limit) {
  const safeLimit = Math.max(1, limit);
  const start = cursor ? rows.findIndex((r) => cursorKey(r) === cursor) + 1 : 0;
  const page = rows.slice(start, start + safeLimit);
  const nextCursor = start + safeLimit < rows.length ? cursorKey(rows[start + safeLimit - 1]) : void 0;
  return { rows: page, nextCursor };
}
function defineTable(def) {
  safeTable(def.schema.table);
  if (def.collection !== void 0 && def.collection !== def.schema.table) {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(def.collection)) throw new Error(`集合名不合法：${def.collection}`);
  }
  return def;
}
function columnSql(col) {
  return `${col.col} ${col.type}${col.notNull ? " NOT NULL" : ""}${col.default !== void 0 ? ` DEFAULT ${col.default}` : ""}`;
}
function tableCreateSql(schema) {
  const table2 = safeTable(schema.table);
  const pk = schema.primaryKey ?? "id";
  const pkSpec = schema.columns.find((c) => c.col === pk);
  const cols = [
    pkSpec ? `${columnSql(pkSpec)} PRIMARY KEY` : `${pk} TEXT PRIMARY KEY`,
    ...schema.columns.filter((c) => c.col !== pk).map(columnSql)
  ];
  return `CREATE TABLE IF NOT EXISTS ${table2} (${cols.join(", ")})`;
}
function tableAddColumnSql(table2, col) {
  return `ALTER TABLE ${safeTable(table2)} ADD COLUMN ${columnSql(col)}`;
}
async function syncTableSchemas(sql, tables) {
  const creates = tables.map((table2) => ({ text: tableCreateSql(table2.schema) }));
  if (creates.length) await sql.batch(creates);
  for (const table2 of tables) {
    const { schema } = table2;
    const existing = new Set(
      (await sql.exec(`PRAGMA table_info(${schema.table})`)).map((row) => String(row["name"]))
    );
    for (const column of schema.columns) {
      if (existing.has(column.col)) continue;
      await sql.exec(tableAddColumnSql(schema.table, column));
    }
  }
  const indexes = tables.flatMap((table2) => (table2.schema.ddl ?? []).map((text2) => ({ text: text2 })));
  if (indexes.length) await sql.batch(indexes);
}
async function withTx(sql, work) {
  return sql.transaction ? sql.transaction(work) : work(sql);
}
async function runSchemaMigrations(sql, options) {
  const history = safeTable(options.historyTable ?? "schema_migrations");
  const now = options.now ?? Date.now;
  const migrations = [...options.migrations];
  const seenIds = /* @__PURE__ */ new Set();
  for (let i = 0; i < migrations.length; i += 1) {
    const m = migrations[i];
    if (!/^[a-zA-Z0-9._-]+$/.test(m.id)) throw new Error(`迁移 id 不合法：${m.id}`);
    if (seenIds.has(m.id)) throw new Error(`迁移 id 重复：${m.id}`);
    seenIds.add(m.id);
    if (i > 0 && migrations[i - 1].id > m.id) throw new Error(`迁移未按 id 升序排列：${m.id}`);
  }
  await sql.exec(`CREATE TABLE IF NOT EXISTS ${history} (id TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at INTEGER NOT NULL)`);
  const report = { applied: [], skipped: [] };
  for (const migration2 of migrations) {
    const checksum = migration2.checksum ?? migration2.id;
    const existing = await sql.exec(`SELECT checksum FROM ${history} WHERE id = ?`, [migration2.id]);
    if (existing[0]) {
      if (String(existing[0]["checksum"] ?? "") !== checksum) {
        throw new Error(`迁移校验和不一致：${migration2.id}（历史迁移不可修改，请新增迁移）`);
      }
      report.skipped.push(migration2.id);
      continue;
    }
    const apply = async (tx) => {
      const again = await tx.exec(`SELECT checksum FROM ${history} WHERE id = ?`, [migration2.id]);
      if (again[0]) {
        if (String(again[0]["checksum"] ?? "") !== checksum) {
          throw new Error(`迁移校验和不一致：${migration2.id}（历史迁移不可修改，请新增迁移）`);
        }
        return false;
      }
      await migration2.up(tx);
      await tx.exec(`INSERT INTO ${history} (id, checksum, applied_at) VALUES (?, ?, ?)`, [migration2.id, checksum, now()]);
      return true;
    };
    const didApply = sql.transaction ? await sql.transaction(apply) : await apply(sql);
    if (didApply) report.applied.push(migration2.id);
    else report.skipped.push(migration2.id);
  }
  return report;
}
function safeTable(name) {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`表名不合法：${name}`);
  return name;
}
class RelationalSqlDataSource {
  sql;
  schema;
  jsonFields;
  boolFields;
  intFields;
  colByField;
  constructor(options) {
    this.sql = options.sql;
    this.schema = options.schema;
    safeTable(options.schema.table);
    this.fields = ["id", ...options.schema.columns.map((c) => c.field)];
    this.jsonFields = new Set(options.jsonFields ?? []);
    this.boolFields = new Set(options.boolFields ?? []);
    this.intFields = new Set(options.intFields ?? []);
    this.colByField = new Map(options.schema.columns.map((c) => [c.field, c]));
    if (options.sql.transaction) {
      this.transaction = (work) => options.sql.transaction((txStore) => work(
        new RelationalSqlDataSource({ ...options, sql: txStore })
      ));
    }
  }
  /** 底层 SqlStore 支持事务时透传；不支持则不提供（DataSource.transaction 为可选契约）。 */
  transaction;
  /** 幂等建表 + 附加 DDL（启动时调用一次）。 */
  async ensureSchema() {
    const cols = ["id TEXT PRIMARY KEY"];
    for (const c of this.schema.columns) {
      cols.push(`${c.col} ${c.type}`);
    }
    const statements = [
      { text: `CREATE TABLE IF NOT EXISTS ${this.schema.table} (${cols.join(", ")})` },
      ...this.schema.ddl?.map((text2) => ({ text: text2 })) ?? []
    ];
    await this.sql.batch(statements);
  }
  encode(field, value) {
    if (value === void 0) return null;
    if (this.boolFields.has(field)) return value ? 1 : 0;
    if (this.jsonFields.has(field)) return value == null ? null : JSON.stringify(value);
    if (this.intFields.has(field) && typeof value === "number") return Math.trunc(value);
    if (this.intFields.has(field) && (value === null || value === "")) return null;
    return value;
  }
  decode(field, value) {
    if (value == null) return void 0;
    if (this.boolFields.has(field)) return value === 1 || value === true;
    if (this.jsonFields.has(field)) {
      if (typeof value !== "string") return value;
      try {
        return JSON.parse(value);
      } catch {
        return value;
      }
    }
    return value;
  }
  toRow(entity) {
    const row = { id: entity.id };
    for (const c of this.schema.columns) {
      row[c.col] = this.encode(c.field, entity[c.field]);
    }
    return row;
  }
  fromRow(row) {
    if (!row || row.id == null) return null;
    const entity = { id: row.id };
    for (const c of this.schema.columns) {
      const v = this.decode(c.field, row[c.col]);
      if (v !== void 0) entity[c.field] = v;
    }
    return entity;
  }
  async get(id) {
    const rows = await this.sql.exec(`SELECT * FROM ${this.schema.table} WHERE id = ?`, [id]);
    return this.fromRow(rows[0]);
  }
  async list(query = {}) {
    const parts = [];
    const params = [];
    for (const [field, value] of Object.entries(query.where ?? {})) {
      const spec = this.colByField.get(field);
      if (!spec?.filter) continue;
      parts.push(`${spec.col} = ?`);
      params.push(this.encode(field, value));
    }
    const where = parts.length ? ` WHERE ${parts.join(" AND ")}` : "";
    const order = query.orderBy;
    const orderCol = order ? this.colByField.get(order.field) : void 0;
    const orderSql = order && orderCol?.order ? ` ORDER BY ${orderCol.col} ${order.direction === "desc" ? "DESC" : "ASC"}` : " ORDER BY id ASC";
    const allSqlWhere = Object.entries(query.where ?? {}).every(([field]) => this.colByField.get(field)?.filter);
    const orderSqlOk = !order || Boolean(orderCol?.order);
    if (allSqlWhere && orderSqlOk && query.limit != null && query.cursor == null) {
      const limit2 = Math.max(1, Math.trunc(query.limit));
      const offset = Math.max(0, Math.trunc(query.offset ?? 0));
      const paged = await this.sql.exec(
        `SELECT * FROM ${this.schema.table}${where}${orderSql} LIMIT ? OFFSET ?`,
        [...params, limit2 + 1, offset]
      );
      const entities2 = paged.map((r) => this.fromRow(r)).filter((r) => r != null);
      const rows2 = entities2.slice(0, limit2);
      const last = rows2[rows2.length - 1];
      return entities2.length > limit2 && last ? { rows: rows2, nextCursor: String(last.id) } : { rows: rows2 };
    }
    const rows = await this.sql.exec(
      `SELECT * FROM ${this.schema.table}${where}${orderSql}`,
      params
    );
    let entities = rows.map((r) => this.fromRow(r)).filter((r) => r != null);
    const rest = Object.entries(query.where ?? {}).filter(([f]) => !this.colByField.get(f)?.filter);
    if (rest.length) {
      entities = entities.filter((r) => rest.every(([f, v]) => compareValues(r[f], v) === 0));
    }
    if (order && !orderCol?.order) {
      const dir = order.direction === "desc" ? -1 : 1;
      entities.sort((a, b) => dir * compareValues(
        a[order.field],
        b[order.field]
      ));
    }
    const limit = query.limit ?? entities.length;
    if (query.cursor != null) {
      const { rows: page, nextCursor } = paginateCursor(entities, (r) => String(r.id), query.cursor, limit);
      return { rows: page, nextCursor };
    }
    return { rows: paginateOffset(entities, query.offset ?? 0, limit) };
  }
  /** 可查询字段（schema 声明过的 + id）：查询层字段白名单 */
  fields;
  /** 字段 → 列 + 编码：查询只能碰 schema 声明过的列（不猜、不静默丢条件） */
  resolver = (field) => {
    if (field === "id") return { col: "id" };
    const spec = this.colByField.get(field);
    if (!spec) return void 0;
    return { col: spec.col, encode: (value) => this.encode(field, value) };
  };
  /** 结构化查询下推：过滤/关键字/排序/LIMIT 全部在 SQL 内完成，键集游标翻页 */
  async select(spec = {}) {
    const limit = clampLimit(spec.limit);
    const compiled = compileQuerySelect(this.schema.table, { ...spec, limit }, this.resolver);
    const rows = await this.sql.exec(compiled.sql, compiled.params);
    const entities = rows.map((r) => this.fromRow(r)).filter((r) => r != null);
    const hasMore = entities.length > limit;
    const page = hasMore ? entities.slice(0, limit) : entities;
    const tail = page[page.length - 1];
    const nextCursor = hasMore && tail ? encodeCursor(compiled.sorts.map((s) => tail[s.field])) : void 0;
    return { rows: page, nextCursor, engine: "sql" };
  }
  /** 分组查询下推：组聚合、组键游标、组内排序全在 SQL 完成；组行按选定组键一次取回 */
  async selectGrouped(spec) {
    const compiled = compileGroupedSelect(this.schema.table, spec, this.resolver);
    const raw = await this.sql.exec(compiled.sql, compiled.params);
    const hasMore = raw.length > compiled.limit;
    const pageRaw = hasMore ? raw.slice(0, compiled.limit) : raw;
    const keyIndex = (keys) => JSON.stringify(compiled.groupFields.map((field) => {
      const value = keys[field];
      return value === void 0 ? null : value;
    }));
    const colOf = (field) => field === "id" ? "id" : this.colByField.get(field)?.col ?? field;
    const meta = pageRaw.map((row) => {
      const keys = {};
      for (const field of compiled.groupFields) keys[field] = this.decode(field, row[colOf(field)]) ?? null;
      const metrics = {};
      for (const name of compiled.metricNames) {
        const value = row[name];
        metrics[name] = value == null ? null : Number(value);
      }
      return { keys, count: Number(row["__hs_count"] ?? 0), metrics };
    });
    const buckets = /* @__PURE__ */ new Map();
    const rowQuery = compiled.rowsSqlFor(meta.map((item) => item.keys));
    if (rowQuery) {
      const rawRows = await this.sql.exec(rowQuery.sql, rowQuery.params);
      for (const rawRow of rawRows) {
        const entity = this.fromRow(rawRow);
        if (!entity) continue;
        const key = keyIndex(entity);
        const bucket = buckets.get(key);
        if (bucket) bucket.push(entity);
        else buckets.set(key, [entity]);
      }
    }
    const groups = meta.map((item) => ({ ...item, rows: buckets.get(keyIndex(item.keys)) ?? [] }));
    const last = groups[groups.length - 1];
    const nextCursor = hasMore && last ? encodeCursor(compiled.groupFields.map((field) => last.keys[field])) : void 0;
    return { groups, nextCursor, engine: "sql" };
  }
  /** 匹配结果键下推：只 SELECT id，按 id 升序键集游标 */
  async selectKeys(spec = {}) {
    const compiled = compileKeySelect(this.schema.table, spec, this.resolver);
    const rows = await this.sql.exec(compiled.sql, compiled.params);
    const limit = clampLimit(spec.limit);
    const hasMore = rows.length > limit;
    const page = (hasMore ? rows.slice(0, limit) : rows).map((row) => String(row["__hs_id"]));
    const nextCursor = hasMore && page.length > 0 ? encodeCursor([page[page.length - 1]]) : void 0;
    return { ids: page, nextCursor, engine: "sql" };
  }
  /** 分组聚合下推：统计在数据库内完成，不把行拉进内存 */
  async aggregate(spec) {
    const compiled = compileAggregateSelect(this.schema.table, spec, this.resolver);
    const rows = await this.sql.exec(compiled.sql, compiled.params);
    const metricNames = spec.metrics.map((m) => m.as ?? `${m.kind}_${m.field ?? "all"}`);
    return rows.map((row) => {
      const keys = {};
      for (const field of spec.groupBy ?? []) {
        const col = this.colByField.get(field)?.col ?? field;
        keys[field] = this.decode(field, row[col]) ?? null;
      }
      const metrics = {};
      for (const name of metricNames) {
        const v = row[name];
        metrics[name] = v == null ? null : Number(v);
      }
      return { keys, metrics };
    });
  }
  /**
   * 写入一条：
   * - 表声明了 version 列 → 每次成功写入 version+1；
   * - 传了 expectVersion → 走 compare-and-set（WHERE version = ?），不匹配抛 ConflictError（409），
   *   绝不"读到旧值再覆盖"式丢更新；新行首次写入按 initialVersion 落库。
   */
  async save(entity, options) {
    const versioned = this.colByField.has("version");
    const row = this.toRow(entity);
    if (!versioned) {
      await this.upsert(row);
      return;
    }
    const entityVersion = entity;
    if (options?.expectVersion === void 0) {
      const cols2 = Object.keys(row).filter((c) => c !== "id" && c !== "version");
      const assignments2 = cols2.map((c) => `${c} = ?`);
      const updated2 = await this.sql.exec(
        `UPDATE ${this.schema.table} SET ${[...assignments2, "version = version + 1"].join(", ")} WHERE id = ? RETURNING version`,
        [...cols2.map((c) => row[c]), entity.id]
      );
      if (updated2.length) {
        entityVersion.version = Number(updated2[0]["version"]);
        return;
      }
      row["version"] = initialVersion();
      entityVersion.version = initialVersion();
      await this.upsert(row);
      return;
    }
    const expected = options.expectVersion;
    const cols = Object.keys(row).filter((c) => c !== "id" && c !== "version");
    const assignments = cols.map((c) => `${c} = ?`);
    const params = cols.map((c) => row[c]);
    const bumped = nextVersion(expected);
    const updated = await this.sql.exec(
      `UPDATE ${this.schema.table} SET ${[...assignments, "version = ?"].join(", ")} WHERE id = ? AND version = ? RETURNING id`,
      [...params, bumped, entity.id, expected]
    );
    if (updated.length) {
      entity.version = bumped;
      return;
    }
    const existing = await this.sql.exec(`SELECT version FROM ${this.schema.table} WHERE id = ?`, [entity.id]);
    if (!existing.length) {
      row["version"] = initialVersion();
      await this.upsert(row);
      return;
    }
    throw new ConflictError(
      `记录已被其他写入更新（期望版本 ${expected}，当前 ${existing[0]["version"]}），请重读后再改`,
      expected,
      Number(existing[0]["version"])
    );
  }
  async upsert(row) {
    const cols = Object.keys(row);
    const placeholders = cols.map(() => "?").join(", ");
    const updates = cols.filter((c) => c !== "id").map((c) => `${c} = excluded.${c}`);
    const suffix = updates.length ? ` ON CONFLICT(id) DO UPDATE SET ${updates.join(", ")}` : "";
    await this.sql.exec(
      `INSERT INTO ${this.schema.table} (${cols.join(", ")}) VALUES (${placeholders})${suffix}`,
      cols.map((c) => row[c])
    );
  }
  async remove(id) {
    await this.sql.exec(`DELETE FROM ${this.schema.table} WHERE id = ?`, [id]);
  }
}
const table$i = defineTable({
  schema: {
    table: "project_policies",
    columns: [
      { field: "registrationMode", col: "registration_mode", type: "TEXT", notNull: true, default: "'closed'" },
      { field: "emailMode", col: "email_mode", type: "TEXT", notNull: true, default: "'optional'" },
      { field: "phoneMode", col: "phone_mode", type: "TEXT", notNull: true, default: "'off'" },
      { field: "securityQuestion", col: "security_question", type: "INTEGER", notNull: true, default: "0" },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", notNull: true }
    ]
  }
});
const table$h = defineTable({
  schema: {
    table: "relations",
    columns: [
      { field: "user", col: "user_id", type: "TEXT", notNull: true, filter: true },
      { field: "relation", col: "relation", type: "TEXT", notNull: true, filter: true },
      { field: "object", col: "object_id", type: "TEXT", notNull: true, filter: true },
      { field: "createdAt", col: "created_at", type: "INTEGER", notNull: true },
      { field: "createdBy", col: "created_by", type: "TEXT" }
    ],
    ddl: [
      `CREATE UNIQUE INDEX IF NOT EXISTS idx_relations_triple ON relations (user_id, relation, object_id)`,
      `CREATE INDEX IF NOT EXISTS idx_relations_object ON relations (object_id, relation)`
    ]
  },
  intFields: ["createdAt"]
});
const table$g = defineTable({
  schema: {
    table: "role_permissions",
    columns: [
      { field: "roleId", col: "role_id", type: "TEXT", notNull: true },
      { field: "permission", col: "permission", type: "TEXT", notNull: true }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions (role_id)`]
  }
});
const table$f = defineTable({
  schema: {
    table: "roles",
    columns: [
      { field: "name", col: "name", type: "TEXT", notNull: true },
      { field: "description", col: "description", type: "TEXT", notNull: true, default: "''" },
      { field: "builtin", col: "builtin", type: "INTEGER", notNull: true, default: "0" },
      { field: "createdAt", col: "created_at", type: "INTEGER", notNull: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", notNull: true }
    ]
  }
});
const table$e = defineTable({
  collection: "tableviews",
  schema: {
    table: "table_views",
    columns: [
      { field: "ownerId", col: "owner_id", type: "TEXT", filter: true },
      { field: "storageKey", col: "storage_key", type: "TEXT", filter: true },
      { field: "prefs", col: "prefs", type: "TEXT" },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_table_views_owner_key ON table_views (owner_id, storage_key)`
    ]
  },
  jsonFields: ["prefs"],
  intFields: ["updatedAt"]
});
const table$d = defineTable({
  collection: "artifacts",
  schema: {
    table: "artifacts",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "role", col: "role", type: "TEXT", filter: true },
      { field: "kind", col: "kind", type: "TEXT", filter: true },
      { field: "summary", col: "summary", type: "TEXT" },
      { field: "uri", col: "uri", type: "TEXT" },
      { field: "commit", col: "commit_id", type: "TEXT" },
      { field: "checksum", col: "checksum", type: "TEXT" },
      { field: "verdict", col: "verdict", type: "TEXT", filter: true },
      { field: "evidence", col: "evidence", type: "TEXT" },
      { field: "refIds", col: "ref_ids", type: "TEXT" },
      { field: "requiresHuman", col: "requires_human", type: "INTEGER" },
      { field: "createdAt", col: "created_at", type: "INTEGER", order: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_artifacts_project_role ON artifacts (project_id, role)`,
      `CREATE INDEX IF NOT EXISTS idx_artifacts_created ON artifacts (created_at DESC)`
    ]
  },
  jsonFields: ["evidence", "refIds"],
  boolFields: ["requiresHuman"],
  intFields: ["createdAt", "updatedAt"]
});
const table$c = defineTable({
  collection: "help_atoms",
  schema: {
    table: "help_atoms",
    columns: [
      { field: "parentId", col: "parent_id", type: "TEXT", filter: true },
      { field: "scope", col: "scope", type: "TEXT", filter: true },
      { field: "order", col: "sort_order", type: "INTEGER", order: true },
      { field: "title", col: "title", type: "TEXT" },
      { field: "content", col: "content", type: "TEXT" },
      { field: "audience", col: "audience", type: "TEXT", filter: true },
      { field: "deleted", col: "deleted", type: "INTEGER", filter: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_help_atoms_parent ON help_atoms (parent_id, sort_order)`]
  },
  boolFields: ["deleted"],
  intFields: ["order", "updatedAt"]
});
const table$b = defineTable({
  collection: "credentials",
  lifecycle: "legacy",
  schema: {
    table: "credentials",
    columns: [
      { field: "name", col: "name", type: "TEXT" },
      { field: "kind", col: "kind", type: "TEXT", filter: true },
      { field: "level", col: "level", type: "TEXT", filter: true },
      { field: "scope", col: "scope", type: "TEXT", filter: true },
      { field: "value", col: "value", type: "TEXT" },
      { field: "fingerprint", col: "fingerprint", type: "TEXT" },
      { field: "rotatable", col: "rotatable", type: "INTEGER" },
      { field: "rotatedAt", col: "rotated_at", type: "INTEGER" },
      { field: "expiresAt", col: "expires_at", type: "INTEGER" },
      { field: "note", col: "note", type: "TEXT" },
      { field: "createdAt", col: "created_at", type: "INTEGER", order: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_credentials_scope ON credentials (scope)`,
      `CREATE INDEX IF NOT EXISTS idx_credentials_level ON credentials (level)`
    ]
  },
  boolFields: ["rotatable"],
  intFields: ["rotatedAt", "expiresAt", "createdAt", "updatedAt"]
});
const table$a = defineTable({
  collection: "ledgerreg",
  schema: {
    table: "ledger_categories",
    columns: [
      { field: "name", col: "name", type: "TEXT" },
      { field: "description", col: "description", type: "TEXT" },
      { field: "rule", col: "rule", type: "TEXT" },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ]
  },
  jsonFields: ["rule"],
  intFields: ["updatedAt"]
});
const table$9 = defineTable({
  collection: "ledger",
  schema: {
    table: "ledger",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "category", col: "category", type: "TEXT", filter: true },
      { field: "subject", col: "subject", type: "TEXT", filter: true },
      { field: "summary", col: "summary", type: "TEXT" },
      { field: "content", col: "content", type: "TEXT" },
      { field: "by", col: "by", type: "TEXT" },
      { field: "at", col: "at", type: "INTEGER", filter: true, order: true },
      { field: "status", col: "status", type: "TEXT", filter: true },
      { field: "refId", col: "ref_id", type: "TEXT", filter: true },
      { field: "version", col: "version", type: "INTEGER", notNull: true, default: "1" }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_ledger_project_at ON ledger (project_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_ledger_cat_at ON ledger (category, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_ledger_subject ON ledger (subject)`
    ]
  },
  intFields: ["at"]
});
const table$8 = defineTable({
  collection: "progress",
  schema: {
    table: "progress",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "at", col: "at", type: "INTEGER", filter: true, order: true },
      { field: "actor", col: "actor", type: "TEXT" },
      { field: "type", col: "type", type: "TEXT", filter: true },
      { field: "taskId", col: "task_id", type: "TEXT", filter: true },
      { field: "content", col: "content", type: "TEXT" },
      { field: "nextStep", col: "next_step", type: "TEXT" },
      { field: "leaseToken", col: "lease_token", type: "INTEGER" }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_progress_project_at ON progress (project_id, at DESC)`]
  },
  intFields: ["at", "leaseToken"]
});
const table$7 = defineTable({
  collection: "projects",
  schema: {
    table: "projects",
    columns: [
      { field: "name", col: "name", type: "TEXT" },
      { field: "summary", col: "summary", type: "TEXT" },
      { field: "repo", col: "repo", type: "TEXT" },
      { field: "runtimeId", col: "runtime_id", type: "TEXT" },
      { field: "archivedAt", col: "archived_at", type: "INTEGER" },
      { field: "expiresAt", col: "expires_at", type: "INTEGER" },
      { field: "createdAt", col: "created_at", type: "INTEGER", order: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ]
  },
  intFields: ["expiresAt", "createdAt", "updatedAt", "archivedAt"]
});
const table$6 = defineTable({
  collection: "configs",
  schema: {
    table: "project_configs",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "key", col: "config_key", type: "TEXT", filter: true },
      { field: "label", col: "label", type: "TEXT" },
      { field: "value", col: "value", type: "TEXT" },
      { field: "fromServiceId", col: "from_service_id", type: "TEXT", filter: true },
      { field: "fromShared", col: "from_shared", type: "TEXT" },
      { field: "note", col: "note", type: "TEXT" },
      { field: "createdAt", col: "created_at", type: "INTEGER" },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true },
      { field: "items", col: "items", type: "TEXT" }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_configs_project_key ON project_configs (project_id, config_key)`]
  },
  intFields: ["createdAt", "updatedAt"]
});
const table$5 = defineTable({
  collection: "bindings",
  lifecycle: "legacy",
  schema: {
    table: "service_bindings",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true, order: true },
      { field: "serviceId", col: "service_id", type: "TEXT", filter: true },
      { field: "note", col: "note", type: "TEXT" },
      { field: "createdAt", col: "created_at", type: "INTEGER" },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_bindings_project ON service_bindings (project_id)`,
      `CREATE INDEX IF NOT EXISTS idx_bindings_service ON service_bindings (service_id)`
    ]
  },
  intFields: ["createdAt", "updatedAt"]
});
const table$4 = defineTable({
  collection: "service_history",
  schema: {
    table: "service_history",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "serviceId", col: "service_id", type: "TEXT", filter: true, order: true },
      { field: "by", col: "by", type: "TEXT" },
      { field: "at", col: "at", type: "INTEGER", order: true },
      { field: "prev", col: "prev", type: "TEXT" }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_service_history_sid ON service_history (service_id, at DESC)`]
  },
  jsonFields: ["prev"],
  intFields: ["at"]
});
const table$3 = defineTable({
  collection: "services",
  schema: {
    table: "services",
    columns: [
      { field: "projectId", col: "project_id", type: "TEXT", filter: true },
      { field: "name", col: "name", type: "TEXT", filter: true },
      { field: "kind", col: "kind", type: "TEXT", filter: true },
      { field: "adapter", col: "adapter", type: "TEXT" },
      { field: "note", col: "note", type: "TEXT" },
      { field: "secret", col: "secret", type: "TEXT" },
      { field: "status", col: "status", type: "TEXT", filter: true },
      { field: "schemaVer", col: "schema_ver", type: "INTEGER" },
      { field: "attrs", col: "attrs", type: "TEXT" },
      { field: "expiresAt", col: "expires_at", type: "INTEGER" },
      { field: "rotateAt", col: "rotate_at", type: "INTEGER" },
      { field: "deletedAt", col: "deleted_at", type: "INTEGER", filter: true },
      { field: "createdAt", col: "created_at", type: "INTEGER", order: true },
      { field: "updatedAt", col: "updated_at", type: "INTEGER", order: true }
    ],
    ddl: [`CREATE INDEX IF NOT EXISTS idx_services_project ON services (project_id, updated_at DESC)`]
  },
  jsonFields: ["attrs"],
  intFields: ["schemaVer", "expiresAt", "rotateAt", "deletedAt", "createdAt", "updatedAt"]
});
const table$2 = defineTable({
  schema: {
    table: "ai_tokens",
    primaryKey: "token",
    columns: [
      { field: "token", col: "token", type: "TEXT" },
      { field: "prefix", col: "prefix", type: "TEXT" },
      { field: "note", col: "note", type: "TEXT", notNull: true, default: "''" },
      { field: "createdAt", col: "created_at", type: "INTEGER", notNull: true },
      { field: "expiresAt", col: "expires_at", type: "INTEGER", notNull: true },
      { field: "scope", col: "scope", type: "TEXT" },
      { field: "lastUsedAt", col: "last_used_at", type: "INTEGER" }
    ]
  },
  intFields: ["createdAt", "expiresAt", "lastUsedAt"]
});
const table$1 = defineTable({
  schema: {
    table: "audit_log",
    columns: [
      { field: "at", col: "at", type: "INTEGER", notNull: true, order: true },
      { field: "request_id", col: "request_id", type: "TEXT", notNull: true, default: "''" },
      { field: "actor_id", col: "actor_id", type: "TEXT" },
      { field: "actor_label", col: "actor_label", type: "TEXT", notNull: true, default: "''" },
      { field: "actor_kind", col: "actor_kind", type: "TEXT", notNull: true, default: "'session'" },
      { field: "project_id", col: "project_id", type: "TEXT" },
      { field: "action", col: "action", type: "TEXT", notNull: true },
      { field: "target_type", col: "target_type", type: "TEXT" },
      { field: "target_id", col: "target_id", type: "TEXT" },
      { field: "outcome", col: "outcome", type: "TEXT", notNull: true, default: "'success'" },
      { field: "status", col: "status", type: "INTEGER" },
      { field: "permission", col: "permission", type: "TEXT" },
      { field: "reason", col: "reason", type: "TEXT" },
      { field: "summary", col: "summary", type: "TEXT" },
      { field: "metadata", col: "metadata", type: "TEXT" },
      { field: "ip", col: "ip", type: "TEXT" },
      { field: "user_agent", col: "user_agent", type: "TEXT" }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_audit_at ON audit_log (at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_project_at ON audit_log (project_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_actor_at ON audit_log (actor_id, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_action_at ON audit_log (action, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_outcome_at ON audit_log (outcome, at DESC)`,
      `CREATE INDEX IF NOT EXISTS idx_audit_request ON audit_log (request_id)`
    ]
  }
});
const table = defineTable({
  schema: {
    table: "idempotency_keys",
    columns: [
      { field: "scope", col: "scope", type: "TEXT", notNull: true },
      { field: "fingerprint", col: "fingerprint", type: "TEXT", notNull: true },
      { field: "status", col: "status", type: "TEXT", notNull: true, default: "'inflight'" },
      { field: "response", col: "response", type: "TEXT" },
      { field: "status_code", col: "status_code", type: "INTEGER" },
      { field: "at", col: "at", type: "INTEGER", notNull: true, order: true },
      { field: "expires_at", col: "expires_at", type: "INTEGER", notNull: true }
    ],
    ddl: [
      `CREATE INDEX IF NOT EXISTS idx_idem_expires ON idempotency_keys (expires_at)`,
      `CREATE INDEX IF NOT EXISTS idx_idem_scope_at ON idempotency_keys (scope, at DESC)`
    ]
  },
  intFields: ["at", "expires_at", "status_code"]
});
const migration$2 = {
  id: "202612180001-baseline",
  description: "基线：旧流水归属 global、服务按绑定回填项目、旧运行配置拆行",
  async up(sql) {
    await sql.exec(`UPDATE ledger SET project_id = 'global' WHERE project_id IS NULL OR project_id = ''`);
    await sql.exec(`INSERT OR IGNORE INTO projects (id, name, summary, repo) VALUES ('global', '全局', '', '')`);
    await sql.exec(`UPDATE services SET project_id = (
      SELECT b.project_id FROM service_bindings b WHERE b.service_id = services.id ORDER BY b.updated_at DESC LIMIT 1
    ) WHERE (project_id IS NULL OR project_id = '') AND EXISTS (
      SELECT 1 FROM service_bindings b WHERE b.service_id = services.id
    )`);
    await sql.exec(`UPDATE services SET project_id = 'cockpit' WHERE project_id IS NULL OR project_id = ''`);
    await sql.exec(`UPDATE services SET status = 'enabled' WHERE status IS NULL OR status = ''`);
    const extraBindings = await sql.exec(`SELECT b.service_id, b.project_id FROM service_bindings b
      JOIN services s ON s.id = b.service_id WHERE b.project_id != s.project_id AND s.project_id IS NOT NULL AND s.project_id != ''`);
    const seenClone = /* @__PURE__ */ new Set();
    for (const row of extraBindings) {
      const serviceId = String(row["service_id"] ?? "");
      const projectId = String(row["project_id"] ?? "");
      const cloneId = `${serviceId}:${projectId}`;
      if (!serviceId || !projectId || seenClone.has(cloneId)) continue;
      seenClone.add(cloneId);
      await sql.exec(
        `INSERT OR IGNORE INTO services (id, project_id, name, kind, adapter, note, secret, status, schema_ver, attrs, expires_at, rotate_at, deleted_at, created_at, updated_at)
         SELECT ?, ?, name, kind, adapter, note, secret, COALESCE(NULLIF(status, ''), 'enabled'), schema_ver, attrs, expires_at, rotate_at, deleted_at, created_at, updated_at
         FROM services WHERE id = ?`,
        [cloneId, projectId, serviceId]
      );
    }
    await sql.exec(`UPDATE service_history SET project_id = (
      SELECT s.project_id FROM services s WHERE s.id = service_history.service_id LIMIT 1
    ) WHERE project_id IS NULL OR project_id = ''`);
    const oldConfigs = await sql.exec(`SELECT id, project_id, items, updated_at FROM project_configs WHERE items IS NOT NULL AND items != ''`);
    for (const row of oldConfigs) {
      const projectId = String(row["project_id"] ?? "");
      if (!projectId) continue;
      let items = [];
      try {
        items = JSON.parse(String(row["items"] ?? "[]"));
      } catch {
        items = [];
      }
      for (const raw of items) {
        const key = String(raw.key ?? "").trim();
        if (!key) continue;
        const label = String(raw.label ?? key);
        const value = raw.value == null ? null : String(raw.value);
        const fromShared = raw.fromShared == null ? null : String(raw.fromShared);
        let fromServiceId = raw.fromServiceId == null ? null : String(raw.fromServiceId);
        if (!fromServiceId && fromShared) {
          const hit = await sql.exec(`SELECT id FROM services WHERE project_id = ? AND name = ? AND deleted_at IS NULL LIMIT 1`, [projectId, fromShared]);
          fromServiceId = hit[0] ? String(hit[0]["id"]) : null;
        }
        const updatedAt = Number(row["updated_at"] ?? Date.now());
        await sql.exec(
          `INSERT OR REPLACE INTO project_configs (id, project_id, config_key, label, value, from_service_id, from_shared, note, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [`cfg:${projectId}:${key}`, projectId, key, label, value, fromServiceId, fromServiceId ? null : fromShared, raw.note == null ? null : String(raw.note), updatedAt, updatedAt]
        );
      }
      await sql.exec(`DELETE FROM project_configs WHERE id = ?`, [String(row["id"])]);
    }
  }
};
const migration$1 = {
  id: "202612180002-audit-event-model",
  description: "审计升级为完整事件模型：回填 actor_label / outcome，移除旧 by 列",
  async up(sql) {
    const cols = await sql.exec(`PRAGMA table_info(audit_log)`);
    const hasBy = cols.some((c) => String(c["name"] ?? "") === "by");
    if (!hasBy) return;
    await sql.exec(`UPDATE audit_log SET actor_label = COALESCE(NULLIF(actor_label, ''), by, 'anonymous') WHERE actor_label IS NULL OR actor_label = '' OR actor_label = 'anonymous'`);
    await sql.exec(`UPDATE audit_log SET actor_kind = CASE WHEN actor_label = 'anonymous' THEN 'anonymous' ELSE 'session' END WHERE actor_kind IS NULL OR actor_kind = ''`);
    await sql.exec(`UPDATE audit_log SET outcome = 'success' WHERE outcome IS NULL OR outcome = ''`);
    await sql.exec(`ALTER TABLE audit_log DROP COLUMN by`);
  }
};
const migration = {
  id: "202612180003-relations",
  description: "项目成员迁移为通用关系元组（relations），移除专用表 project_members",
  async up(sql) {
    const tables = await sql.exec(`SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'project_members'`);
    if (!tables.length) return;
    const rows = await sql.exec(`SELECT account_id, project_id, added_at, added_by FROM project_members`);
    for (const row of rows) {
      const accountId = String(row["account_id"] ?? "").trim();
      const projectId = String(row["project_id"] ?? "").trim();
      if (!accountId || !projectId) continue;
      await sql.exec(
        `INSERT OR IGNORE INTO relations (id, user_id, relation, object_id, created_at, created_by) VALUES (?, ?, 'member', ?, ?, ?)`,
        [randomUUID(), `user:${accountId}`, `project:${projectId}`, Number(row["added_at"] ?? Date.now()), row["added_by"] ?? null]
      );
    }
    await sql.exec(`DROP TABLE project_members`);
  }
};
const SCHEMA_FINGERPRINT = "c41664de9093d7c960fdd70a9325048ba42b4d1db7b803a8cf198800cde913f8";
const TABLES = [
  table$i,
  table$h,
  table$g,
  table$f,
  table$e,
  table$d,
  table$c,
  table$b,
  table$a,
  table$9,
  table$8,
  table$7,
  table$6,
  table$5,
  table$4,
  table$3,
  table$2,
  table$1,
  table
];
const MIGRATIONS = [
  { ...migration$2, checksum: "ba6cd09abfaabc18653a4a42ebc7ef8cdd26cbbe609706bc08bf306ba63764b3" },
  { ...migration$1, checksum: "2d716e6b66a822934411772d33715e876a552dead44f7d0b4c9093389dee240e" },
  { ...migration, checksum: "006466ee46732e4be182626593d82f00f59a2db4daeab71b23e1456afcfd4d6a" }
];
const RELATIONAL_SCHEMAS = Object.fromEntries(
  TABLES.filter((table2) => Boolean(table2.collection)).map((table2) => [
    table2.collection,
    {
      schema: table2.schema,
      jsonFields: [...table2.jsonFields ?? []],
      boolFields: [...table2.boolFields ?? []],
      intFields: [...table2.intFields ?? []]
    }
  ])
);
function createRelationalSource(sql) {
  return (collection) => {
    const def = RELATIONAL_SCHEMAS[collection];
    if (!def) return null;
    return new RelationalSqlDataSource({
      sql,
      schema: def.schema,
      jsonFields: def.jsonFields,
      boolFields: def.boolFields,
      intFields: def.intFields
    });
  };
}
const FINGERPRINT_KEY = "schema_fingerprint";
async function ensureHubSchema(sql) {
  await sql.exec(`CREATE TABLE IF NOT EXISTS hub_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)`);
  const hit = await sql.exec(`SELECT value FROM hub_meta WHERE key = ?`, [FINGERPRINT_KEY]);
  const currentFingerprint = String(hit[0]?.["value"] ?? "");
  if (currentFingerprint !== SCHEMA_FINGERPRINT) {
    await syncTableSchemas(sql, TABLES);
  }
  await runSchemaMigrations(sql, { migrations: MIGRATIONS, historyTable: "schema_migrations" });
  if (currentFingerprint !== SCHEMA_FINGERPRINT) {
    await sql.exec(
      `INSERT INTO hub_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
      [FINGERPRINT_KEY, SCHEMA_FINGERPRINT]
    );
  }
}
const TOKEN_PREFIX = "hs_auth_token_";
function rowToToken(row) {
  const raw = String(row.token);
  return {
    token: raw,
    prefix: row.prefix == null ? tokenPrefix(raw) : String(row.prefix),
    note: String(row.note ?? ""),
    createdAt: Number(row.created_at),
    expiresAt: Number(row.expires_at),
    scope: String(row.scope ?? "write") === "read" ? "read" : "write",
    lastUsedAt: row.last_used_at == null ? void 0 : Number(row.last_used_at)
  };
}
function tokenHash(token) {
  return `sha256:${createHash("sha256").update(token).digest("hex")}`;
}
function tokenPrefix(token) {
  return token.length <= 14 ? `${token.slice(0, 6)}…` : `${token.slice(0, 12)}…`;
}
function isHashed(token) {
  return token.startsWith("sha256:");
}
async function readAiToken(sql, db, token, clock) {
  const now = clock.now();
  if (sql) {
    const hash2 = tokenHash(token);
    let rows = await sql.exec("SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens WHERE token = ?", [hash2]);
    if (!rows[0] && !isHashed(token)) {
      rows = await sql.exec("SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens WHERE token = ?", [token]);
      if (rows[0]) {
        await sql.exec("UPDATE ai_tokens SET token = ?, prefix = ? WHERE token = ?", [hash2, tokenPrefix(token), token]).catch(() => void 0);
      }
    }
    const record2 = rows[0] ? rowToToken(rows[0]) : null;
    if (!record2 || !isActive(record2, now)) return null;
    if (!record2.lastUsedAt || now - record2.lastUsedAt > 5 * 60 * 1e3) {
      await sql.exec("UPDATE ai_tokens SET last_used_at = ? WHERE token = ?", [now, record2.token]).catch(() => void 0);
      record2.lastUsedAt = now;
    }
    return record2;
  }
  const hash = tokenHash(token);
  let raw = await db.get(TOKEN_PREFIX + hash);
  if (!raw && !isHashed(token)) raw = await db.get(TOKEN_PREFIX + token);
  if (!raw) return null;
  const record = JSON.parse(raw);
  return isActive(record, now) ? record : null;
}
async function listAiTokens(sql, db) {
  if (sql) {
    const rows = await sql.exec("SELECT token, prefix, note, created_at, expires_at, scope, last_used_at FROM ai_tokens ORDER BY created_at DESC");
    return rows.map(rowToToken);
  }
  const keys = await db.listKeys();
  const out = [];
  for (const key of keys) {
    if (!key.startsWith(TOKEN_PREFIX)) continue;
    const raw = await db.get(key);
    if (!raw) continue;
    try {
      out.push(JSON.parse(raw));
    } catch {
    }
  }
  return out.sort((a, b) => b.createdAt - a.createdAt);
}
async function saveAiToken(sql, db, record) {
  const secret = record.token;
  const stored = {
    ...record,
    token: tokenHash(secret),
    prefix: record.prefix ?? tokenPrefix(secret),
    scope: record.scope ?? "write"
  };
  if (sql) {
    await sql.exec(
      "INSERT INTO ai_tokens (token, prefix, note, created_at, expires_at, scope, last_used_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      [stored.token, stored.prefix, stored.note, stored.createdAt, stored.expiresAt, stored.scope, stored.lastUsedAt ?? null]
    );
    return;
  }
  db.set(TOKEN_PREFIX + stored.token, JSON.stringify(stored));
}
async function revokeAiToken(sql, db, token) {
  const candidates = [.../* @__PURE__ */ new Set([token, tokenHash(token)])];
  if (sql) {
    for (const candidate of candidates) await sql.exec("DELETE FROM ai_tokens WHERE token = ?", [candidate]);
    return;
  }
  for (const candidate of candidates) db.delete(TOKEN_PREFIX + candidate);
}
const ID_RE = /^[a-z][a-z0-9_-]*:[^\s#]+$/;
const RELATION_RE = /^[a-z][a-z0-9_]*$/;
const USERSET_RE = /^([a-z][a-z0-9_-]*:[^\s#]+)#([a-z][a-z0-9_]*)$/;
function isValidTuple(tuple) {
  const user2 = tuple.user;
  const plainUser = USERSET_RE.test(user2) || ID_RE.test(user2);
  return plainUser && RELATION_RE.test(tuple.relation) && ID_RE.test(tuple.object);
}
function buildIndex(tuples) {
  const index = /* @__PURE__ */ new Map();
  for (const tuple of tuples) {
    if (!isValidTuple(tuple)) continue;
    const key = `${tuple.object}#${tuple.relation}`;
    const bucket = index.get(key);
    if (bucket) bucket.push(tuple.user);
    else index.set(key, [tuple.user]);
  }
  return { index };
}
function toIndex(tuples) {
  return Array.isArray(tuples) ? buildIndex(tuples) : tuples;
}
function check(built, subject, relation, object, depth, seen) {
  const key = `${object}#${relation}`;
  if (seen.has(key)) return false;
  seen.add(key);
  for (const entry of built.index.get(key) ?? []) {
    if (entry === subject) return true;
    const userset = USERSET_RE.exec(entry);
    if (userset && depth > 0) {
      if (check(built, subject, userset[2], userset[1], depth - 1, seen)) return true;
    }
  }
  return false;
}
function listObjects(tuples, subject, relation, type, options = {}) {
  const built = toIndex(tuples);
  const depth = options.depth ?? 2;
  const out = /* @__PURE__ */ new Set();
  for (const key of built.index.keys()) {
    const [object, rel] = key.split("#");
    if (rel !== relation) continue;
    if (!object.startsWith(`${type}:`)) continue;
    if (!check(built, subject, relation, object, depth, /* @__PURE__ */ new Set())) continue;
    out.add(object.slice(type.length + 1));
  }
  return [...out].sort();
}
const ACCOUNT_TABLES = [table$i, table$f, table$g, table$h];
const PERMISSIONS = [
  { key: "accounts.view", label: "查看账户清单", group: "账户" },
  { key: "accounts.invite", label: "邀请/创建账户、审批注册", group: "账户" },
  { key: "accounts.role", label: "修改账户角色", group: "账户" },
  { key: "accounts.ban", label: "停用/启用账户、强制下线", group: "账户" },
  { key: "accounts.reset", label: "协助重置账户密码", group: "账户" },
  { key: "accounts.email", label: "修改账户邮箱", group: "账户" },
  { key: "roles.view", label: "查看角色", group: "角色" },
  { key: "roles.manage", label: "管理角色与权限", group: "角色" },
  { key: "credentials.view", label: "查看凭据清单", group: "凭据与服务" },
  { key: "credentials.reveal", label: "取用凭据明文", group: "凭据与服务" },
  { key: "credentials.manage", label: "登记/轮换凭据", group: "凭据与服务" },
  { key: "services.view", label: "查看服务与适配器", group: "凭据与服务" },
  { key: "services.manage", label: "登记/修改服务与绑定", group: "凭据与服务" },
  { key: "projects.view", label: "查看项目与业务面", group: "业务面" },
  { key: "projects.manage", label: "管理项目登记与运行配置", group: "业务面" },
  { key: "ledger.read", label: "查看信息流水", group: "业务面" },
  { key: "ledger.write", label: "写信息流水", group: "业务面" },
  { key: "artifacts.manage", label: "登记交付物", group: "业务面" },
  { key: "help.view", label: "查看帮助", group: "业务面" },
  { key: "help.edit", label: "编辑帮助", group: "业务面" },
  { key: "settings.view", label: "查看系统设置与令牌", group: "系统" },
  { key: "settings.manage", label: "修改系统设置与管理令牌", group: "系统" },
  { key: "audit.view", label: "查看审计记录", group: "系统" }
];
const BUILTIN_ROLES = [
  { key: "admin", name: "管理员", description: "全部权限（含账户、角色、凭据、系统设置）", permissions: ["*"] },
  {
    key: "member",
    name: "成员",
    description: "业务面读写；不能动账户、角色、凭据、服务与系统设置",
    permissions: ["projects.view", "ledger.read", "ledger.write", "artifacts.manage", "help.view"]
  },
  { key: "viewer", name: "只读", description: "业务面只读", permissions: ["projects.view", "ledger.read", "help.view"] }
];
async function ensureAccountSettingsSchema(sql) {
  await syncTableSchemas(sql, ACCOUNT_TABLES);
  const exists = await sql.exec(`SELECT id FROM roles WHERE id = 'admin' LIMIT 1`);
  if (exists.length) return;
  const now = Date.now();
  for (const r of BUILTIN_ROLES) {
    await sql.exec(`INSERT OR IGNORE INTO roles (id, name, description, builtin, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)`, [r.key, r.name, r.description, now, now]);
    for (const perm of r.permissions) {
      await sql.exec(`INSERT INTO role_permissions (id, role_id, permission) VALUES (?, ?, ?)`, [randomUUID(), r.key, perm]);
    }
  }
}
async function getPolicy(sql, projectId = "cockpit") {
  const rows = await sql.exec(`SELECT * FROM project_policies WHERE id = ?`, [projectId]);
  const r = rows[0];
  if (!r) return { projectId, registrationMode: "closed", emailMode: "optional", phoneMode: "off", securityQuestion: false, updatedAt: 0 };
  return {
    projectId,
    registrationMode: String(r["registration_mode"]) || "closed",
    emailMode: String(r["email_mode"]) || "optional",
    phoneMode: String(r["phone_mode"]) || "off",
    securityQuestion: Number(r["security_question"]) === 1,
    updatedAt: Number(r["updated_at"]) || 0
  };
}
async function savePolicy(sql, policy) {
  const next = { ...policy, updatedAt: Date.now() };
  await sql.exec(
    `INSERT INTO project_policies (id, registration_mode, email_mode, phone_mode, security_question, updated_at) VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET registration_mode = excluded.registration_mode, email_mode = excluded.email_mode, phone_mode = excluded.phone_mode, security_question = excluded.security_question, updated_at = excluded.updated_at`,
    [next.projectId, next.registrationMode, next.emailMode, next.phoneMode, next.securityQuestion ? 1 : 0, next.updatedAt]
  );
  return next;
}
async function listRoles(sql) {
  const roles = await sql.exec(`SELECT id, name, description, builtin FROM roles ORDER BY builtin DESC, id ASC`);
  const perms = await sql.exec(`SELECT role_id, permission FROM role_permissions ORDER BY role_id, permission`);
  return roles.map((r) => ({
    key: String(r["id"]),
    name: String(r["name"]),
    description: String(r["description"] ?? ""),
    builtin: Number(r["builtin"]) === 1,
    permissions: perms.filter((p) => String(p["role_id"]) === String(r["id"])).map((p) => String(p["permission"]))
  }));
}
async function upsertRole(sql, input) {
  const key = input.key.trim();
  if (!/^[a-z][a-z0-9_-]{1,31}$/.test(key)) throw new Error("角色标识须为小写字母开头的英文/数字/下划线，2–32 位");
  const valid = new Set(PERMISSIONS.map((p) => p.key));
  valid.add("*");
  const permissions = [...new Set(input.permissions)].filter((p) => valid.has(p));
  const now = Date.now();
  const existing = (await listRoles(sql)).find((r) => r.key === key);
  if (existing?.builtin) {
    const same = [...existing.permissions].sort().join(",") === [...permissions].sort().join(",");
    if (!same) throw new Error("内置角色权限由代码约定，不可修改；需要不同权限请新建自定义角色");
    return existing;
  }
  if (key !== "admin" && permissions.includes("*")) permissions.splice(permissions.indexOf("*"), 1);
  const name = input.name.trim() || existing?.name || key;
  if (existing) {
    await sql.exec(`UPDATE roles SET name = ?, description = ?, updated_at = ? WHERE id = ?`, [name, input.description?.trim() ?? existing.description, now, key]);
  } else {
    await sql.exec(`INSERT INTO roles (id, name, description, builtin, created_at, updated_at) VALUES (?, ?, ?, 0, ?, ?)`, [key, name, input.description?.trim() ?? "", now, now]);
  }
  await sql.exec(`DELETE FROM role_permissions WHERE role_id = ?`, [key]);
  for (const p of permissions) await sql.exec(`INSERT INTO role_permissions (id, role_id, permission) VALUES (?, ?, ?)`, [randomUUID(), key, p]);
  return { key, name, description: input.description?.trim() ?? existing?.description ?? "", builtin: Boolean(existing?.builtin), permissions };
}
async function removeRole(sql, key) {
  const rows = await sql.exec(`SELECT builtin FROM roles WHERE id = ?`, [key]);
  if (!rows[0]) throw new Error(`角色不存在：${key}`);
  if (Number(rows[0]["builtin"]) === 1) throw new Error("内置角色不可删除（权限可改）");
  const used = await sql.exec(`SELECT COUNT(*) AS c FROM user WHERE role = ?`, [key]);
  if (Number(used[0]?.["c"] ?? 0) > 0) throw new Error("仍有账号使用该角色，先从这些账号上换掉再删");
  await sql.exec(`DELETE FROM roles WHERE id = ?`, [key]);
  await sql.exec(`DELETE FROM role_permissions WHERE role_id = ?`, [key]);
}
const USER_PREFIX = "user:";
function subjectOf(accountId) {
  return `${USER_PREFIX}${accountId.trim()}`;
}
async function relationTuplesOf(sql, accountId) {
  const id = accountId.trim();
  if (!id) return [];
  const rows = await sql.exec(`SELECT user_id, relation, object_id FROM relations WHERE user_id = ?`, [subjectOf(id)]);
  return rows.map((r) => ({
    user: String(r["user_id"]),
    relation: String(r["relation"]),
    object: String(r["object_id"])
  }));
}
async function relationsOf(sql, accountId, relation, type) {
  const id = accountId.trim();
  if (!id) return [];
  const tuples = await relationTuplesOf(sql, id);
  return listObjects(tuples, subjectOf(id), relation, type);
}
async function setRelations(sql, accountId, relation, type, ids, addedBy) {
  const id = accountId.trim();
  if (!id) throw new Error("账号标识必填");
  if (!relation.trim()) throw new Error("关系名必填");
  if (!type.trim()) throw new Error("对象类型必填");
  const now = Date.now();
  const typeName = type.trim();
  if (!/^[A-Za-z0-9_-]+$/.test(typeName)) throw new Error(`对象类型不合法：${type}`);
  const prefix = `${typeName}:`;
  const wanted = [...new Set(ids.map((v) => v.trim()).filter(Boolean))];
  const user2 = subjectOf(id);
  const tuples = wanted.map((objectId) => ({ user: user2, relation: relation.trim(), object: `${prefix}${objectId}` }));
  for (const tuple of tuples) {
    if (!isValidTuple(tuple)) throw new Error(`关系元组不合法：${tuple.user} ${tuple.relation} ${tuple.object}`);
  }
  await withTx(sql, async (tx) => {
    await tx.exec(`DELETE FROM relations WHERE user_id = ? AND relation = ? AND object_id LIKE ?`, [user2, relation, `${prefix}%`]);
    for (const tuple of tuples) {
      await tx.exec(
        `INSERT OR IGNORE INTO relations (id, user_id, relation, object_id, created_at, created_by) VALUES (?, ?, ?, ?, ?, ?)`,
        [randomUUID(), user2, relation, tuple.object, now, addedBy ?? null]
      );
    }
  });
  return wanted;
}
async function permissionsForRole(sql, roleKey) {
  if (!roleKey) return [];
  const rows = await sql.exec(`SELECT permission FROM role_permissions WHERE role_id = ?`, [roleKey]);
  return rows.map((r) => String(r["permission"]));
}
function randomPassword(len = 14) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const buf = randomBytes$2(len);
  let out = "";
  for (let i = 0; i < len; i++) out += chars[buf[i] % chars.length];
  return out;
}
function isEmailLike(s) {
  return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim());
}
function toHex(bytes) {
  let out = "";
  for (const byte of bytes) out += byte.toString(16).padStart(2, "0");
  return out;
}
function randomBytes(size) {
  const bytes = new Uint8Array(size);
  const webCrypto = globalThis.crypto;
  if (webCrypto?.getRandomValues) {
    webCrypto.getRandomValues(bytes);
    return bytes;
  }
  for (let i = 0; i < size; i++) bytes[i] = Math.floor(Math.random() * 256);
  return bytes;
}
function randomToken(bytes = 24) {
  return toHex(randomBytes(bytes));
}
function descriptor(catalog, key) {
  if (!key) return void 0;
  return catalog.descriptors().find((d) => d.key === key);
}
function serviceConfig(catalog, service) {
  const raw = service.attrs?.config;
  const cfg = {};
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    for (const [k, v] of Object.entries(raw)) cfg[k] = v == null ? "" : String(v);
  }
  const spec = descriptor(catalog, service.adapter);
  const firstSecret = spec?.fields.find((f) => f.type === "secret");
  if (firstSecret && !cfg[firstSecret.key] && service.secret) cfg[firstSecret.key] = service.secret;
  return cfg;
}
function constructAdapter(catalog, service) {
  const key = service.adapter;
  const spec = descriptor(catalog, key);
  if (!spec || !key) return null;
  const cfg = serviceConfig(catalog, service);
  for (const f of spec.fields) {
    if (f.required && !(cfg[f.key] ?? "").trim()) return null;
  }
  try {
    return catalog.create(key, cfg);
  } catch {
    return null;
  }
}
async function resolveProjectService(catalog, source, projectId, capability) {
  const services = await source.listServicesRaw(projectId);
  const sorted = [...services].filter((s) => s.projectId === projectId && !s.deletedAt && s.status !== "disabled").sort((a, b) => b.updatedAt - a.updatedAt);
  for (const s of sorted) {
    if (catalog.capabilityOf(s.adapter ?? "") !== capability) continue;
    const instance = constructAdapter(catalog, s);
    if (instance) return { service: s, instance };
  }
  return null;
}
async function projectChannels(catalog, source, projectId) {
  const services = await source.listServicesRaw(projectId);
  const sorted = services.filter((s) => s.projectId === projectId && !s.deletedAt && s.status !== "disabled").sort((a, b) => b.updatedAt - a.updatedAt);
  const find = (capability) => {
    for (const s of sorted) {
      if (catalog.capabilityOf(s.adapter ?? "") !== capability) continue;
      if (constructAdapter(catalog, s)) return s.name;
    }
    return void 0;
  };
  const email = find("mail");
  const sms = find("sms");
  return {
    email: email ? { available: true, service: email } : { available: false },
    sms: sms ? { available: true, service: sms } : { available: false }
  };
}
function readHeader(headers, name) {
  if (typeof headers.get === "function") return (headers.get(name) ?? "").trim();
  const rec = headers;
  const key = Object.keys(rec).find((k) => k.toLowerCase() === name);
  const v = key ? rec[key] : void 0;
  return (Array.isArray(v) ? v[0] ?? "" : v ?? "").trim();
}
const HOST_RE = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*|\[[0-9a-f:]+\])(?::\d{1,5})?$/i;
function originFrom(proto, host) {
  const p = proto.toLowerCase();
  if (p !== "http" && p !== "https") return void 0;
  const h = host.trim();
  if (!h || h.length > 255 || !HOST_RE.test(h)) return void 0;
  return `${p}://${h}`;
}
function originFromUrl(raw) {
  if (!raw) return void 0;
  try {
    const u = new URL(raw);
    if (u.protocol !== "http:" && u.protocol !== "https:") return void 0;
    if (u.username || u.password) return void 0;
    return originFrom(u.protocol.slice(0, -1), u.host);
  } catch {
    return void 0;
  }
}
function hostOrigin(headers) {
  const xfHost = readHeader(headers, "x-forwarded-host").split(",")[0]?.trim() ?? "";
  const xfProto = readHeader(headers, "x-forwarded-proto").split(",")[0]?.trim() ?? "";
  if (xfHost) return originFrom(xfProto || "https", xfHost);
  const host = readHeader(headers, "host").split(",")[0]?.trim() ?? "";
  const local = /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
  if (host) return originFrom(xfProto || (local ? "http" : "https"), host);
  return void 0;
}
function deriveRequestOrigin(headers) {
  const origin = readHeader(headers, "origin");
  if (origin) return origin === "null" ? void 0 : originFromUrl(origin);
  return hostOrigin(headers);
}
function crossOrigin(headers) {
  const raw = readHeader(headers, "origin");
  if (!raw) return void 0;
  if (raw === "null") return "null";
  const declared = originFromUrl(raw);
  if (!declared) return raw.slice(0, 200);
  const own = hostOrigin(headers);
  if (!own) return void 0;
  return declared.toLowerCase() === own.toLowerCase() ? void 0 : declared;
}
const AUDIT_MAX_LIMIT = 500;
const AUDIT_DEFAULT_LIMIT = 100;
const SENSITIVE_KEY = /(pass(word|wd)?|secret|token|authorization|cookie|credential|private[_-]?key|api[_-]?key|session)/i;
const REDACTED = "[REDACTED]";
function sanitizeAuditMetadata(value, depth = 0) {
  if (depth > 4) return "[TRUNCATED]";
  if (value == null) return value;
  if (typeof value === "string") return value.length > 500 ? `${value.slice(0, 500)}…` : value;
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((v) => sanitizeAuditMetadata(v, depth + 1));
  if (typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SENSITIVE_KEY.test(k) ? REDACTED : sanitizeAuditMetadata(v, depth + 1);
    }
    return out;
  }
  return String(value);
}
function auditTargetType(action) {
  const prefix = action.split(".")[0] ?? "";
  if (!prefix) return null;
  const table2 = {
    accounts: "account",
    tokens: "token",
    roles: "role",
    settings: "settings",
    audit: "audit",
    sessions: "session",
    auth: "auth",
    login: "session",
    setup: "system",
    project: "project",
    projects: "project",
    work: "task",
    tasks: "task",
    task: "task",
    decisions: "decision",
    decision: "decision",
    config: "config",
    services: "service",
    service: "service",
    ledger: "ledger",
    artifact: "artifact",
    artifacts: "artifact",
    help: "help",
    helpdoc: "help",
    controlplane: "controlplane",
    controlplanes: "controlplane",
    adapters: "adapter",
    rpc: "rpc"
  };
  return table2[prefix] ?? prefix;
}
function auditTargetId(args) {
  for (const key of ["id", "userId", "token", "key", "projectId", "email", "account", "refId", "task"]) {
    const v = args[key];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 160);
    if (typeof v === "number") return String(v);
  }
  return null;
}
function auditEventMatches(event, query) {
  if (query.projectId && event.projectId !== query.projectId) return false;
  if (query.action && event.action !== query.action) return false;
  if (query.actorId && event.actorId !== query.actorId) return false;
  if (query.actorLabel && event.actorLabel !== query.actorLabel) return false;
  if (query.outcome && event.outcome !== query.outcome) return false;
  if (query.requestId && event.requestId !== query.requestId) return false;
  if (query.from != null && event.at < query.from) return false;
  if (query.to != null && event.at > query.to) return false;
  return true;
}
function normalizeAuditQuery(input = {}) {
  const limit = typeof input.limit === "number" && Number.isFinite(input.limit) ? Math.max(1, Math.min(AUDIT_MAX_LIMIT, Math.trunc(input.limit))) : AUDIT_DEFAULT_LIMIT;
  const offset = typeof input.offset === "number" && Number.isFinite(input.offset) ? Math.max(0, Math.trunc(input.offset)) : 0;
  return { ...input, limit, offset };
}
const AUDIT_PREFIX = "hs_audit_";
function rowToEvent(r) {
  let metadata = null;
  if (r.metadata != null && r.metadata !== "") {
    try {
      metadata = JSON.parse(String(r.metadata));
    } catch {
      metadata = null;
    }
  }
  return {
    id: String(r.id),
    at: Number(r.at),
    requestId: String(r.request_id ?? ""),
    actorId: r.actor_id == null ? null : String(r.actor_id),
    actorLabel: String(r.actor_label ?? "anonymous"),
    actorKind: String(r.actor_kind ?? "session"),
    projectId: r.project_id == null ? null : String(r.project_id),
    action: String(r.action),
    targetType: r.target_type == null ? null : String(r.target_type),
    targetId: r.target_id == null ? null : String(r.target_id),
    outcome: String(r.outcome ?? "success"),
    status: r.status == null ? null : Number(r.status),
    permission: r.permission == null ? null : String(r.permission),
    reason: r.reason == null ? null : String(r.reason),
    summary: r.summary == null ? null : String(r.summary),
    metadata,
    ip: r.ip == null ? null : String(r.ip),
    userAgent: r.user_agent == null ? null : String(r.user_agent)
  };
}
async function writeAuditEvent(sql, db, event) {
  if (sql) {
    await sql.exec(
      `INSERT INTO audit_log (
        id, at, request_id, actor_id, actor_label, actor_kind, project_id, action,
        target_type, target_id, outcome, status, permission, reason, summary, metadata, ip, user_agent
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        event.id,
        event.at,
        event.requestId,
        event.actorId ?? null,
        event.actorLabel,
        event.actorKind,
        event.projectId ?? null,
        event.action,
        event.targetType ?? null,
        event.targetId ?? null,
        event.outcome,
        event.status ?? null,
        event.permission ?? null,
        event.reason ?? null,
        event.summary ?? null,
        event.metadata ? JSON.stringify(event.metadata) : null,
        event.ip ?? null,
        event.userAgent ?? null
      ]
    );
    return;
  }
  const day = new Date(event.at).toISOString().slice(0, 10);
  db.set(`${AUDIT_PREFIX}${day}_${event.id}`, JSON.stringify(event));
}
async function listAuditEntries(db, sql, input = {}) {
  const query = normalizeAuditQuery(typeof input === "number" ? { limit: input } : input);
  if (sql) {
    const where = [];
    const params = [];
    const add = (clause, value) => {
      where.push(clause);
      params.push(value);
    };
    if (query.projectId) add("project_id = ?", query.projectId);
    if (query.action) add("action = ?", query.action);
    if (query.actorId) add("actor_id = ?", query.actorId);
    if (query.actorLabel) add("actor_label = ?", query.actorLabel);
    if (query.outcome) add("outcome = ?", query.outcome);
    if (query.requestId) add("request_id = ?", query.requestId);
    if (query.from != null) add("at >= ?", query.from);
    if (query.to != null) add("at <= ?", query.to);
    const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
    const rows2 = await sql.exec(
      `SELECT id, at, request_id, actor_id, actor_label, actor_kind, project_id, action,
              target_type, target_id, outcome, status, permission, reason, summary, metadata, ip, user_agent
       FROM audit_log ${whereSql} ORDER BY at DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, query.limit, query.offset]
    );
    return rows2.map(rowToEvent);
  }
  const keys = await db.listKeys();
  const rows = [];
  for (const k of keys) {
    if (!k.startsWith(AUDIT_PREFIX)) continue;
    try {
      const raw = await db.get(k);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const event = {
        id: String(parsed.id ?? k.slice(k.lastIndexOf("_") + 1)),
        at: Number(parsed.at ?? 0),
        requestId: String(parsed.requestId ?? ""),
        actorId: parsed.actorId ?? null,
        actorLabel: String(parsed.actorLabel ?? parsed.by ?? "anonymous"),
        actorKind: parsed.actorKind ?? "session",
        projectId: parsed.projectId ?? null,
        action: String(parsed.action ?? ""),
        targetType: parsed.targetType ?? null,
        targetId: parsed.targetId ?? null,
        outcome: parsed.outcome ?? "success",
        status: parsed.status ?? null,
        permission: parsed.permission ?? null,
        reason: parsed.reason ?? null,
        summary: parsed.summary ?? null,
        metadata: parsed.metadata ?? null,
        ip: parsed.ip ?? null,
        userAgent: parsed.userAgent ?? null
      };
      if (auditEventMatches(event, query)) rows.push(event);
    } catch {
    }
  }
  rows.sort((a, b) => b.at - a.at || b.id.localeCompare(a.id));
  return rows.slice(query.offset, query.offset + query.limit);
}
function header(req, name) {
  return req?.headers[name] ?? "";
}
function actorFromAuth(auth) {
  if (!auth) return { kind: "anonymous", label: "anonymous" };
  return { kind: auth.kind, label: auth.label, id: auth.userId ?? null };
}
function clientIp(req) {
  const forwarded = header(req, "x-forwarded-for").split(",")[0]?.trim();
  return forwarded || header(req, "x-real-ip") || null;
}
function errorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}
function extractAuditProjectId(args, result) {
  const fromArgs = args.projectId ?? args.project;
  if (typeof fromArgs === "string" && fromArgs.trim()) return fromArgs.trim();
  if (result && typeof result === "object") {
    const r = result;
    const direct = r.projectId ?? r.project_id;
    if (typeof direct === "string" && direct.trim()) return direct.trim();
    const nested = r.project;
    if (nested && typeof nested === "object" && typeof nested.id === "string") {
      return String(nested.id);
    }
  }
  return null;
}
function errorStatus(error) {
  if (typeof error === "object" && error !== null && "status" in error && typeof error.status === "number") {
    return error.status;
  }
  return 500;
}
function createAuditRecorder(deps) {
  const requestIds = /* @__PURE__ */ new WeakMap();
  function requestIdFor(req) {
    if (!req) return deps.ids.newId();
    const present = (req.headers["x-request-id"] ?? "").trim();
    if (present) return present.slice(0, 128);
    const cached = requestIds.get(req);
    if (cached) return cached;
    const id = deps.ids.newId();
    requestIds.set(req, id);
    return id;
  }
  async function record(req, input) {
    const now = deps.clock.now();
    const actor = input.actor ?? { kind: "anonymous", label: "anonymous" };
    const event = {
      id: deps.ids.newId(),
      at: now,
      requestId: requestIdFor(req),
      actorId: actor.id ?? null,
      actorLabel: actor.label || "anonymous",
      actorKind: actor.kind,
      projectId: input.projectId ?? null,
      action: input.action,
      targetType: input.targetType ?? auditTargetType(input.action),
      targetId: input.targetId ?? null,
      outcome: input.outcome ?? "success",
      status: input.status ?? null,
      permission: input.permission ?? null,
      reason: input.reason ?? null,
      summary: input.summary ?? null,
      metadata: input.metadata ? sanitizeAuditMetadata(input.metadata) : null,
      ip: clientIp(req),
      userAgent: header(req, "user-agent") || null
    };
    await writeAuditEvent(deps.sql, deps.db, event);
    return event;
  }
  async function safeRecord(req, input) {
    try {
      await record(req, input);
    } catch (error) {
      console.error("[audit] write failed:", input.action, error instanceof Error ? error.message : String(error));
    }
  }
  return { record, safeRecord, requestIdFor };
}
const TRANSPORT_OF = {
  "public": "public",
  "project-id": "credential",
  "authed": "any",
  "manage": "session",
  "self": "self"
};
function toPolicy(rule) {
  return {
    transport: TRANSPORT_OF[rule.level],
    permission: rule.permission,
    effect: rule.effect,
    conditions: rule.conditions,
    obligations: [{ kind: "audit", mode: rule.audit ?? "none" }]
  };
}
function auditModeOf(policy) {
  for (const obligation of policy.obligations ?? []) {
    if (obligation.kind === "audit") return obligation.mode;
  }
  return "none";
}
function enforceAccess(policy, subject, context = {}, resource) {
  return decide(policy, subject, context);
}
function toCsv(headers, rows) {
  const neutralize = (text2) => /^(?:[\s\u00A0]*[=+\-@]|[\t\r])/.test(text2) ? `'${text2}` : text2;
  const escape = (value) => {
    const raw = value == null ? "" : String(value);
    const text2 = typeof value === "string" ? neutralize(raw) : raw;
    return /[",\n\r]/.test(text2) ? `"${text2.replaceAll('"', '""')}"` : text2;
  };
  return [headers, ...rows].map((row) => row.map(escape).join(",")).join("\n");
}
function str$3(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
function num(v) {
  if (v == null || v === "") return void 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : void 0;
}
function fail(status, message) {
  return Object.assign(new Error(message), { status });
}
function requireSql(sql) {
  if (!sql) throw fail(503, "当前部署形态未接入 SQL 存储：账户与策略域依赖 SqlStore");
  return sql;
}
async function handleAccountRoutes(action, ctx) {
  const { req, b, sql, auth: authFacade, catalog, source, clock, requirePerm, requireSession } = ctx;
  if (action === "accounts.list") {
    const auth = await requirePerm(req, "accounts.view");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    return { status: 200, body: { accounts: await ctx.auth.listUsers(auth.adminCookie) } };
  }
  if (action === "relations.list") {
    await requirePerm(req, "accounts.view");
    if (!ctx.sql) throw fail(503, "未接入关系库");
    const userId = str$3(b.userId).trim();
    const relation = str$3(b.relation).trim() || "member";
    const type = str$3(b.type).trim();
    if (!userId) throw fail(400, "请提供 userId");
    if (!type) throw fail(400, "请提供对象类型 type");
    return { status: 200, body: { userId, relation, type, ids: await relationsOf(ctx.sql, userId, relation, type) } };
  }
  if (action === "relations.set") {
    await requirePerm(req, "accounts.role");
    if (!ctx.sql) throw fail(503, "未接入关系库");
    const userId = str$3(b.userId).trim();
    const relation = str$3(b.relation).trim() || "member";
    const type = str$3(b.type).trim();
    if (!userId) throw fail(400, "请提供 userId");
    if (!type) throw fail(400, "请提供对象类型 type");
    const ids = Array.isArray(b.ids) ? b.ids.map((v) => str$3(v).trim()).filter(Boolean) : null;
    if (!ids) throw fail(400, "ids 必须是数组");
    return { status: 200, body: { userId, relation, type, ids: await setRelations(ctx.sql, userId, relation, type, ids, str$3(b.addedBy) || "admin") } };
  }
  if (action === "accounts.create") {
    const auth = await requirePerm(req, "accounts.invite");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    const account2 = str$3(b.account).trim();
    if (!account2) throw fail(400, "请填写账号");
    if (str$3(b.password).length < 8) throw fail(400, "密码至少 8 位");
    await ctx.auth.createUser(auth.adminCookie, { account: account2, password: str$3(b.password), name: str$3(b.name) || void 0 });
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.password") {
    const auth = await requirePerm(req, "accounts.reset");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    if (str$3(b.password).length < 8) throw fail(400, "密码至少 8 位");
    await ctx.auth.setUserPassword(auth.adminCookie, str$3(b.userId), str$3(b.password));
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.ban") {
    const auth = await requirePerm(req, "accounts.ban");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    const userId = str$3(b.userId).trim();
    if (!userId) throw fail(400, "缺少账号标识");
    const banning = b.banned !== false;
    if (banning && userId === auth.userId) throw fail(400, "不能封禁当前登录的账号");
    if (banning) {
      const sql2 = requireSql(ctx.sql);
      const rows = await sql2.exec(`SELECT role FROM user WHERE id = ?`, [userId]);
      if (!rows[0]) throw fail(404, "账号不存在");
      if (String(rows[0]["role"] ?? "") === "admin") {
        const others = await sql2.exec(
          `SELECT COUNT(*) AS c FROM user WHERE role = 'admin' AND id <> ? AND (banned IS NULL OR banned = 0)`,
          [userId]
        );
        if (Number(others[0]?.["c"] ?? 0) === 0) throw fail(400, "至少要保留一个未被封禁的管理员账号");
      }
    }
    await ctx.auth.setBanned(auth.adminCookie, userId, banning);
    return { status: 200, body: { ok: true } };
  }
  if (action === "tokens.list") {
    await requirePerm(req, "settings.view");
    const now = clock.now();
    const tokens = (await ctx.listTokens()).map((t) => ({
      // token 是哈希（撤销句柄），不是明文；明文只在创建那一次返回
      token: t.token,
      prefix: t.prefix ?? tokenPrefix(t.token),
      note: t.note,
      scope: t.scope ?? "write",
      lastUsedAt: t.lastUsedAt ?? null,
      createdAt: t.createdAt,
      expiresAt: t.expiresAt,
      remainingMs: remainingMs(t, now),
      active: isActive(t, now)
    }));
    return { status: 200, body: { tokens } };
  }
  if (action === "tokens.create") {
    await requirePerm(req, "settings.manage");
    const now = clock.now();
    const secret = randomToken(24);
    const scope = str$3(b.scope) === "read" ? "read" : "write";
    const record = {
      token: secret,
      prefix: tokenPrefix(secret),
      note: str$3(b.note),
      scope,
      createdAt: now,
      // 默认 30 天（调用方可传 ttlMs 覆盖）：长期有效令牌是最常见的凭据事故来源
      expiresAt: now + normalizeTokenTtl(num(b.ttlMs) ?? 30 * 24 * 60 * 60 * 1e3)
    };
    await saveAiToken(ctx.sql, ctx.db, record);
    return { status: 200, body: { ...record, token: secret } };
  }
  if (action === "tokens.revoke") {
    await requirePerm(req, "settings.manage");
    const token = str$3(b.token);
    if (token) await revokeAiToken(ctx.sql, ctx.db, token);
    return { status: 200, body: { ok: true } };
  }
  if (action === "audit.list") {
    await requirePerm(req, "audit.view");
    const q = { ...req.query, ...b };
    const outcome = str$3(q.outcome);
    const query = {
      projectId: str$3(q.projectId) || void 0,
      action: str$3(q.action) || void 0,
      actorId: str$3(q.actorId) || void 0,
      actorLabel: str$3(q.actorLabel) || void 0,
      outcome: outcome === "success" || outcome === "denied" || outcome === "failed" ? outcome : void 0,
      requestId: str$3(q.requestId) || void 0,
      from: num(q.from),
      to: num(q.to),
      limit: num(q.limit),
      offset: num(q.offset)
    };
    return { status: 200, body: { entries: await listAuditEntries(ctx.db, ctx.sql, query) } };
  }
  if (action === "audit.export") {
    await requirePerm(req, "audit.view");
    const q = { ...req.query, ...b };
    const entries = await listAuditEntries(ctx.db, ctx.sql, {
      projectId: str$3(q.projectId) || void 0,
      action: str$3(q.action) || void 0,
      outcome: ["success", "denied", "failed"].includes(str$3(q.outcome)) ? str$3(q.outcome) : void 0,
      from: num(q.from),
      to: num(q.to),
      limit: Math.min(5e3, num(q.limit) ?? 5e3),
      offset: num(q.offset) ?? 0
    });
    const csv = toCsv(
      ["时间", "请求ID", "动作", "结果", "状态码", "操作者", "操作者类型", "项目", "目标", "原因"],
      entries.map((e) => [
        new Date(e.at).toISOString(),
        e.requestId,
        e.action,
        e.outcome,
        e.status ?? "",
        e.actorLabel,
        e.actorKind,
        e.projectId ?? "",
        e.targetId ?? "",
        e.reason ?? ""
      ])
    );
    return {
      status: 200,
      body: csv,
      text: true,
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="audit-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv"`
      }
    };
  }
  const originOf = () => {
    const origin = deriveRequestOrigin(req.headers);
    if (!origin) throw fail(400, "无法确定站点地址：请从正常页面发起操作");
    return origin;
  };
  if (action === "auth.forgot") {
    const self = ctx.auth?.selfService;
    if (!self) throw fail(503, "未接入账户体系");
    const email = str$3(b.email).trim().toLowerCase();
    if (!isEmailLike(email)) throw fail(400, "请填写有效邮箱");
    const gate = await ctx.limit.hit("forgot", 5, 60 * 60 * 1e3, `${clientIp(req) ?? "local"}|${email}`);
    if (!gate.allowed) throw fail(429, `请求过于频繁，请 ${gate.retryAfterSec} 秒后再试`);
    const channels = await projectChannels(catalog, source, "cockpit").catch(() => null);
    if (!channels?.email.available) throw fail(503, "未配置可用的邮件服务：请先在「服务与配置」登记并绑定邮件服务");
    await self.requestPasswordReset(email, originOf());
    return { status: 200, body: { ok: true } };
  }
  if (action === "auth.reset") {
    const self = ctx.auth?.selfService;
    if (!self) throw fail(503, "未接入账户体系");
    const token = str$3(b.token).trim();
    const next = str$3(b.newPassword);
    if (!token) throw fail(400, "缺少重置令牌");
    if (next.length < 8) throw fail(400, "密码至少 8 位");
    await self.resetPassword(token, next);
    return { status: 200, body: { ok: true } };
  }
  if (action === "auth.changePassword") {
    const auth = await requireSession(req);
    const self = ctx.auth?.selfService;
    if (!self) throw fail(503, "未接入账户体系");
    const next = str$3(b.newPassword);
    if (next.length < 8) throw fail(400, "密码至少 8 位");
    await self.changePassword(auth.adminCookie ?? req.headers["cookie"] ?? "", str$3(b.oldPassword), next);
    return { status: 200, body: { ok: true } };
  }
  if (action === "settings.get") {
    await requirePerm(req, "settings.view");
    const projectId = str$3(b.projectId) || "cockpit";
    const policy = await getPolicy(requireSql(sql), projectId);
    const channels = await projectChannels(catalog, source, projectId).catch(() => null);
    return { status: 200, body: { policy, channels } };
  }
  if (action === "settings.update") {
    await requirePerm(req, "settings.manage");
    const projectId = str$3(b.projectId) || "cockpit";
    const prev = await getPolicy(requireSql(sql), projectId);
    const registrationMode = str$3(b.registrationMode) || prev.registrationMode;
    if (!["closed", "approval", "open"].includes(registrationMode)) throw fail(400, "注册策略不合法（closed / approval / open）");
    const emailMode = str$3(b.emailMode) || prev.emailMode;
    if (!["off", "optional", "required"].includes(emailMode)) throw fail(400, "邮箱字段策略不合法（off / optional / required）");
    const phoneMode = str$3(b.phoneMode) || prev.phoneMode;
    if (!["off", "optional", "required"].includes(phoneMode)) throw fail(400, "手机字段策略不合法（off / optional / required）");
    const securityQuestion = b.securityQuestion === void 0 ? prev.securityQuestion : b.securityQuestion === true || b.securityQuestion === "true" || b.securityQuestion === 1;
    const policy = await savePolicy(requireSql(sql), {
      projectId,
      registrationMode,
      emailMode,
      phoneMode,
      securityQuestion,
      updatedAt: prev.updatedAt
    });
    return { status: 200, body: { policy } };
  }
  if (action === "roles.list") {
    await requirePerm(req, "roles.view");
    return { status: 200, body: { roles: await listRoles(requireSql(sql)), permissions: PERMISSIONS } };
  }
  if (action === "roles.upsert") {
    await requirePerm(req, "roles.manage");
    const permissions = Array.isArray(b.permissions) ? b.permissions.filter((x) => typeof x === "string") : [];
    const role = await upsertRole(requireSql(sql), { key: str$3(b.key), name: str$3(b.name), description: str$3(b.description) || void 0, permissions });
    return { status: 200, body: { role } };
  }
  if (action === "roles.remove") {
    await requirePerm(req, "roles.manage");
    await removeRole(requireSql(sql), str$3(b.key));
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.invite") {
    const auth = await requirePerm(req, "accounts.invite");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    const email = str$3(b.email).trim().toLowerCase();
    if (!isEmailLike(email)) throw fail(400, "请填写有效邮箱");
    const role = str$3(b.role) || "member";
    if (!(await listRoles(requireSql(sql))).some((r) => r.key === role)) throw fail(400, `角色不存在：${role}`);
    const existing = await requireSql(sql).exec("SELECT id FROM user WHERE email = ?", [email]);
    if (existing.length) throw fail(400, "该邮箱已有账号");
    const temp = randomPassword();
    await ctx.auth.createUser(auth.adminCookie, { account: email, password: temp, name: str$3(b.name) || void 0 });
    const rows = await requireSql(sql).exec("SELECT id FROM user WHERE email = ?", [email]);
    const userId = String(rows[0]?.["id"] ?? "");
    if (!userId) throw fail(400, "创建账户失败");
    if (ctx.auth?.accountControl) await ctx.auth.accountControl.setUserRole(auth.adminCookie, userId, role);
    await requireSql(sql).exec("UPDATE user SET must_change_password = 1 WHERE id = ?", [userId]);
    const channels = await projectChannels(catalog, source, "cockpit").catch(() => null);
    let mode = "password";
    if (channels?.email.available && ctx.auth?.selfService) {
      try {
        await ctx.auth.selfService.requestPasswordReset(email, originOf());
        mode = "email";
      } catch {
        mode = "password";
      }
    }
    return { status: 200, body: mode === "email" ? { ok: true, mode, userId } : { ok: true, mode, userId, initialPassword: temp } };
  }
  if (action === "accounts.setRole") {
    const auth = await requirePerm(req, "accounts.role");
    if (!ctx.auth?.accountControl) throw fail(503, "未接入账户体系");
    const userId = str$3(b.userId);
    const role = str$3(b.role);
    if (!(await listRoles(requireSql(sql))).some((r) => r.key === role)) throw fail(400, `角色不存在：${role}`);
    const cur = await requireSql(sql).exec("SELECT role FROM user WHERE id = ?", [userId]);
    if (!cur[0]) throw fail(404, "账号不存在");
    if (String(cur[0]["role"] ?? "") === "admin" && role !== "admin") {
      const admins = await requireSql(sql).exec(`SELECT COUNT(*) AS c FROM user WHERE role = 'admin' AND (banned IS NULL OR banned = 0)`);
      if (Number(admins[0]?.["c"] ?? 0) <= 1) throw fail(400, "至少要保留一个管理员账号");
    }
    await ctx.auth.accountControl.setUserRole(auth.adminCookie, userId, role);
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.resetPassword") {
    const auth = await requirePerm(req, "accounts.reset");
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    const userId = str$3(b.userId);
    const rows = await requireSql(sql).exec("SELECT id, email FROM user WHERE id = ?", [userId]);
    const u = rows[0];
    if (!u) throw fail(404, "账号不存在");
    const email = String(u["email"] ?? "");
    const channels = await projectChannels(catalog, source, "cockpit").catch(() => null);
    if (channels?.email.available && ctx.auth?.selfService && isEmailLike(email)) {
      await ctx.auth.selfService.requestPasswordReset(email, originOf());
      return { status: 200, body: { ok: true, mode: "email" } };
    }
    const temp = randomPassword();
    await ctx.auth.setUserPassword(auth.adminCookie, userId, temp);
    await requireSql(sql).exec("UPDATE user SET must_change_password = 1 WHERE id = ?", [userId]);
    return { status: 200, body: { ok: true, mode: "password", initialPassword: temp } };
  }
  if (action === "accounts.revoke") {
    await requirePerm(req, "accounts.ban");
    if (!ctx.auth?.accountControl) throw fail(503, "未接入账户体系");
    await ctx.auth.accountControl.revokeUserSessions(str$3(b.userId));
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.approve") {
    await requirePerm(req, "accounts.invite");
    if (!ctx.auth?.accountControl) throw fail(503, "未接入账户体系");
    await ctx.auth.accountControl.setPending(str$3(b.userId), false);
    return { status: 200, body: { ok: true } };
  }
  if (action === "accounts.reject") {
    await requirePerm(req, "accounts.invite");
    await requireSql(sql).exec(`UPDATE user SET banned = 1, ban_reason = 'rejected' WHERE id = ?`, [str$3(b.userId)]);
    return { status: 200, body: { ok: true } };
  }
  if (action === "sessions.list") {
    const auth = await requireSession(req);
    if (!ctx.auth?.selfService) throw fail(503, "未接入账户体系");
    return { status: 200, body: { sessions: await ctx.auth.selfService.listMySessions(auth.adminCookie) } };
  }
  if (action === "sessions.revokeOthers") {
    const auth = await requireSession(req);
    if (!ctx.auth?.selfService) throw fail(503, "未接入账户体系");
    await ctx.auth.selfService.revokeOtherSessions(auth.adminCookie);
    return { status: 200, body: { ok: true } };
  }
  if (action === "auth.mfa.enable" || action === "auth.mfa.confirm" || action === "auth.mfa.disable") {
    const me = await requireSession(req);
    const mfa = ctx.auth?.mfa;
    if (!mfa) throw fail(503, "当前认证方式未启用两步验证");
    const cookie = me.adminCookie ?? req.headers["cookie"] ?? "";
    const call = async (work) => {
      try {
        return await work();
      } catch (e) {
        throw fail(400, e instanceof Error ? e.message : String(e));
      }
    };
    if (action === "auth.mfa.enable") {
      const password2 = str$3(b.password);
      if (!password2) throw fail(400, "请输入当前密码以确认身份");
      const out = await call(() => mfa.enableTwoFactor(cookie, password2));
      return { status: 200, body: { ok: true, totpURI: out.totpURI, backupCodes: out.backupCodes } };
    }
    if (action === "auth.mfa.confirm") {
      const code = str$3(b.code).trim();
      if (!code) throw fail(400, "请输入验证器 App 中的 6 位验证码");
      const rotated2 = await call(() => mfa.confirmEnableTwoFactor(cookie, code));
      return { status: 200, body: { ok: true }, cookies: rotated2 };
    }
    const password = str$3(b.password);
    if (!password) throw fail(400, "请输入当前密码以确认身份");
    const rotated = await call(() => mfa.disableTwoFactor(cookie, password));
    return { status: 200, body: { ok: true }, cookies: rotated };
  }
  if (action === "auth.register") {
    if (!ctx.auth) throw fail(503, "未接入账户体系");
    const email = str$3(b.email).trim().toLowerCase();
    if (!isEmailLike(email)) throw fail(400, "请填写有效邮箱");
    const password = str$3(b.password);
    if (password.length < 6) throw fail(400, "密码至少 6 位");
    const policy = await getPolicy(requireSql(sql), "cockpit");
    if (policy.registrationMode === "closed") throw fail(403, "当前未开放自助注册，请联系管理员邀请");
    const exists = await requireSql(sql).exec("SELECT id FROM user WHERE email = ?", [email]);
    if (exists.length) throw fail(400, "该邮箱已有账号");
    await ctx.auth.createUser("", { account: email, password, name: str$3(b.name) || void 0 });
    const rows = await requireSql(sql).exec("SELECT id FROM user WHERE email = ?", [email]);
    const userId = String(rows[0]?.["id"] ?? "");
    if (!userId) throw fail(400, "注册失败");
    if (ctx.auth?.accountControl) await ctx.auth.accountControl.setUserRole("", userId, "member");
    if (policy.registrationMode === "approval" && ctx.auth?.accountControl) await ctx.auth.accountControl.setPending(userId, true);
    return { status: 200, body: { ok: true, mode: policy.registrationMode } };
  }
  return null;
}
const COCKPIT_RESET_PATH = "/?token=";
function cockpitResetLink(origin, token) {
  if (!origin) throw new Error("无法确定站点地址：请求缺少有效来源（Origin / Host）");
  if (!/^https?:\/\/[^/\s]+$/i.test(origin)) throw new Error("无法确定站点地址：来源格式不合法");
  return `${origin}${COCKPIT_RESET_PATH}${encodeURIComponent(token)}`;
}
async function sendCockpitResetMail(event, resolveMail) {
  const mail = await resolveMail();
  if (!mail) throw new Error("未配置邮件服务：请在驾驶舱「服务与适配器」登记并绑定邮件服务");
  const link = cockpitResetLink(event.origin, event.token);
  await mail.send({
    to: event.email,
    subject: "驾驶舱：重置密码",
    html: `<p>${event.name ? event.name + "，你好：" : "你好："}</p><p>我们收到了重置驾驶舱密码的请求（或管理员邀请你设置密码）。点击下面的链接设置密码（30 分钟内有效，仅可使用一次）：</p><p><a href="${link}">${link}</a></p><p>如果这不是你本人的操作，忽略本邮件即可，原密码仍然有效。</p>`,
    text: `设置驾驶舱密码（30 分钟内有效）：${link}`
  });
}
const COOKIE$1 = "better-auth.session_token";
const MFA_COOKIE = "better-auth.two_factor";
function str$2(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
const clearMfaCookie = [{ name: MFA_COOKIE, value: "", options: { path: "/", maxAge: 0 } }];
function clientIpOf(req) {
  return str$2(req.headers["x-forwarded-for"]).split(",")[0]?.trim() || "local";
}
async function handleAuthRoutes(action, ctx) {
  const { req, b, authFacade, clock } = ctx;
  if (action === "setup") {
    if (!authFacade) return { status: 503, body: { error: "未接入账户体系" } };
    if (await authFacade.hasUsers()) return { status: 403, body: { error: "已初始化，请直接登录" } };
    if (!ctx.bootstrap) return { status: 403, body: { error: "未配置部署口令，禁止初始化" } };
    if (str$2(b.bootstrap) !== ctx.bootstrap) return { status: 403, body: { error: "部署口令不正确" } };
    const password = str$2(b.password);
    if (password.length < 6) return { status: 400, body: { error: "密码至少 6 位" } };
    const account2 = str$2(b.account).trim();
    if (!account2) return { status: 400, body: { error: "请填写账号" } };
    await authFacade.initAdmin(account2, password, str$2(b.email).trim() || void 0);
    await ctx.auditAuth(req, "setup", account2, "success");
    const login = await authFacade.login(account2, password);
    if (login.status !== "ok") return { status: 200, body: { ok: true, twoFactorRequired: true }, cookies: login.challengeCookies };
    return { status: 200, body: { ok: true }, cookies: ctx.sessionCookie(login.token, login.expiresAt) };
  }
  if (action === "login") {
    if (!authFacade) return { status: 503, body: { error: "未接入账户体系" } };
    if (!await authFacade.hasUsers()) return { status: 400, body: { error: "尚未初始化，请先完成首次初始化" } };
    const account2 = str$2(b.account).trim();
    const ip = str$2(req.headers["x-forwarded-for"]).split(",")[0]?.trim() || "local";
    const lockKey = `${account2.toLowerCase()}|${ip}`;
    const gate = await ctx.limit.hit("login", 5, 15 * 60 * 1e3, lockKey);
    if (!gate.allowed) {
      await ctx.auditAuth(req, "login.locked", account2 || "unknown", "denied", { reason: "连续失败触发锁定" });
      return { status: 429, body: { error: `登录失败次数过多，请 ${gate.retryAfterSec} 秒后再试` } };
    }
    let login;
    try {
      login = await authFacade.login(account2, str$2(b.password));
    } catch {
      await ctx.auditAuth(req, "login.failed", account2 || "unknown", "failed", { reason: "账号或密码不正确" });
      return { status: 401, body: { error: "账号或密码不正确" } };
    }
    await ctx.limit.reset("login", lockKey);
    if (login.status === "twoFactorRequired") {
      await ctx.auditAuth(req, "login.mfa.challenge", account2, "success", { reason: "密码已通过，等待两步验证" });
      return { status: 200, body: { ok: false, twoFactorRequired: true }, cookies: login.challengeCookies };
    }
    await ctx.auditAuth(req, "login", account2, "success");
    return { status: 200, body: { ok: true }, cookies: ctx.sessionCookie(login.token, login.expiresAt) };
  }
  if (action === "auth.mfa") {
    const mfa = authFacade?.mfa;
    if (!mfa) return { status: 400, body: { error: "当前认证方式未启用两步验证" } };
    const code = str$2(b.code).trim();
    const label = str$2(b.account).trim() || "two-factor";
    if (!code) return { status: 400, body: { error: "请填写验证码或备份码" } };
    const ip = clientIpOf(req);
    const gate = await ctx.limit.hit("mfa", 10, 5 * 60 * 1e3, ip);
    if (!gate.allowed) {
      await ctx.auditAuth(req, "login.mfa.locked", label, "denied", { reason: "两步验证尝试过于频繁" });
      return { status: 429, body: { error: `验证失败次数过多，请 ${gate.retryAfterSec} 秒后再试` } };
    }
    try {
      const done = await mfa.verifyLogin(req.headers["cookie"] ?? "", code);
      await ctx.limit.reset("mfa", ip);
      await ctx.auditAuth(req, "login.mfa", label, "success");
      return { status: 200, body: { ok: true }, cookies: [...ctx.sessionCookie(done.token, done.expiresAt) ?? [], ...clearMfaCookie ?? []] };
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e);
      await ctx.auditAuth(req, "login.mfa.failed", label, "failed", { reason });
      return { status: 401, body: { error: reason || "两步验证失败" } };
    }
  }
  if (action === "me") {
    const authP = ctx.authenticate(req);
    const initializedP = authFacade ? authFacade.hasUsers().catch(() => false) : Promise.resolve(false);
    const channelsP = projectChannels(ctx.catalog, ctx.dashboard, "cockpit").catch(() => null);
    const policyP = ctx.sql ? getPolicy(ctx.sql, "cockpit").catch(() => null) : Promise.resolve(null);
    const auth = await authP;
    const mfaAvailable = Boolean(authFacade?.mfa);
    if (!auth) {
      const [initialized2, policy2, channels2] = await Promise.all([initializedP, policyP, channelsP]);
      return { status: 200, body: { authenticated: false, initialized: initialized2, registrationMode: policy2?.registrationMode ?? "closed", channels: channels2 ?? void 0, mfa: { available: mfaAvailable, enabled: false } } };
    }
    const subjectP = ctx.subjectFor(auth);
    const [initialized, channels, policy, subject] = await Promise.all([initializedP, channelsP, policyP, subjectP]);
    return { status: 200, body: {
      authenticated: true,
      kind: auth.kind,
      label: auth.label,
      role: auth.role,
      initialized,
      mustChangePassword: Boolean(auth.mustChangePassword),
      permissions: subject?.permissions ?? [],
      registrationMode: policy?.registrationMode ?? "closed",
      channels: channels ?? void 0,
      mfa: { available: mfaAvailable, enabled: Boolean(auth.mfaEnabled) }
    } };
  }
  if (action === "logout") {
    const pair = (req.headers["cookie"] ?? "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE$1}=`));
    const token = pair ? decodeURIComponent(pair.slice(COOKIE$1.length + 1)) : "";
    if (token) await authFacade?.logout(token);
    return { status: 200, body: { ok: true }, cookies: [{ name: COOKIE$1, value: "", options: { path: "/", maxAge: 0 } }] };
  }
  return null;
}
const IDEMPOTENCY_HEADER = "idempotency-key";
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1e3;
const MAX_FINGERPRINT = 4e3;
const KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
class IdempotencyError extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function isValidIdempotencyKey(key) {
  return KEY_PATTERN.test(key);
}
function idempotencyId(scope, key) {
  if (!isValidIdempotencyKey(key)) throw new IdempotencyError(400, "幂等键格式不合法（8–128 位字母数字 . _ : -）");
  if (!scope.trim()) throw new IdempotencyError(400, "幂等作用域不能为空");
  return `${scope}#${key}`;
}
function canonicalJson(value) {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(",")}]`;
  const entries = Object.entries(value).filter(([, v]) => v !== void 0).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(",")}}`;
}
function fingerprintPayload(payload) {
  const text2 = canonicalJson(payload);
  return text2.length > MAX_FINGERPRINT ? `${text2.slice(0, MAX_FINGERPRINT)}…#truncated:${text2.length}` : text2;
}
function isWriteMethod(method) {
  const m = method.toUpperCase();
  return m === "POST" || m === "PUT" || m === "PATCH" || m === "DELETE";
}
function idempotencyExpired(record, now) {
  return record.expiresAt <= now;
}
function decideIdempotency(record, fingerprint, now) {
  if (!record || idempotencyExpired(record, now)) return { kind: "execute" };
  if (record.fingerprint !== fingerprint) return { kind: "mismatch", record };
  if (record.status === "inflight") return { kind: "in-flight", record };
  return { kind: "replay", record };
}
function beginIdempotency(input) {
  return {
    id: idempotencyId(input.scope, input.key),
    scope: input.scope,
    fingerprint: input.fingerprint,
    status: "inflight",
    at: input.now,
    expiresAt: input.now + input.ttlMs
  };
}
function completeIdempotency(record, response, statusCode, now) {
  return { ...record, status: "done", response, statusCode, at: now };
}
function createSqlIdempotencyStore(sql) {
  return {
    async get(id) {
      const rows = await sql.exec("SELECT * FROM idempotency_keys WHERE id = ?", [id]);
      const row = rows[0];
      if (!row) return null;
      return {
        id: String(row["id"]),
        scope: String(row["scope"] ?? ""),
        fingerprint: String(row["fingerprint"] ?? ""),
        status: row["status"] === "done" ? "done" : "inflight",
        response: row["response"] == null ? void 0 : String(row["response"]),
        statusCode: row["status_code"] == null ? void 0 : Number(row["status_code"]),
        at: Number(row["at"] ?? 0),
        expiresAt: Number(row["expires_at"] ?? 0)
      };
    },
    async claim(record) {
      const existing = await this.get(record.id);
      if (existing && !idempotencyExpired(existing, record.at)) return { claimed: false, record: existing };
      if (existing) {
        const taken = await sql.exec(
          `UPDATE idempotency_keys SET scope = ?, fingerprint = ?, status = 'inflight', response = NULL, status_code = NULL, at = ?, expires_at = ? WHERE id = ? AND expires_at <= ? RETURNING id`,
          [record.scope, record.fingerprint, record.at, record.expiresAt, record.id, record.at]
        );
        if (taken.length) return { claimed: true };
        return { claimed: false, record: await this.get(record.id) ?? void 0 };
      }
      const inserted = await sql.exec(
        `INSERT INTO idempotency_keys (id, scope, fingerprint, status, at, expires_at) VALUES (?, ?, ?, 'inflight', ?, ?) ON CONFLICT(id) DO NOTHING RETURNING id`,
        [record.id, record.scope, record.fingerprint, record.at, record.expiresAt]
      );
      if (inserted.length) return { claimed: true };
      return { claimed: false, record: await this.get(record.id) ?? void 0 };
    },
    async complete(id, response, statusCode, now) {
      await sql.exec(
        `UPDATE idempotency_keys SET status = 'done', response = ?, status_code = ?, at = ? WHERE id = ?`,
        [response, statusCode, now, id]
      );
    },
    async release(id) {
      await sql.exec(`DELETE FROM idempotency_keys WHERE id = ?`, [id]);
    },
    async sweep(now) {
      await sql.exec(`DELETE FROM idempotency_keys WHERE expires_at <= ?`, [now]);
    }
  };
}
function createKvIdempotencyStore(db) {
  const key = (id) => `hs_idem_${id}`;
  const parse = (raw) => {
    if (!raw) return null;
    try {
      const v = JSON.parse(raw);
      return v && typeof v.id === "string" ? v : null;
    } catch {
      return null;
    }
  };
  return {
    async get(id) {
      return parse(await db.get(key(id)));
    },
    async claim(record) {
      const existing = await this.get(record.id);
      if (existing && !idempotencyExpired(existing, record.at)) return { claimed: false, record: existing };
      db.set(key(record.id), JSON.stringify(record));
      return { claimed: true };
    },
    async complete(id, response, statusCode, now) {
      const existing = await this.get(id);
      if (!existing) return;
      const next = completeIdempotency(existing, response, statusCode, now);
      db.set(key(id), JSON.stringify(next));
    },
    async release(id) {
      db.delete(key(id));
    },
    async sweep(now) {
      for (const k of await db.listKeys()) {
        if (!k.startsWith("hs_idem_")) continue;
        const record = parse(await db.get(k));
        if (record && idempotencyExpired(record, now)) db.delete(k);
      }
    }
  };
}
function createIdempotencyGuard(deps) {
  const store = deps.sql ? createSqlIdempotencyStore(deps.sql) : createKvIdempotencyStore(deps.db);
  return async function runOnce(req, scopeLabel, run) {
    const key = (req.headers[IDEMPOTENCY_HEADER] ?? "").trim();
    if (!isWriteMethod(req.method) || !key) return run();
    const now = deps.clock.now();
    const scope = `${scopeLabel}:${req.action}:${req.method.toUpperCase()}`;
    let record;
    try {
      record = beginIdempotency({ scope, key, fingerprint: fingerprintPayload(req.body), now, ttlMs: IDEMPOTENCY_TTL_MS });
    } catch (error) {
      return { status: 400, body: { error: error instanceof Error ? error.message : String(error) } };
    }
    const existing = await store.get(record.id);
    const decision = decideIdempotency(existing, record.fingerprint, now);
    if (decision.kind === "replay") {
      const replay = decision.record;
      const body = replay.response ? safeParse(replay.response) : null;
      return { status: replay.statusCode ?? 200, body, headers: { "idempotent-replayed": "true" } };
    }
    if (decision.kind === "in-flight") {
      return { status: 409, body: { error: "同一幂等键的请求正在处理，请稍后重试" }, headers: { "retry-after": "1" } };
    }
    if (decision.kind === "mismatch") {
      return { status: 422, body: { error: "同一幂等键对应了不同的请求体，请换一个键" } };
    }
    const claim = await store.claim(record);
    if (!claim.claimed) {
      const current = claim.record;
      if (!current) return { status: 409, body: { error: "同一幂等键的请求正在处理，请稍后重试" }, headers: { "retry-after": "1" } };
      const raced = decideIdempotency(current, record.fingerprint, now);
      if (raced.kind === "replay") {
        return { status: raced.record.statusCode ?? 200, body: raced.record.response ? safeParse(raced.record.response) : null, headers: { "idempotent-replayed": "true" } };
      }
      if (raced.kind === "mismatch") return { status: 422, body: { error: "同一幂等键对应了不同的请求体，请换一个键" } };
      return { status: 409, body: { error: "同一幂等键的请求正在处理，请稍后重试" }, headers: { "retry-after": "1" } };
    }
    try {
      const result = await run();
      if (!result.text) {
        await store.complete(record.id, JSON.stringify(result.body ?? null), result.status, deps.clock.now());
      } else {
        await store.release(record.id);
      }
      void store.sweep(now).catch(() => {
      });
      return result;
    } catch (error) {
      await store.release(record.id);
      throw error;
    }
  };
}
function safeParse(text2) {
  try {
    return JSON.parse(text2);
  } catch {
    return text2;
  }
}
function str$1(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
function resolveProjectPolicy(action, level, body) {
  if (action === "rpc") {
    const method = str$1(body.method);
    const access2 = RPC_METHOD_ACCESS[method];
    if (!access2) {
      return {
        policy: toPolicy({ level: "authed", permission: null, audit: "write" }),
        auditAction: `rpc.${method || "(empty)"}`,
        targetArgs: body,
        missingPolicy: true
      };
    }
    const first = Array.isArray(body.args) ? body.args[0] : void 0;
    return {
      policy: toPolicy({ level: "authed", ...access2 }),
      auditAction: `rpc.${method}`,
      targetArgs: first && typeof first === "object" ? first : body
    };
  }
  const access = PROJECT_ACTION_ACCESS[action];
  if (!access) {
    return {
      policy: toPolicy({ level: "manage", permission: null, audit: "write" }),
      auditAction: action,
      targetArgs: body,
      missingPolicy: true
    };
  }
  return { policy: toPolicy({ level, ...access }), auditAction: action, targetArgs: body };
}
const PROJECT_ROW_SCOPE = PROJECT_ACTION_ACCESS.projects?.scope ?? { kind: "member", field: "id" };
const SERVICE_BINDINGS = {
  // 第一个参数就是项目 id
  brief: "project",
  getStatus: "project",
  reportProgress: "project",
  listTasks: "project",
  listActiveTasks: "project",
  startWork: "project",
  addProgress: "project",
  listProgress: "project",
  addDecision: "project",
  listDecisions: "project",
  checkin: "project",
  checkout: "project",
  listWorkspaces: "project",
  log: "project",
  listLogs: "project",
  registerProjectService: "project",
  listProjectServices: "project",
  listServicesRaw: "project",
  revealProjectServiceSecret: "project",
  getProjectConfig: "project",
  setConfigItem: "project",
  removeConfigItem: "project",
  buildConfig: "project",
  listArtifacts: "project",
  hasAudit: "project",
  workbench: "project",
  rotateRuntimeId: "project",
  archiveProject: "project",
  restoreProject: "project",
  // 按项目名/标识查询（含仓库地址）：命中后按 id 判可见
  findProject: "project-ref",
  getProject: "project-ref",
  // 项目清单：带 ids 就逐个核对，不带 ids 只对全量主体放行
  listProjects: "projects-query",
  listArchivedProjects: "projects-query",
  // 运行标识 → 项目：解析后按项目判
  resolveRuntime: "runtime",
  // 项目 id 在入参对象上
  createTask: "project-input",
  appendLedger: "project-input",
  registerArtifact: "project-input",
  registerService: "project-input",
  // 第一个参数是任务 id：先查到所属项目再判
  getTask: "task",
  updateTask: "task",
  claim: "task",
  renewLease: "task",
  release: "task",
  forceReleaseTask: "task",
  finishWork: "task",
  // 第一个参数是服务 id
  updateProjectService: "service",
  removeProjectService: "service",
  listServiceHistory: "service",
  getServiceReferences: "service",
  // 第一个参数是流水条目 id
  setLedgerStatus: "ledger",
  replyLedger: "ledger",
  // 第一个参数是交付物根 id
  artifactChain: "artifact",
  // 项目可选：给了项目就判项目，没给就是跨项目视图（只对全量主体放行）
  searchLedger: "project-or-global",
  searchLedgerPage: "project-or-global",
  searchLedgerGroups: "project-or-global",
  searchLedgerKeys: "project-or-global",
  ledgerStats: "project-or-global",
  listServices: "project-or-global",
  listDueServices: "project-or-global",
  // 跨项目聚合 / 全局治理：只对全量主体放行（流水清理与保留规则会影响所有项目）
  listOverviews: "global",
  listAllProjectServices: "global",
  sweepLedger: "global",
  setLedgerRule: "global",
  // 个人视图同步：归属由登录主体注入（服务端追加 ownerId，不接受客户端传归属）
  getTableViewSync: "self",
  saveTableViewSync: "self"
};
const SELF_ARG_COUNT = {
  getTableViewSync: 1,
  saveTableViewSync: 2
};
function projectIdOf(value) {
  return typeof value === "string" ? value.trim() : "";
}
function canSeeProject(viewer, projectId) {
  if (!projectId) return false;
  return inScope(PROJECT_ROW_SCOPE, viewer, { id: projectId });
}
function assertProject(viewer, projectId, what = "项目") {
  if (!projectId) throw new ActionHttpError(400, `缺少${what} id`);
  if (!canSeeProject(viewer, projectId)) throw new ActionHttpError(404, `${what}不存在：${projectId}`);
}
function assertGlobal(viewer, what) {
  if (!viewer?.global) throw new ActionHttpError(403, `${what}需要全量数据范围，当前身份不可用`);
}
function scopedService(svc, viewer) {
  const raw = svc;
  const cache = /* @__PURE__ */ new Map();
  const call = async (name, args) => {
    await guard(name, args);
    const binding = SERVICE_BINDINGS[name];
    const finalArgs = binding === "self" ? [...args.slice(0, SELF_ARG_COUNT[name] ?? 0), viewer?.actorId ?? ""] : args;
    return await raw[name].apply(svc, finalArgs);
  };
  const guard = async (name, args) => {
    const binding = SERVICE_BINDINGS[name];
    if (!binding) return;
    switch (binding) {
      case "project":
        return assertProject(viewer, projectIdOf(args[0]));
      case "project-ref": {
        const ref = projectIdOf(args[0]);
        if (!ref) throw new ActionHttpError(400, "缺少项目标识");
        const hit = await raw.findProject.call(svc, ref);
        if (!hit) throw new ActionHttpError(404, `项目不存在：${ref}`);
        return assertProject(viewer, projectIdOf(hit.id));
      }
      case "projects-query": {
        const ids = args[0];
        if (!Array.isArray(ids)) return assertGlobal(viewer, "项目全量清单");
        for (const id of ids) assertProject(viewer, projectIdOf(id));
        return;
      }
      case "runtime": {
        const runtimeId = projectIdOf(args[0]);
        if (!runtimeId) throw new ActionHttpError(400, "缺少运行标识");
        const hit = await raw.resolveRuntime.call(svc, runtimeId);
        if (!hit?.project) throw new ActionHttpError(404, `运行标识不存在：${runtimeId}`);
        return assertProject(viewer, projectIdOf(hit.project.id));
      }
      case "project-input": {
        const input = args[0] ?? {};
        return assertProject(viewer, projectIdOf(input.projectId));
      }
      case "task": {
        const taskId = projectIdOf(args[0]);
        if (!taskId) throw new ActionHttpError(400, "缺少任务 id");
        const task = await raw.getTask.call(svc, taskId);
        if (!task) throw new ActionHttpError(404, `任务不存在：${taskId}`);
        return assertProject(viewer, projectIdOf(task.projectId), "任务所属项目");
      }
      case "service": {
        const serviceId = projectIdOf(args[0]);
        if (!serviceId) throw new ActionHttpError(400, "缺少服务 id");
        const services = await raw.listAllProjectServices.call(svc);
        const hit = services.find((s) => s.id === serviceId);
        if (!hit) throw new ActionHttpError(404, `服务不存在：${serviceId}`);
        return assertProject(viewer, hit.projectId, "服务所属项目");
      }
      case "ledger": {
        const entryId = projectIdOf(args[0]);
        if (!entryId) throw new ActionHttpError(400, "缺少流水条目 id");
        const entry = await raw.getLedgerEntry.call(svc, entryId);
        if (!entry) throw new ActionHttpError(404, `流水条目不存在：${entryId}`);
        return assertProject(viewer, projectIdOf(entry.projectId));
      }
      case "artifact": {
        const rootId = projectIdOf(args[0]);
        if (!rootId) throw new ActionHttpError(400, "缺少交付物根 id");
        const chain = await raw.artifactChain.call(svc, rootId);
        const first = chain[0];
        if (!first) throw new ActionHttpError(404, `交付物不存在：${rootId}`);
        return assertProject(viewer, projectIdOf(first.projectId));
      }
      case "project-or-global": {
        const arg = args[0];
        const projectId = typeof arg === "string" ? projectIdOf(arg) : projectIdOf(arg?.projectId);
        if (projectId) return assertProject(viewer, projectId);
        return assertGlobal(viewer, "跨项目视图");
      }
      case "global":
        return assertGlobal(viewer, "跨项目聚合");
      case "self":
        if (!viewer?.actorId) throw new ActionHttpError(403, "需要登录身份");
        return;
      default:
        return;
    }
  };
  return new Proxy(svc, {
    get(target, prop, receiver) {
      const value = Reflect.get(target, prop, receiver);
      if (typeof prop !== "string" || typeof value !== "function") return value;
      if (!SERVICE_BINDINGS[prop]) return value;
      const cached = cache.get(prop);
      if (cached) return cached;
      const wrapped = (...args) => call(prop, args);
      cache.set(prop, wrapped);
      return wrapped;
    }
  });
}
function consumeRate(state, now, limit, windowMs) {
  const safeLimit = Math.max(1, Math.trunc(limit));
  const safeWindow = Math.max(1e3, Math.trunc(windowMs));
  const fresh = !state || !Number.isFinite(state.resetAt) || now >= state.resetAt;
  const current = fresh ? { count: 0, resetAt: now + safeWindow } : { ...state };
  current.count += 1;
  const allowed = current.count <= safeLimit;
  return {
    allowed,
    state: current,
    remaining: Math.max(0, safeLimit - current.count),
    retryAfterSec: allowed ? 0 : Math.max(1, Math.ceil((current.resetAt - now) / 1e3))
  };
}
function httpFail(status, message) {
  return Object.assign(new Error(message), { status });
}
function createRequestGuard(deps) {
  const extra = new Set(deps.extraOrigins ?? []);
  return {
    assertSameOrigin(req) {
      if (req.method === "GET" || req.method === "HEAD") return;
      const bad = crossOrigin(req.headers);
      if (!bad || extra.has(bad)) return;
      const host = String(req.headers["host"] ?? "");
      const localHost = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
      if (localHost && /^http:\/\/(localhost|127\.0\.0\.1):5173$/.test(bad)) return;
      throw httpFail(403, "跨站请求被拒绝：来源与该服务不一致");
    },
    async hit(name, limit, windowMs, key) {
      const bucket = `rl:${name}:${key}`;
      let state;
      try {
        const raw = await deps.db.get(bucket);
        if (raw) state = JSON.parse(raw);
      } catch {
        state = void 0;
      }
      const decision = consumeRate(state, deps.clock.now(), limit, windowMs);
      try {
        await deps.db.set(bucket, JSON.stringify(decision.state));
      } catch {
      }
      return { allowed: decision.allowed, retryAfterSec: decision.retryAfterSec };
    },
    async reset(name, key) {
      try {
        await deps.db.delete(`rl:${name}:${key}`);
      } catch {
      }
    }
  };
}
const COOKIE = "better-auth.session_token";
class HttpError extends Error {
  status;
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function str(v) {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}
function createProjectApi(deps) {
  if (!deps.db) throw new Error("服务端应用壳缺少 KV 注入");
  const db = deps.db;
  const clock = deps.clock ?? new SystemClock();
  const ids = deps.ids ?? new UlidGenerator();
  let source = deps.source;
  if (!source) throw new Error("服务端应用壳缺少数据源工厂注入");
  const schemaReady = deps.sql && !deps.assumeSchema ? ensureHubSchema(deps.sql) : null;
  if (deps.sql) {
    const relational = createRelationalSource(deps.sql);
    const fallback = source;
    source = (collection) => relational(collection) ?? fallback(collection);
  }
  const auditLog = createAuditRecorder({ sql: deps.sql, db, clock, ids });
  const idem = createIdempotencyGuard({ sql: deps.sql, db, clock });
  const configSource = deps.configService ? "resolve" in deps.configService ? deps.configService : createRemoteConfigSource(deps.configService.url, deps.configService.adminToken) : void 0;
  const dashboard = assembleDashboard({
    source,
    ids,
    clock,
    configSource,
    adapterCatalog: deps.adapterCatalog,
    audit: async (action, label) => {
      await auditLog.safeRecord(null, { action, actor: { kind: "session", label }, outcome: "success", projectId: "cockpit" });
    }
  });
  const readAiTokenById = (token) => readAiToken(deps.sql, db, token, clock);
  const listAiTokenRecords = () => listAiTokens(deps.sql, db);
  async function authenticate(req) {
    const rawCookie = req.headers["cookie"] ?? "";
    if (deps.auth && rawCookie) {
      const session2 = await deps.auth.resolveSession(rawCookie).catch(() => null);
      if (session2) return { kind: "session", label: session2.username ?? session2.email, role: session2.role, adminCookie: rawCookie, userId: session2.userId, mustChangePassword: session2.mustChangePassword, mfaEnabled: session2.twoFactorEnabled };
    }
    const auth = req.headers.authorization ?? "";
    const token = (/^Bearer\s+(.+)$/i.exec(auth)?.[1] ?? req.query.key ?? req.query.token ?? "").trim();
    const record = token ? await readAiTokenById(token) : null;
    if (record) return { kind: "token", label: record.note || "ai", tokenScope: record.scope ?? "write" };
    return null;
  }
  async function subjectFor(auth) {
    if (!auth) return null;
    if (auth.kind === "token") return { id: `service:${auth.label}`, kind: "service", roles: [], permissions: ["*"] };
    const permissions = auth.role === "admin" ? ["*"] : deps.sql ? await permissionsForRole(deps.sql, auth.role).catch(() => []) : [];
    return {
      id: auth.userId ?? auth.label,
      kind: "user",
      roles: auth.role ? [auth.role] : [],
      permissions,
      mustChangePassword: auth.mustChangePassword
    };
  }
  async function viewerFor(auth, subject) {
    if (!subject) return null;
    const global = subject.permissions.includes("*");
    const actorId = subject.id;
    if (global || !deps.sql || !auth?.userId) return { actorId, global, memberships: {} };
    const members = await relationsOf(deps.sql, auth.userId, "member", "project").catch(() => []);
    return { actorId, global, memberships: { project: members } };
  }
  async function can(auth, perm) {
    const subject = await subjectFor(auth);
    return Boolean(subject && permissionGranted(subject.permissions, perm));
  }
  async function requireSession(req) {
    const auth = await authenticate(req);
    if (!auth || auth.kind !== "session") throw new HttpError(403, "需要管理员登录");
    return auth;
  }
  async function requirePerm(req, perm) {
    const auth = await requireSession(req);
    if (auth.mustChangePassword) throw new HttpError(403, "首次登录须先修改密码后再操作");
    if (!await can(auth, perm)) throw new HttpError(403, `无权限：需要 ${perm}`);
    return auth;
  }
  function sessionCookie(token, expiresAt) {
    return [{ name: COOKIE, value: token, options: { path: "/", httpOnly: true, sameSite: "Lax", secure: true, maxAge: Math.max(0, expiresAt - clock.now()) } }];
  }
  deps.bindAudit?.((action, label) => {
    void auditLog.safeRecord(null, { action, actor: { kind: "session", label }, outcome: "success", projectId: "cockpit" });
  });
  const catalog = deps.adapterCatalog ?? {
    descriptors: () => [],
    has: () => false,
    capabilityOf: () => void 0,
    create: (key) => {
      throw new Error(`未知适配器：${key}`);
    }
  };
  const accountReady = schemaReady && deps.sql ? schemaReady.then(() => ensureAccountSettingsSchema(deps.sql)) : Promise.resolve();
  deps.bindResetHandler?.(async (event) => {
    const hit = await resolveProjectService(catalog, dashboard, "cockpit", "mail");
    await sendCockpitResetMail(event, async () => hit ? hit.instance : null);
  });
  const guard = createRequestGuard({ db, clock });
  async function auditAuth(req, action, label, outcome, extra = {}) {
    await auditLog.safeRecord(req, {
      action,
      actor: { kind: "session", label },
      outcome,
      projectId: "cockpit",
      ...extra
    });
  }
  async function route(req) {
    guard.assertSameOrigin(req);
    if (schemaReady) await schemaReady;
    await accountReady;
    const action = req.action;
    const b = req.body;
    const authResult = await handleAuthRoutes(action, {
      req,
      b,
      authFacade: deps.auth,
      bootstrap: deps.bootstrap,
      sql: deps.sql,
      db,
      clock,
      catalog,
      dashboard,
      authenticate,
      subjectFor,
      limit: guard,
      auditAuth,
      sessionCookie
    });
    if (authResult) return authResult;
    const shellPolicy = SHELL_ACTION_ACCESS[action];
    if (shellPolicy) {
      const shellActionPolicy = toPolicy(shellPolicy);
      const shellAudit = auditModeOf(shellActionPolicy);
      const auth2 = shellPolicy.level === "public" ? null : await authenticate(req);
      const subject2 = await subjectFor(auth2);
      const decision2 = enforceAccess(shellActionPolicy, subject2, { ip: clientIp(req) ?? void 0, at: clock.now() });
      const fallbackLabel = str(b.email).trim().toLowerCase() || str(b.account).trim();
      const actor2 = auth2 ? actorFromAuth(auth2) : { kind: "anonymous", label: fallbackLabel || "anonymous" };
      const projectId = str(b.projectId) || "cockpit";
      if (!decision2.allow) {
        if (shellAudit !== "none" || shellPolicy.level === "authed" || shellPolicy.level === "manage") {
          await auditLog.safeRecord(req, {
            action,
            actor: actor2,
            outcome: "denied",
            status: decision2.status,
            permission: decision2.permission,
            reason: decision2.reason,
            projectId,
            targetId: auditTargetId(b)
          });
        }
        throw new HttpError(decision2.status ?? 403, decision2.reason ?? "无权限");
      }
      try {
        const accountResult = await handleAccountRoutes(action, {
          req,
          b,
          sql: deps.sql,
          auth: deps.auth,
          db,
          catalog,
          source: dashboard,
          clock,
          requirePerm,
          requireSession,
          listTokens: listAiTokenRecords,
          limit: guard
        });
        if (accountResult) {
          if (shellAudit !== "none") {
            await auditLog.safeRecord(req, {
              action,
              actor: actor2,
              outcome: accountResult.status >= 400 ? "failed" : "success",
              status: accountResult.status,
              permission: shellPolicy.permission,
              projectId,
              targetId: auditTargetId(b)
            });
          }
          return accountResult;
        }
      } catch (error) {
        if (shellAudit !== "none") {
          await auditLog.safeRecord(req, {
            action,
            actor: actor2,
            outcome: "failed",
            status: errorStatus(error),
            permission: shellPolicy.permission,
            reason: errorMessage(error),
            projectId,
            targetId: auditTargetId(b)
          });
        }
        throw error;
      }
    }
    const projectAction = DASHBOARD_ACTIONS[action];
    if (!projectAction) throw new HttpError(404, `未知动作：${action || "(空)"}`);
    const resolved = resolveProjectPolicy(action, projectAction.level, b);
    const { policy, auditAction, targetArgs } = resolved;
    if (policy.transport === "public") {
      const out = await projectAction.run(scopedService(dashboard, null), b, { holder: "", headers: req.headers, query: req.query, catalog });
      const headers = action === "help" || action === "help.atoms" ? { "cache-control": "public, max-age=15, stale-while-revalidate=60" } : void 0;
      if (isTextOut(out)) return { status: 200, body: out.body, text: true, ...headers ? { headers } : {} };
      return { status: 200, body: out, ...headers ? { headers } : {} };
    }
    if (policy.transport === "credential") {
      const projectId = (req.headers["x-project-id"] ?? "").trim();
      const subject2 = projectId ? { id: `project:${projectId}`, kind: "project", roles: [], permissions: [] } : null;
      const decision2 = enforceAccess(policy, subject2, { ip: clientIp(req) ?? void 0, at: clock.now() });
      if (!decision2.allow) {
        if (auditModeOf(policy) !== "none") {
          await auditLog.safeRecord(req, { action: auditAction, actor: { kind: "project", label: projectId || "project" }, outcome: "denied", status: decision2.status, reason: decision2.reason });
        }
        throw new HttpError(decision2.status ?? 403, decision2.reason ?? "无权限");
      }
      return idem(req, `project:${projectId}`, async () => {
        try {
          const out = await projectAction.run(scopedService(dashboard, { actorId: projectId, global: true, memberships: {} }), b, {
            holder: "project",
            headers: req.headers,
            query: req.query,
            projectId,
            catalog,
            viewer: { actorId: projectId, global: true, memberships: {} }
          });
          if (auditModeOf(policy) !== "none") {
            await auditLog.safeRecord(req, { action: auditAction, actor: { kind: "project", label: projectId }, outcome: "success", status: 200, projectId, targetId: auditTargetId(targetArgs) });
          }
          return isTextOut(out) ? { status: 200, body: out.body, text: true } : { status: 200, body: out };
        } catch (error) {
          if (auditModeOf(policy) !== "none") {
            await auditLog.safeRecord(req, { action: auditAction, actor: { kind: "project", label: projectId }, outcome: "failed", status: errorStatus(error), projectId, reason: errorMessage(error) });
          }
          throw error;
        }
      });
    }
    const auth = await authenticate(req);
    const subject = await subjectFor(auth);
    const actor = auth ? actorFromAuth(auth) : { kind: "anonymous", label: "anonymous" };
    if (auth?.kind === "token" && auth.tokenScope === "read" && auditModeOf(policy) === "write") {
      await auditLog.safeRecord(req, {
        action: auditAction,
        actor,
        outcome: "denied",
        status: 403,
        permission: policy.permission,
        reason: "只读令牌不能执行写操作",
        projectId: extractAuditProjectId(targetArgs)
      });
      throw new HttpError(403, "该令牌是只读的，不能执行写操作");
    }
    const decision = enforceAccess(policy, subject);
    const policyTag = policyRevision({ [action]: policy });
    const metaOf = () => ({ policy: policyTag, ...action === "rpc" ? { method: str(b.method) } : {} });
    if (resolved.missingPolicy) {
      await auditLog.safeRecord(req, { action: auditAction, actor, outcome: "denied", status: 403, permission: null, reason: "动作缺少访问策略", projectId: extractAuditProjectId(targetArgs) });
      throw new HttpError(403, `动作缺少访问策略：${action}`);
    }
    if (!decision.allow) {
      await auditLog.safeRecord(req, {
        action: auditAction,
        actor,
        outcome: "denied",
        status: decision.status,
        permission: decision.permission,
        reason: decision.reason,
        projectId: extractAuditProjectId(targetArgs),
        targetId: auditTargetId(targetArgs),
        metadata: metaOf()
      });
      throw new HttpError(decision.status ?? 403, decision.reason ?? "无权限");
    }
    const viewer = await viewerFor(auth, subject);
    const idemScope = action === "rpc" ? `actor:${actor.label}:rpc:${str(b.method)}` : `actor:${actor.label}`;
    return idem(req, idemScope, async () => {
      try {
        const out = await projectAction.run(scopedService(dashboard, viewer), b, {
          holder: auth?.label ?? "",
          headers: req.headers,
          query: req.query,
          catalog,
          viewer
        });
        if (auditModeOf(policy) !== "none") {
          await auditLog.safeRecord(req, {
            action: auditAction,
            actor,
            outcome: "success",
            status: 200,
            permission: decision.permission,
            projectId: extractAuditProjectId(targetArgs, out),
            targetId: auditTargetId(targetArgs),
            metadata: metaOf()
          });
        }
        return isTextOut(out) ? { status: 200, body: out.body, text: true } : { status: 200, body: out };
      } catch (error) {
        if (auditModeOf(policy) !== "none") {
          await auditLog.safeRecord(req, {
            action: auditAction,
            actor,
            outcome: "failed",
            status: errorStatus(error),
            permission: decision.permission,
            reason: errorMessage(error),
            projectId: extractAuditProjectId(targetArgs),
            targetId: auditTargetId(targetArgs),
            metadata: metaOf()
          });
        }
        throw error;
      }
    });
  }
  return async function handle(req) {
    const requestId = auditLog.requestIdFor(req);
    try {
      const result = await route(req);
      return { ...result, headers: { ...result.headers ?? {}, "x-request-id": requestId } };
    } catch (error) {
      if (error instanceof HttpError) return { status: error.status, body: { error: error.message }, headers: { "x-request-id": requestId } };
      const status = error.status;
      return {
        status: typeof status === "number" ? status : error instanceof Error ? 400 : 500,
        body: { error: error instanceof Error ? error.message : String(error) },
        headers: { "x-request-id": requestId }
      };
    }
  };
}
const apiRegistry = [];
const require$2 = createRequire(import.meta.url);
const { DatabaseSync: DatabaseSync$1 } = require$2("node:sqlite");
function createSqliteKeyValue(file) {
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  const db = new DatabaseSync$1(file);
  db.exec("CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  return {
    async get(key) {
      const row = db.prepare("SELECT value FROM hs_kv WHERE key = ?").get(key);
      return row?.value ?? null;
    },
    async getMany(keys) {
      const out = /* @__PURE__ */ new Map();
      const stmt = db.prepare("SELECT value FROM hs_kv WHERE key = ?");
      for (const key of keys) {
        const row = stmt.get(key);
        out.set(key, row?.value ?? null);
      }
      return out;
    },
    set(key, value) {
      db.prepare("INSERT INTO hs_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, value);
    },
    delete(key) {
      db.prepare("DELETE FROM hs_kv WHERE key = ?").run(key);
    },
    async listKeys() {
      return db.prepare("SELECT key FROM hs_kv").all().map((r) => r.key);
    },
    close() {
      db.close();
    }
  };
}
const require$1 = createRequire(import.meta.url);
const { DatabaseSync } = require$1("node:sqlite");
function createSqliteStore(deps) {
  const db = deps.database ?? new DatabaseSync(deps.file ?? ":memory:");
  let txDepth = 0;
  const store = {
    async exec(text2, params = []) {
      const stmt = db.prepare(text2);
      const upper = text2.trim().slice(0, 6).toUpperCase();
      if (upper.startsWith("SELECT") || upper.startsWith("PRAGMA") || /\bRETURNING\b/i.test(text2)) {
        return stmt.all(...params);
      }
      stmt.run(...params);
      return [];
    },
    async batch(statements) {
      for (const s of statements) await store.exec(s.text, s.params ?? []);
    },
    async transaction(work) {
      if (txDepth > 0) return work(store);
      db.exec("BEGIN IMMEDIATE");
      txDepth += 1;
      try {
        const result = await work(store);
        db.exec("COMMIT");
        return result;
      } catch (error) {
        try {
          db.exec("ROLLBACK");
        } catch {
        }
        throw error;
      } finally {
        txDepth -= 1;
      }
    }
  };
  return store;
}
function keyPart(id) {
  return id.replace(/[^A-Za-z0-9_-]/g, "-");
}
class HotboxDataSource {
  db;
  prefix;
  constructor(db, collection) {
    this.db = db;
    this.prefix = `hs_${collection}_`;
  }
  key(id) {
    return this.prefix + keyPart(id);
  }
  async get(id) {
    const raw = await this.db.get(this.key(id));
    if (raw == null) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }
  /** KV 无服务端索引：所有查询共用一次批量读取，随后在适配器内按内核语义等价求值。 */
  async loadAll() {
    const allKeys = await this.db.listKeys();
    const keys = allKeys.filter((key) => key.startsWith(this.prefix));
    const rows = [];
    let entries;
    if (this.db.getMany) {
      const map = await this.db.getMany(keys);
      entries = keys.map((key) => [key, map.get(key) ?? null]);
    } else {
      entries = [];
      for (let i = 0; i < keys.length; i += 20) {
        const chunk = keys.slice(i, i + 20);
        const values = await Promise.all(chunk.map((key) => this.db.get(key)));
        chunk.forEach((key, j) => entries.push([key, values[j] ?? null]));
      }
    }
    for (const [, raw] of entries) {
      if (raw == null) continue;
      try {
        rows.push(JSON.parse(raw));
      } catch {
      }
    }
    return rows;
  }
  async list(query = {}) {
    let arr = await this.loadAll();
    if (query.where) {
      const where = query.where;
      arr = arr.filter(
        (r) => Object.entries(where).every(([k, v]) => r[k] === v)
      );
    }
    if (query.orderBy) {
      const { field, direction } = query.orderBy;
      arr = [...arr].sort((a, b) => {
        const cmp = compareValues(
          a[field],
          b[field]
        );
        return direction === "desc" ? -cmp : cmp;
      });
    }
    const limit = query.limit ?? arr.length;
    if (query.cursor != null) {
      const { rows: page, nextCursor } = paginateCursor(arr, (r) => String(r.id), query.cursor, limit);
      return { rows: page, nextCursor };
    }
    return { rows: paginateOffset(arr, query.offset ?? 0, limit) };
  }
  async select(spec = {}) {
    return runQueryInMemory(await this.loadAll(), spec);
  }
  async selectGrouped(spec) {
    return runGroupedQueryInMemory(await this.loadAll(), spec);
  }
  async selectKeys(spec = {}) {
    return runKeyQueryInMemory(await this.loadAll(), spec);
  }
  async aggregate(spec) {
    return runAggregateInMemory(await this.loadAll(), spec);
  }
  async save(entity) {
    this.db.set(this.key(entity.id), JSON.stringify(entity));
  }
  async remove(id) {
    this.db.delete(this.key(id));
  }
  async transaction(work) {
    return work(this);
  }
}
function toArg(value) {
  if (value === null || value === void 0) return { type: "null" };
  if (typeof value === "boolean") return { type: "integer", value: value ? "1" : "0" };
  if (typeof value === "number") {
    return Number.isInteger(value) ? { type: "integer", value: String(value) } : { type: "float", value: String(value) };
  }
  if (typeof value === "string") return { type: "text", value };
  if (value instanceof Date) return { type: "text", value: value.toISOString() };
  if (value instanceof Uint8Array) return { type: "blob", value: Buffer.from(value).toString("base64") };
  return { type: "text", value: JSON.stringify(value) };
}
function fromCell(cell) {
  if (cell == null) return null;
  const value = cell.value;
  switch (cell.type) {
    case "null":
      return null;
    case "integer":
      return value == null ? null : Number.parseInt(value, 10);
    case "float":
      return value == null ? null : Number.parseFloat(value);
    case "blob":
      return value == null ? null : Buffer.from(value, "base64");
    default:
      return value ?? null;
  }
}
function toObjects(result) {
  const cols = result?.cols?.map((c) => c.name) ?? [];
  return (result?.rows ?? []).map(
    (cells) => Object.fromEntries(cells.map((cell, i) => [cols[i] ?? `c${i}`, fromCell(cell)]))
  );
}
function createTursoSql(deps) {
  const base = deps.url.replace(/^libsql:\/\//, "https://").replace(/\/$/, "");
  const http = deps.fetch ?? fetch;
  return async (sql, params = []) => {
    const res = await http(`${base}/v2/pipeline`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          { type: "execute", stmt: { sql, args: params.map(toArg), want_rows: true } },
          { type: "close" }
        ]
      })
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    const first = json.results?.[0];
    if (!first || first.type !== "ok") throw new Error("Turso 执行失败");
    return toObjects(first.response?.result);
  };
}
function createTursoSqlBatch(deps) {
  const base = deps.url.replace(/^libsql:\/\//, "https://").replace(/\/$/, "");
  const http = deps.fetch ?? fetch;
  return async (statements) => {
    if (!statements.length) return;
    const res = await http(`${base}/v2/pipeline`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({
        requests: [
          ...statements.map((s) => ({
            type: "execute",
            stmt: { sql: s.text, args: (s.params ?? []).map(toArg), want_rows: false }
          })),
          { type: "close" }
        ]
      })
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    const failed = (json.results ?? []).find((r) => r.type !== "ok" && r.type !== "close");
    if (failed) throw new Error("Turso 批量执行失败");
  };
}
async function startTursoTransaction(deps) {
  const base = deps.url.replace(/^libsql:\/\//, "https://").replace(/\/$/, "");
  const http = deps.fetch ?? fetch;
  let endpoint = `${base}/v2/pipeline`;
  let baton = "";
  let finished = false;
  let queue = Promise.resolve();
  const request = async (requests, hasClose = false) => {
    const res = await http(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${deps.token}` },
      body: JSON.stringify({ ...baton ? { baton } : {}, requests })
    });
    if (!res.ok) throw new Error(`Turso HTTP ${res.status}`);
    const json = await res.json();
    if (json.base_url) endpoint = `${json.base_url.replace(/\/$/, "")}/v2/pipeline`;
    if (json.baton) baton = json.baton;
    const results = json.results ?? [];
    const failed = results.find((r) => r.type !== "ok" && r.type !== "close");
    if (failed) throw new Error("Turso 事务执行失败");
    if (hasClose) finished = true;
    return results;
  };
  await request([{ type: "execute", stmt: { sql: "BEGIN", args: [], want_rows: false } }]);
  const serial = (sql, params = []) => {
    const run = queue.then(async () => {
      if (finished) throw new Error("Turso 事务已结束");
      const results = await request([
        { type: "execute", stmt: { sql, args: params.map(toArg), want_rows: true } }
      ]);
      return toObjects(results[0]?.response?.result);
    });
    queue = run.then(() => void 0, () => void 0);
    return run;
  };
  return {
    exec: serial,
    async finish(commit) {
      if (finished) return;
      await queue;
      await request([
        { type: "execute", stmt: { sql: commit ? "COMMIT" : "ROLLBACK", args: [], want_rows: false } },
        { type: "close" }
      ], true);
    }
  };
}
function createTursoKeyValue(deps) {
  const sql = createTursoSql(deps);
  let queue = deps.assumeReady ? Promise.resolve() : sql("CREATE TABLE IF NOT EXISTS hs_kv (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  const enqueue = (text2, params) => {
    queue = queue.then(() => sql(text2, params), () => sql(text2, params));
  };
  const flush = async () => {
    await queue;
  };
  return {
    async get(key) {
      await flush();
      const rows = await sql("SELECT value FROM hs_kv WHERE key = ?", [key]);
      const value = rows[0]?.value;
      return typeof value === "string" ? value : null;
    },
    async getMany(keys) {
      await flush();
      const out = /* @__PURE__ */ new Map();
      for (let i = 0; i < keys.length; i += 80) {
        const chunk = keys.slice(i, i + 80);
        if (!chunk.length) continue;
        const placeholders = chunk.map(() => "?").join(",");
        const rows = await sql(`SELECT key, value FROM hs_kv WHERE key IN (${placeholders})`, chunk);
        for (const row of rows) {
          const value = row.value;
          out.set(String(row.key), typeof value === "string" ? value : null);
        }
      }
      return out;
    },
    set(key, value) {
      enqueue(
        "INSERT INTO hs_kv (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, value]
      );
    },
    delete(key) {
      enqueue("DELETE FROM hs_kv WHERE key = ?", [key]);
    },
    async listKeys() {
      await flush();
      const rows = await sql("SELECT key FROM hs_kv");
      return rows.map((r) => String(r.key)).filter(Boolean);
    },
    flush
  };
}
function createTursoStore(deps) {
  const sql = createTursoSql(deps);
  const batch = createTursoSqlBatch(deps);
  const store = {
    async exec(text2, params = []) {
      return sql(text2, params);
    },
    batch,
    async transaction(work) {
      const tx = await startTursoTransaction(deps);
      const txStore = {
        exec: (text2, params) => tx.exec(text2, params),
        batch: async (statements) => {
          for (const s of statements) await tx.exec(s.text, s.params ?? []);
        },
        transaction: (nested) => nested(txStore)
      };
      try {
        const result = await work(txStore);
        await tx.finish(true);
        return result;
      } catch (error) {
        try {
          await tx.finish(false);
        } catch {
        }
        throw error;
      }
    }
  };
  return store;
}
const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: text("email_verified").notNull(),
  image: text("image"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
  role: text("role"),
  banned: integer("banned"),
  banReason: text("ban_reason"),
  banExpires: text("ban_expires"),
  username: text("username"),
  displayUsername: text("display_username"),
  mustChangePassword: integer("must_change_password"),
  // twoFactor 插件扩展列（false = 未开启两步验证）
  twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" })
});
const twoFactorTable = sqliteTable("two_factor", {
  id: text("id").primaryKey(),
  secret: text("secret").notNull(),
  backupCodes: text("backup_codes").notNull(),
  userId: text("user_id").notNull(),
  verified: integer("verified"),
  failedVerificationCount: integer("failed_verification_count"),
  lockedUntil: text("locked_until")
});
const session = sqliteTable("session", {
  id: text("id").primaryKey(),
  expiresAt: text("expires_at").notNull(),
  token: text("token").notNull().unique(),
  createdAt: text("created_at"),
  updatedAt: text("updated_at"),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  userId: text("user_id").notNull(),
  impersonatedBy: text("impersonated_by")
});
const account = sqliteTable("account", {
  id: text("id").primaryKey(),
  accountId: text("account_id").notNull(),
  providerId: text("provider_id").notNull(),
  userId: text("user_id").notNull(),
  accessToken: text("access_token"),
  refreshToken: text("refresh_token"),
  idToken: text("id_token"),
  accessTokenExpiresAt: text("access_token_expires_at"),
  refreshTokenExpiresAt: text("refresh_token_expires_at"),
  scope: text("scope"),
  password: text("password"),
  createdAt: text("created_at"),
  updatedAt: text("updated_at")
});
const verification = sqliteTable("verification", {
  id: text("id").primaryKey(),
  identifier: text("identifier").notNull(),
  value: text("value").notNull(),
  expiresAt: text("expires_at").notNull(),
  createdAt: text("created_at"),
  updatedAt: text("updated_at")
});
const DDL = [
  `CREATE TABLE IF NOT EXISTS user (id TEXT PRIMARY KEY, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, email_verified TEXT NOT NULL DEFAULT '0', image TEXT, created_at TEXT, updated_at TEXT, role TEXT, banned INTEGER, ban_reason TEXT, ban_expires TEXT, username TEXT, display_username TEXT, must_change_password INTEGER DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS session (id TEXT PRIMARY KEY, expires_at TEXT NOT NULL, token TEXT NOT NULL UNIQUE, created_at TEXT, updated_at TEXT, ip_address TEXT, user_agent TEXT, user_id TEXT NOT NULL, impersonated_by TEXT)`,
  `CREATE TABLE IF NOT EXISTS account (id TEXT PRIMARY KEY, account_id TEXT NOT NULL, provider_id TEXT NOT NULL, user_id TEXT NOT NULL, access_token TEXT, refresh_token TEXT, id_token TEXT, access_token_expires_at TEXT, refresh_token_expires_at TEXT, scope TEXT, password TEXT, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS verification (id TEXT PRIMARY KEY, identifier TEXT NOT NULL, value TEXT NOT NULL, expires_at TEXT NOT NULL, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS two_factor (id TEXT PRIMARY KEY, secret TEXT NOT NULL, backup_codes TEXT NOT NULL, user_id TEXT NOT NULL, verified INTEGER, failed_verification_count INTEGER, locked_until TEXT)`
];
const TWO_FACTOR_COOKIE = "better-auth.two_factor";
function parseSetCookie(header2) {
  const [pair = "", ...attrs] = header2.split(";").map((part) => part.trim());
  const eq = pair.indexOf("=");
  if (eq <= 0) return null;
  const name = pair.slice(0, eq);
  let value = pair.slice(eq + 1);
  try {
    value = decodeURIComponent(value);
  } catch {
  }
  let maxAge;
  for (const attr of attrs) {
    const [k, v] = attr.split("=").map((part) => part.trim());
    if ((k ?? "").toLowerCase() === "max-age") {
      const n = Number(v);
      if (Number.isFinite(n)) maxAge = n * 1e3;
    }
  }
  return { name, value, options: { path: "/", httpOnly: true, sameSite: "Lax", secure: true, maxAge } };
}
function sessionCookiesOf(headers) {
  return headers.getSetCookie().map(parseSetCookie).filter((c) => Boolean(c));
}
function translateAuthError(error, fallback) {
  const body = error?.body;
  const code = String(body?.code ?? "");
  const map = {
    INVALID_CODE: "验证码不正确",
    INVALID_BACKUP_CODE: "备份码不正确或已使用过",
    INVALID_TWO_FACTOR_COOKIE: "验证已过期，请返回登录页重新输入账号密码",
    TOTP_NOT_ENABLED: "该账号尚未开启两步验证",
    TOTP_ALREADY_ENABLED: "该账号已开启两步验证，不能重复开启",
    TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE: "尝试次数过多，请返回登录页重新登录",
    ACCOUNT_TEMPORARILY_LOCKED: "尝试次数过多，账号已临时锁定，请稍后再试",
    INVALID_PASSWORD: "密码不正确",
    TWO_FACTOR_NOT_ENABLED: "该账号未开启两步验证"
  };
  if (map[code]) return new Error(map[code]);
  const msg = error instanceof Error ? error.message : String(error);
  return new Error(`${fallback}${msg ? `：${msg}` : ""}`);
}
const AUTH_COOKIE = "better-auth.session_token";
function createBetterAuthFacade(opts) {
  const client = opts.url && opts.authToken ? createClient({ url: opts.url, authToken: opts.authToken }) : createClient({ url: `file:${opts.fallbackFile}` });
  const db = drizzle(client);
  const auth = betterAuth({
    baseURL: opts.baseURL,
    trustedOrigins: opts.trustedOrigins,
    database: drizzleAdapter(db, { provider: "sqlite", schema: { user, session, account, verification, twoFactor: twoFactorTable } }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      resetPasswordTokenExpiresIn: 1800,
      // 重置密码成功后吊销该用户全部会话（旧设备立即失效）
      revokeSessionsOnPasswordReset: true,
      onPasswordReset: async ({ user: u }) => {
        await emit("password.reset.completed", u.email);
      },
      ...opts.onPasswordResetRequested ? {
        sendResetPassword: async ({ user: user2, token }) => {
          await emit("password.reset.requested", user2.email);
          const event = {
            email: user2.email,
            name: user2.name ?? void 0,
            token,
            origin: originContext.getStore()?.origin
          };
          await opts.onPasswordResetRequested(event);
        }
      } : {}
    },
    plugins: [admin(), username(), twoFactor()]
  });
  async function ensureTables() {
    for (const sql of DDL) await client.execute(sql);
    for (const sql of [`ALTER TABLE user ADD COLUMN username TEXT`, `ALTER TABLE user ADD COLUMN display_username TEXT`, `ALTER TABLE user ADD COLUMN must_change_password INTEGER DEFAULT 0`, `ALTER TABLE user ADD COLUMN two_factor_enabled INTEGER`]) {
      await client.execute(sql).catch(() => {
      });
    }
  }
  void ensureTables().catch((e) => console.error("✗ 认证表初始化失败：", e));
  const adminHeaders = (adminCookie) => new Headers({ cookie: adminCookie });
  function sessionTokenOf(setCookies) {
    const hit = setCookies.find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    if (!hit) return "";
    const raw = hit.slice(AUTH_COOKIE.length + 1).split(";")[0] ?? "";
    try {
      return decodeURIComponent(raw);
    } catch {
      return raw;
    }
  }
  async function sessionExpiresAt(token) {
    const sess = await auth.api.getSession({ headers: new Headers({ cookie: `${AUTH_COOKIE}=${encodeURIComponent(token)}` }) }).catch(() => null);
    const raw = sess?.session?.expiresAt;
    const parsed = raw ? Date.parse(String(raw)) : NaN;
    return Number.isFinite(parsed) ? parsed : Date.now() + 7 * 24 * 60 * 60 * 1e3;
  }
  async function emit(action, label) {
    try {
      await opts.onAudit?.(action, label);
    } catch {
    }
  }
  async function revokeUserSessions(userId) {
    await client.execute({ sql: "DELETE FROM session WHERE user_id = ?", args: [userId] });
  }
  function safeUsername(raw) {
    let u = raw.toLowerCase().replace(/[^a-z0-9_]/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "");
    if (!u) u = "user";
    if (!/^[a-z]/.test(u)) u = `u_${u}`;
    return u.slice(0, 24);
  }
  function splitAccount(account2) {
    const name = account2.trim();
    if (name.includes("@")) return { email: name.toLowerCase(), username: safeUsername(name.split("@")[0]) };
    return { email: `${name.toLowerCase()}@users.local`, username: safeUsername(name) };
  }
  const signInFails = /* @__PURE__ */ new Map();
  const originContext = new AsyncLocalStorage();
  return {
    async hasUsers() {
      const r = await client.execute("SELECT COUNT(*) AS c FROM user");
      return Number(r.rows[0]?.c ?? 0) > 0;
    },
    async initAdmin(account2, password, boundEmail) {
      if (await this.hasUsers()) throw new Error("已存在账户，禁止重复初始化");
      const { email: derivedEmail, username: username2 } = splitAccount(account2);
      const email = boundEmail?.trim().toLowerCase() || derivedEmail;
      const res = await auth.api.signUpEmail({
        body: { email, password, name: username2, username: username2 }
      });
      if (!res?.user?.id) throw new Error("初始化失败：注册未返回用户");
      await client.execute({ sql: `UPDATE user SET role = 'admin' WHERE email = ?`, args: [email] });
    },
    async login(account2, password) {
      const res = account2.includes("@") ? await auth.api.signInEmail({ body: { email: account2.trim().toLowerCase(), password }, returnHeaders: true }) : await auth.api.signInUsername({ body: { username: account2.trim(), password }, returnHeaders: true });
      const setCookies = res.headers?.getSetCookie?.() ?? [];
      if (res.response?.twoFactorRedirect) {
        const challenge = setCookies.map(parseSetCookie).find((c) => Boolean(c && c.name === TWO_FACTOR_COOKIE && c.value));
        if (!challenge) throw new Error("登录失败：两步验证挑战未签发");
        return { status: "twoFactorRequired", challengeCookies: [challenge] };
      }
      const token = sessionTokenOf(setCookies);
      if (!token) throw new Error("登录失败：未取得会话");
      return { status: "ok", token, expiresAt: await sessionExpiresAt(token) };
    },
    async resolveSession(cookie) {
      if (!cookie) return null;
      const sess = await auth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null);
      if (!sess?.user) return null;
      const u = sess.user;
      const extra = await client.execute({ sql: "SELECT username, role, must_change_password, two_factor_enabled FROM user WHERE id = ?", args: [sess.user.id] }).catch(() => null);
      const row = extra?.rows?.[0];
      return {
        userId: sess.user.id,
        email: sess.user.email,
        username: String(row?.username ?? u.username ?? "") || void 0,
        role: String(row?.role ?? sess.user.role ?? "user"),
        mustChangePassword: Number(row?.must_change_password ?? 0) === 1,
        twoFactorEnabled: Number(row?.two_factor_enabled ?? 0) === 1
      };
    },
    async logout(token) {
      await auth.api.signOut({ headers: new Headers({ cookie: `${AUTH_COOKIE}=${token}` }) });
    },
    async listUsers(adminCookie) {
      if (!adminCookie) {
        const r2 = await client.execute("SELECT id, name, email, username, role, banned, ban_reason, must_change_password FROM user ORDER BY created_at DESC LIMIT 200");
        return r2.rows.map((x) => ({
          id: String(x.id ?? ""),
          account: String(x.username ?? x.email ?? ""),
          email: String(x.email ?? ""),
          name: String(x.name ?? ""),
          role: String(x.role ?? "user"),
          banned: Number(x.banned ?? 0) === 1,
          pending: Number(x.banned ?? 0) === 1 && String(x.ban_reason ?? "") === "pending",
          mustChangePassword: Number(x.must_change_password ?? 0) === 1
        }));
      }
      const r = await auth.api.listUsers({ query: { limit: 100 }, headers: adminHeaders(adminCookie) });
      const db2 = await client.execute("SELECT id, username, role, banned, ban_reason, must_change_password FROM user");
      const byId = new Map(db2.rows.map((x) => [String(x.id ?? ""), x]));
      return (r.users ?? []).map((u) => {
        const row = byId.get(u.id);
        const banned = row ? Number(row.banned ?? 0) === 1 : Boolean(u.banned);
        return {
          id: u.id,
          account: String(row?.username ?? u.email),
          email: u.email,
          name: u.name,
          role: String(row?.role ?? u.role ?? "user"),
          banned,
          pending: banned && String(row?.ban_reason ?? "") === "pending",
          mustChangePassword: Number(row?.must_change_password ?? 0) === 1
        };
      });
    },
    async createUser(adminCookie, input) {
      const { email, username: username2 } = splitAccount(input.account);
      let res;
      try {
        res = await auth.api.signUpEmail({ body: { email, password: input.password, name: input.name || username2, username: username2 } });
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (!/username/i.test(msg)) throw e;
        const alt = `${username2}_${Math.random().toString(36).slice(2, 6)}`;
        res = await auth.api.signUpEmail({ body: { email, password: input.password, name: input.name || alt, username: alt } });
      }
      if (!res?.user?.id) throw new Error("创建账户失败");
    },
    async setUserPassword(adminCookie, userId, password) {
      await auth.api.setUserPassword({ body: { userId, newPassword: password }, headers: adminHeaders(adminCookie) });
      await revokeUserSessions(userId);
    },
    async setBanned(adminCookie, userId, banned) {
      if (banned) {
        await auth.api.banUser({ body: { userId }, headers: adminHeaders(adminCookie) });
        await revokeUserSessions(userId);
      } else {
        await auth.api.unbanUser({ body: { userId }, headers: adminHeaders(adminCookie) });
      }
    },
    accountControl: {
      async setUserRole(_adminCookie, userId, role) {
        await client.execute({ sql: "UPDATE user SET role = ? WHERE id = ?", args: [role, userId] });
      },
      async setPending(userId, pending) {
        if (pending) await client.execute({ sql: `UPDATE user SET banned = 1, ban_reason = 'pending' WHERE id = ?`, args: [userId] });
        else await client.execute({ sql: `UPDATE user SET banned = 0, ban_reason = NULL WHERE id = ?`, args: [userId] });
      },
      async revokeUserSessions(userId) {
        await revokeUserSessions(userId);
      }
    },
    selfService: {
      async requestPasswordReset(email, origin) {
        await originContext.run({ origin }, async () => {
          await auth.api.requestPasswordReset({ body: { email: email.toLowerCase() } });
        });
      },
      async resetPassword(token, newPassword) {
        await originContext.run({}, async () => {
          await auth.api.resetPassword({ body: { token, newPassword } });
        });
      },
      async changePassword(cookie, oldPassword, newPassword) {
        await auth.api.changePassword({
          body: { currentPassword: oldPassword, newPassword, revokeOtherSessions: true },
          headers: new Headers({ cookie })
        });
        const sess = await auth.api.getSession({ headers: new Headers({ cookie }) }).catch(() => null);
        const userId = String(sess?.user?.id ?? "");
        if (userId) await client.execute({ sql: "UPDATE user SET must_change_password = 0 WHERE id = ?", args: [userId] }).catch(() => {
        });
        await emit("password.changed", String(sess?.user?.username ?? sess?.user?.email ?? "unknown"));
      },
      async listMySessions(cookie) {
        const headers = new Headers({ cookie });
        const [res, cur] = await Promise.all([
          auth.api.listSessions({ headers }),
          auth.api.getSession({ headers }).catch(() => null)
        ]);
        const curId = String(cur?.session?.id ?? "");
        return (res ?? []).map((x) => ({
          id: String(x.id ?? ""),
          createdAt: x.createdAt ? String(x.createdAt) : void 0,
          expiresAt: x.expiresAt ? String(x.expiresAt) : void 0,
          ipAddress: x.ipAddress ? String(x.ipAddress) : void 0,
          userAgent: x.userAgent ? String(x.userAgent) : void 0,
          current: curId !== "" && String(x.id ?? "") === curId
        }));
      },
      async revokeOtherSessions(cookie) {
        await auth.api.revokeOtherSessions({ headers: new Headers({ cookie }) });
      }
    },
    mfa: {
      async verifyLogin(cookie, code) {
        const trimmed = code.trim();
        const headers = new Headers({ cookie });
        let res;
        try {
          res = /^\d{6}$/.test(trimmed) ? await auth.api.verifyTOTP({ body: { code: trimmed }, headers, returnHeaders: true }) : await auth.api.verifyBackupCode({ body: { code: trimmed }, headers, returnHeaders: true });
        } catch (error) {
          throw translateAuthError(error, "两步验证失败");
        }
        const token = sessionTokenOf(res.headers.getSetCookie());
        if (!token) throw new Error("两步验证失败：未取得会话");
        return { token, expiresAt: await sessionExpiresAt(token) };
      },
      async enableTwoFactor(cookie, password) {
        try {
          const out = await auth.api.enableTwoFactor({ body: { password }, headers: new Headers({ cookie }) });
          if (out.method !== "totp") throw new Error("仅支持验证器 App（TOTP）方式");
          return { totpURI: out.totpURI, backupCodes: out.backupCodes };
        } catch (error) {
          throw translateAuthError(error, "开启两步验证失败");
        }
      },
      async confirmEnableTwoFactor(cookie, code) {
        try {
          const res = await auth.api.verifyTOTP({ body: { code: code.trim() }, headers: new Headers({ cookie }), returnHeaders: true });
          return sessionCookiesOf(res.headers);
        } catch (error) {
          throw translateAuthError(error, "确认开启失败");
        }
      },
      async disableTwoFactor(cookie, password) {
        try {
          const res = await auth.api.disableTwoFactor({ body: { password }, headers: new Headers({ cookie }), returnHeaders: true });
          return sessionCookiesOf(res.headers);
        } catch (error) {
          throw translateAuthError(error, "关闭两步验证失败");
        }
      }
    },
    handler: async (req) => originContext.run({ origin: deriveRequestOrigin(req.headers) }, async () => {
      const isChangePassword = req.method === "POST" && new URL(req.url).pathname.endsWith("/change-password");
      let label = "";
      let userId = "";
      if (isChangePassword) {
        const sess = await auth.api.getSession({ headers: req.headers }).catch(() => null);
        const u = sess?.user;
        label = u?.username || u?.email || "";
        userId = u?.id || "";
      }
      const pathname = new URL(req.url).pathname;
      const isSignIn = req.method === "POST" && (pathname.endsWith("/sign-in/email") || pathname.endsWith("/sign-in/username"));
      let lockKey = "";
      if (isSignIn) {
        const raw = await req.clone().text();
        let ident = "";
        try {
          const j = JSON.parse(raw);
          ident = String(j.email ?? j.username ?? "").toLowerCase();
        } catch {
        }
        const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0]?.trim() || "local";
        lockKey = `${ident}|${ip}`;
        const now = Date.now();
        const rec = signInFails.get(lockKey);
        if (rec && rec.until > now) {
          return new Response(JSON.stringify({ message: "登录失败次数过多，请 15 分钟后再试" }), { status: 429, headers: { "content-type": "application/json" } });
        }
        const res0 = await auth.handler(req);
        if (!res0.ok) {
          const n = (rec?.n ?? 0) + 1;
          if (n >= 5) signInFails.set(lockKey, { n, until: now + 15 * 60 * 1e3 });
          else signInFails.set(lockKey, { n, until: 0 });
        } else {
          signInFails.delete(lockKey);
        }
        return res0;
      }
      const res = await auth.handler(req);
      if (isChangePassword && res.ok) {
        if (userId) await client.execute({ sql: "UPDATE user SET must_change_password = 0 WHERE id = ?", args: [userId] }).catch(() => {
        });
        await emit("password.changed", label || "unknown");
      }
      return res;
    })
  };
}
function parseConfig(opts) {
  let token = opts.token.trim();
  let from = opts.from ?? "";
  let fromName = opts.fromName ?? "驾驶舱";
  if (token.startsWith("{")) {
    const j = JSON.parse(token);
    token = (j.token ?? "").trim();
    from = from || (j.from ?? "");
    fromName = opts.fromName ?? j.fromName ?? fromName;
  }
  if (token.startsWith("Zoho-enczapikey ")) token = token.slice("Zoho-enczapikey ".length).trim();
  if (!token) throw new Error("ZeptoMail 令牌为空");
  if (!from) throw new Error("ZeptoMail 发件地址为空（配置 MAIL_FROM 或凭据 JSON 的 from）");
  return { token, from, fromName };
}
function createZeptoMailSender(opts) {
  const cfg = parseConfig(opts);
  const endpoint = opts.endpoint ?? "https://api.zeptomail.com.cn/v1.1/email";
  const http = opts.fetch ?? fetch;
  return {
    async send(msg) {
      const res = await http(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Zoho-enczapikey ${cfg.token}` },
        body: JSON.stringify({
          from: { address: cfg.from, name: cfg.fromName },
          to: [{ email_address: { address: msg.to } }],
          subject: msg.subject,
          htmlbody: msg.html,
          ...msg.text ? { textbody: msg.text } : {}
        })
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        throw new Error(`邮件发送失败（${res.status}）：${body.slice(0, 160)}`);
      }
    }
  };
}
const adapterSpec = {
  capability: "mail",
  key: "zeptomail",
  name: "ZeptoMail",
  description: "事务邮件发送（ZeptoMail 国内区端点 api.zeptomail.com.cn）",
  fields: [
    { key: "token", label: "API 令牌", type: "secret", required: true, help: "ZeptoMail Send Mail Token，或登记成 JSON 的 {token, from, fromName} 整段" },
    { key: "from", label: "发件地址", type: "text", required: true, placeholder: "noreply@mail.example.com", help: "已在 ZeptoMail 验证过的发件域名地址" },
    { key: "fromName", label: "发件人名称", type: "text", required: false, defaultValue: "驾驶舱" }
  ],
  create(config) {
    return createZeptoMailSender({
      token: config.token ?? "",
      from: config.from ?? "",
      fromName: config.fromName || "驾驶舱"
    });
  }
};
const ADAPTER_SPECS = {
  "zeptomail": adapterSpec
};
const ADAPTER_DESCRIPTORS = [
  {
    "capability": "mail",
    "key": "zeptomail",
    "name": "ZeptoMail",
    "description": "事务邮件发送（ZeptoMail 国内区端点 api.zeptomail.com.cn）",
    "fields": [
      {
        "key": "token",
        "label": "API 令牌",
        "type": "secret",
        "required": true,
        "help": "ZeptoMail Send Mail Token，或登记成 JSON 的 {token, from, fromName} 整段"
      },
      {
        "key": "from",
        "label": "发件地址",
        "type": "text",
        "required": true,
        "placeholder": "noreply@mail.example.com",
        "help": "已在 ZeptoMail 验证过的发件域名地址"
      },
      {
        "key": "fromName",
        "label": "发件人名称",
        "type": "text",
        "required": false,
        "defaultValue": "驾驶舱"
      }
    ]
  }
];
const adapterCatalog = {
  descriptors: () => ADAPTER_DESCRIPTORS,
  has: (key) => Object.prototype.hasOwnProperty.call(ADAPTER_SPECS, key),
  capabilityOf: (key) => ADAPTER_SPECS[key]?.capability,
  create: (key, config) => {
    const spec = ADAPTER_SPECS[key];
    if (!spec) throw new Error(`未知适配器：${key}`);
    return spec.create(config);
  }
};
function readLocalEnv(file = "foundation/deploys/full-server/.local/env.local") {
  try {
    return Object.fromEntries(
      readFileSync(file, "utf8").split("\n").map((line) => line.trim()).filter((line) => line && !line.startsWith("#")).map((line) => {
        const at = line.indexOf("=");
        if (at <= 0) throw new Error(`env 行格式不对（缺 key=value）：${line.slice(0, 40)}`);
        return [line.slice(0, at), line.slice(at + 1)];
      })
    );
  } catch (error) {
    if (error instanceof Error && error.message.startsWith("env 行格式不对")) throw error;
    return {};
  }
}
function validateEnv(env) {
  const warnings = [];
  if (Boolean(env.tursoUrl) !== Boolean(env.tursoToken)) {
    throw new Error("Turso 配置不完整：TURSO_DATABASE_URL 与 TURSO_AUTH_TOKEN 必须同时提供（当前只配了一个）");
  }
  if (env.betterAuthUrl) {
    try {
      const u = new URL(env.betterAuthUrl);
      if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("协议必须是 http/https");
    } catch {
      throw new Error(`BETTER_AUTH_URL 不是合法地址：${env.betterAuthUrl}`);
    }
  } else {
    warnings.push("未显式配置 BETTER_AUTH_URL，将按本机端口推导；反代部署请显式设置");
  }
  return { warnings };
}
const DEV_ENTRY_PORT = 5173;
const FULL_SERVER_PORT = 18090;
const backendUrl = (port = FULL_SERVER_PORT) => `http://localhost:${port}`;
function makeEtag(body) {
  let h1 = 2166136261;
  let h2 = 16777619;
  for (let i = 0; i < body.length; i += 1) {
    const c = body.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
    h2 = Math.imul(h2 + c, 2246822507) >>> 0;
    h2 ^= h2 >>> 13;
  }
  return `W/"${body.length.toString(36)}-${h1.toString(16)}${(h2 >>> 0).toString(16)}"`;
}
function etagMatches(ifNoneMatch, etag) {
  if (!ifNoneMatch) return false;
  const target = etag.replace(/^W\//, "");
  return ifNoneMatch.split(",").some((raw) => {
    const tag = raw.trim();
    return tag === "*" || tag.replace(/^W\//, "") === target;
  });
}
const HTTP_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-ancestors 'self'",
  "base-uri 'none'",
  "form-action 'self'",
  "object-src 'none'"
].join("; ");
const HTTP_SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "SAMEORIGIN",
  "permissions-policy": "camera=(), microphone=(), geolocation=()",
  "content-security-policy": HTTP_CSP
};
const HTTP_HSTS = "max-age=15552000; includeSubDomains";
function securityHeaders(secure) {
  return secure ? { ...HTTP_SECURITY_HEADERS, "strict-transport-security": HTTP_HSTS } : { ...HTTP_SECURITY_HEADERS };
}
const HTTP_MAX_JSON_BYTES = 1024 * 1024;
const REQUEST_ID_HEADER = "x-request-id";
const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{8,128}$/;
function resolveRequestId(value) {
  const trimmed = (value ?? "").trim();
  if (VALID_REQUEST_ID.test(trimmed)) return trimmed;
  const random = globalThis.crypto?.randomUUID?.();
  if (random) return random;
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}
function headerValue(headers, name) {
  if (!headers) return void 0;
  const target = name.toLowerCase();
  for (const [key, value] of Object.entries(headers)) {
    if (key.toLowerCase() === target) return value;
  }
  return void 0;
}
function planApiResponse(input) {
  const { result, method, requestHeaders } = input;
  const headers = {
    ...HTTP_SECURITY_HEADERS,
    [REQUEST_ID_HEADER]: resolveRequestId(headerValue(requestHeaders, REQUEST_ID_HEADER))
  };
  for (const [name, value] of Object.entries(result.headers ?? {})) {
    headers[name.toLowerCase()] = value;
  }
  const cacheControl = headers["cache-control"] ?? input.defaultCacheControl ?? "no-store";
  headers["cache-control"] = cacheControl;
  const bodyText = result.text ? String(result.body) : JSON.stringify(result.body);
  const isRead = method.toUpperCase() === "GET" || method.toUpperCase() === "HEAD";
  let notModified = false;
  if (isRead && (cacheControl.includes("public") || cacheControl.includes("max-age"))) {
    const etag = makeEtag(bodyText);
    headers.etag = etag;
    if (etagMatches(headerValue(requestHeaders, "if-none-match"), etag)) notModified = true;
  }
  return {
    status: Math.trunc(result.status),
    headers,
    bodyText,
    notModified,
    cookies: result.cookies ?? []
  };
}
function withinDir(root, file) {
  const rel = path.relative(path.resolve(root), path.resolve(file));
  return Boolean(rel) && !rel.startsWith("..") && !path.isAbsolute(rel);
}
function cookieHeader(name, value, options, secure) {
  const parts = [`${name}=${encodeURIComponent(value)}`, "Path=/", "HttpOnly", "SameSite=Lax"];
  if (secure) parts.push("Secure");
  const maxAge = options.maxAge;
  parts.push(`Max-Age=${typeof maxAge === "number" ? Math.max(0, Math.floor(maxAge / 1e3)) : 0}`);
  return parts.join("; ");
}
const REQUEST_IDS = /* @__PURE__ */ new WeakMap();
async function readRequest(c) {
  const url = new URL(c.req.url);
  const headers = Object.fromEntries(c.req.raw.headers.entries());
  const requestId = REQUEST_IDS.get(c.req.raw);
  if (requestId) headers["x-request-id"] = requestId;
  const cookies = {};
  for (const item of (c.req.header("cookie") ?? "").split(";")) {
    const at = item.indexOf("=");
    if (at <= 0) continue;
    cookies[item.slice(0, at).trim()] = decodeURIComponent(item.slice(at + 1).trim());
  }
  let body = {};
  if (c.req.method !== "GET") body = await c.req.json().catch(() => ({}));
  const query = Object.fromEntries(url.searchParams.entries());
  return {
    secure: url.protocol === "https:",
    req: {
      method: c.req.method,
      action: query.action ?? (typeof body.action === "string" ? body.action : ""),
      query,
      headers,
      cookies,
      body
    }
  };
}
function mountProjectApi(app, entry, deps) {
  let projectApi;
  try {
    projectApi = entry.createApi(deps);
  } catch (error) {
    console.error(`✗ 项目 API ${entry.projectId} 装配失败（不影响其它项目）：`, error);
    app.all(entry.mount, (c) => c.json({ error: `项目 ${entry.projectId} API 装配失败` }, 503));
    return;
  }
  app.all(entry.mount, async (c) => {
    const { secure, req } = await readRequest(c);
    let result;
    try {
      result = await projectApi(req);
    } catch (error) {
      console.error(`✗ 项目 API ${entry.projectId} 处理 ${req.action || c.req.path} 异常（不影响其它项目）：`, error);
      return c.json({ error: "项目 API 内部异常", projectId: entry.projectId }, 500);
    }
    const plan = planApiResponse({ result, method: req.method, requestHeaders: req.headers });
    for (const cookie of plan.cookies) {
      c.header("Set-Cookie", cookieHeader(cookie.name, cookie.value, cookie.options ?? {}, secure));
    }
    for (const [name, value] of Object.entries(plan.headers)) c.header(name, value);
    if (plan.notModified) return c.body(null, 304);
    c.status(plan.status);
    if (result.text) return c.text(plan.bodyText);
    return c.json(result.body);
  });
}
function createFullServer(options = {}) {
  const env = readLocalEnv(options.turso?.envFile ?? "foundation/deploys/full-server/.local/env.local");
  const tursoEnabled = options.turso?.enabled !== false;
  const tursoUrl = options.turso?.url ?? process.env.TURSO_DATABASE_URL ?? env.TURSO_DATABASE_URL;
  const tursoToken = options.turso?.token ?? process.env.TURSO_AUTH_TOKEN ?? env.TURSO_AUTH_TOKEN;
  const configCheck = validateEnv({
    tursoUrl: tursoEnabled ? tursoUrl : void 0,
    tursoToken: tursoEnabled ? tursoToken : void 0,
    betterAuthUrl: process.env.BETTER_AUTH_URL ?? options.authBaseUrl
  });
  for (const warning of configCheck.warnings) console.warn(`⚠ 配置提示：${warning}`);
  const useTurso = tursoEnabled && Boolean(tursoUrl && tursoToken);
  const db = useTurso ? createTursoKeyValue({ url: tursoUrl, token: tursoToken }) : createSqliteKeyValue(options.dataFile ?? "foundation/deploys/full-server/.local/data.sqlite");
  const sql = useTurso ? createTursoStore({ url: tursoUrl, token: tursoToken }) : createSqliteStore({ file: options.dataFile?.replace(/\.sqlite$/, ".sql.sqlite") ?? "foundation/deploys/full-server/.local/hub.sql.sqlite" });
  const source = (collection) => new HotboxDataSource(db, collection);
  const configUrl = options.configService?.url ?? process.env.CONFIG_SERVICE_URL ?? env.CONFIG_SERVICE_URL;
  const configToken = options.configService?.adminToken ?? process.env.CONFIG_SERVICE_ADMIN_TOKEN ?? env.CONFIG_SERVICE_ADMIN_TOKEN;
  const configService = configUrl ? { url: configUrl, adminToken: configToken } : void 0;
  const auditBridge = {};
  const resetBridge = {};
  const authFacade = options.auth ?? createBetterAuthFacade({
    url: useTurso ? tursoUrl : void 0,
    authToken: useTurso ? tursoToken : void 0,
    fallbackFile: options.authDataFile ?? "foundation/deploys/full-server/.local/auth.sqlite",
    baseURL: process.env.BETTER_AUTH_URL ?? options.authBaseUrl ?? backendUrl(),
    trustedOrigins: [...new Set([
      process.env.BETTER_AUTH_ORIGIN ?? "",
      ...options.trustedOrigins ?? [],
      `http://localhost:${DEV_ENTRY_PORT}`,
      backendUrl()
    ].filter(Boolean))],
    onAudit: (action, label) => auditBridge.sink?.(action, label),
    onPasswordResetRequested: async (event) => {
      if (!resetBridge.handler) throw new Error("未接入密码重置处理器：项目应用壳未注册");
      await resetBridge.handler(event);
    }
  });
  const api = createProjectApi({
    bootstrap: options.bootstrap ?? process.env.HS_BOOTSTRAP ?? "",
    db,
    source,
    configService,
    auth: authFacade,
    sql,
    bindAudit: (sink) => {
      auditBridge.sink = sink;
    },
    adapterCatalog,
    bindResetHandler: (fn) => {
      resetBridge.handler = fn;
    }
  });
  const staticDir = path.resolve(options.staticDir ?? "output/cockpit");
  const app = new Hono();
  app.use("*", compress());
  app.use("*", async (c, next) => {
    const started = Date.now();
    const url = new URL(c.req.url);
    const requestId = resolveRequestId(c.req.header(REQUEST_ID_HEADER));
    REQUEST_IDS.set(c.req.raw, requestId);
    try {
      await next();
    } finally {
      for (const [name, value] of Object.entries(securityHeaders(url.protocol === "https:"))) {
        if (!c.res.headers.has(name)) c.header(name, value);
      }
      if (!c.res.headers.has(REQUEST_ID_HEADER)) c.header(REQUEST_ID_HEADER, requestId);
      console.log(JSON.stringify({
        level: "info",
        kind: "access",
        requestId,
        method: c.req.method,
        path: url.pathname,
        status: c.res?.status ?? 500,
        ms: Date.now() - started
      }));
    }
  });
  app.use("*", async (c, next) => {
    const length = Number(c.req.header("content-length") ?? 0);
    if (Number.isFinite(length) && length > HTTP_MAX_JSON_BYTES) {
      return c.json({ error: `请求体超过上限（${Math.trunc(HTTP_MAX_JSON_BYTES / 1024)} KB）` }, 413);
    }
    await next();
  });
  if (authFacade.handler) app.all("/api/auth/*", (c) => authFacade.handler(c.req.raw));
  app.all("/api.node.js", async (c) => {
    const { secure, req } = await readRequest(c);
    const result = await api(req);
    if ("flush" in db) await db.flush();
    const plan = planApiResponse({ result, method: req.method, requestHeaders: req.headers });
    for (const cookie of plan.cookies) {
      c.header("Set-Cookie", cookieHeader(cookie.name, cookie.value, cookie.options ?? {}, secure));
    }
    for (const [name, value] of Object.entries(plan.headers)) c.header(name, value);
    if (plan.notModified) return c.body(null, 304);
    c.status(plan.status);
    if (result.text) return c.text(plan.bodyText);
    return c.json(result.body);
  });
  for (const entry of apiRegistry) mountProjectApi(app, entry, { bootstrap: "", db, source, env });
  app.get("/health", async (c) => {
    const checks = {};
    try {
      await db.get("__health_probe__");
      checks.kv = { ok: true };
    } catch (error) {
      checks.kv = { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
    try {
      const rows = await sql.exec("SELECT COUNT(*) AS n FROM schema_migrations");
      checks.db = { ok: true, detail: `migrations:${Number(rows[0]?.["n"] ?? 0)}` };
    } catch (error) {
      checks.db = { ok: false, detail: error instanceof Error ? error.message : String(error) };
    }
    const ok = Object.values(checks).every((item) => item.ok);
    return c.json({
      ok,
      target: "full-server",
      backend: useTurso ? "turso" : "sqlite",
      checks,
      projectApis: apiRegistry.map((e) => e.mount),
      staticDir
    }, ok ? 200 : 503);
  });
  const mime = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json; charset=utf-8",
    ".svg": "image/svg+xml",
    ".png": "image/png",
    ".ico": "image/x-icon"
  };
  app.get("/assets/*", (c) => {
    const rel = c.req.path.replace(/^\/assets\//, "");
    const file = path.join(staticDir, "assets", rel);
    if (!withinDir(staticDir, file) || !existsSync(file) || !statSync(file).isFile()) return c.notFound();
    const data = readFileSync(file);
    const etag = makeEtag(data.toString("base64"));
    c.header("content-type", mime[path.extname(file)] ?? "application/octet-stream");
    c.header("cache-control", "public, max-age=31536000, immutable");
    c.header("etag", etag);
    if (etagMatches(c.req.header("if-none-match"), etag)) return c.body(null, 304);
    return c.body(data);
  });
  const serveIndex = (c) => {
    const file = path.join(staticDir, "index.html");
    if (!existsSync(file)) return c.notFound();
    const html = readFileSync(file, "utf8");
    const etag = makeEtag(html);
    c.header("cache-control", "no-cache");
    c.header("etag", etag);
    if (etagMatches(c.req.header("if-none-match"), etag)) return c.body(null, 304);
    return c.html(html);
  };
  app.get("/", serveIndex);
  app.get("*", (c) => {
    if (c.req.path.startsWith("/api") || /\.[A-Za-z0-9]+$/.test(c.req.path)) return c.notFound();
    return serveIndex(c);
  });
  return { app, start: (port) => serve({ fetch: app.fetch, port }) };
}
const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invoked) {
  const port = Number(process.env.PORT ?? FULL_SERVER_PORT);
  createFullServer().start(port);
  console.log(`full-server started on http://localhost:${port}`);
}
export {
  createFullServer,
  mountProjectApi
};
