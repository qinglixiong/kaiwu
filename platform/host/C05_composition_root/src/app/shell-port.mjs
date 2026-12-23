// C05 壳端口（Ports & Adapters）：页面模型 → 壳能力校验（预检 + 运行时）→ 壳适配器渲染。
// 唯一事实源：A10 shells/contract/shell-contract.json（槽位/底线/策略）与 shells/<name>/capabilities.json（壳能力）；
// 页面模型来自 A01 createPageModel/validatePageModel。缺槽/未知槽/缺能力/无适配器一律显式报错，禁止静默降级或回落。
// 多壳功能等价契约（ADR-0053）：平台底线（baseline）壳必须 provided 或显式降级；可选增强允许 unsupported，
// 页面以 requiredFeatures 声明依赖 → 切壳/构建期用 preflightShell 预检拦截，运行时 renderShellWithPort 抛 ShellContractError。
import fs from 'node:fs';
import path from 'node:path';
import { createPageModel, validatePageModel } from '#a01';
import { ShellContractError } from './shell-errors.mjs';
import { renderVNodeToString } from '#a08';
import { renderConsoleShell, renderConsolePageFragment } from './shell.mjs';
import { renderCooladminShell, renderCooladminPageFragment } from './shell-cooladmin.mjs';
import { renderRetieheShell, renderRetiehePageFragment } from './shell-retiehe.mjs';
import { buildSettingsView, resolveSettingsProject } from './settings-center.mjs';

export { ShellContractError };

const contractCache = new Map();
export function loadShellContract(platformDir) {
  const file = path.join(platformDir, 'design-system/A10_design_system/shells/contract/shell-contract.json');
  let stamp;
  try { const stat = fs.statSync(file); stamp = `${stat.mtimeMs}:${stat.size}`; } catch (e) { throw new ShellContractError(`读取壳槽位契约失败：${e.message}`); }
  const cached = contractCache.get(file);
  if (cached && cached.stamp === stamp) return cached.contract;
  let contract;
  try { contract = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new ShellContractError(`读取壳槽位契约失败：${e.message}`); }
  if (contract.$schema !== 'a10/shell-contract@1' || !Array.isArray(contract.slots) || !contract.slots.length) throw new ShellContractError('壳槽位契约格式非法');
  if (contract.policies?.implicitFallback !== false) throw new ShellContractError('壳槽位契约必须禁止隐式降级（policies.implicitFallback=false）');
  contractCache.set(file, { stamp, contract });
  return contract;
}

export function loadShellCapabilities(platformDir, shellKind) {
  const contract = loadShellContract(platformDir);
  const file = path.join(platformDir, 'design-system/A10_design_system/shells', shellKind, 'capabilities.json');
  let caps;
  try { caps = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new ShellContractError(`壳 ${shellKind} 缺少可读能力声明 capabilities.json：${e.message}`); }
  const ids = contract.slots.map((s) => s.id);
  if (caps.shell !== shellKind) throw new ShellContractError(`壳能力声明 shell=${caps.shell} 与目录 ${shellKind} 不一致`);
  if (caps.contractVersion !== contract.version) throw new ShellContractError(`壳 ${shellKind} 能力声明契约版本 ${caps.contractVersion} 与契约 ${contract.version} 不一致`);
  if (!(contract.adapterKinds || []).includes(caps.adapter)) throw new ShellContractError(`壳 ${shellKind} 适配器类型非法：${caps.adapter}`);
  const slots = caps.slots || {};
  for (const k of Object.keys(slots)) if (!ids.includes(k)) throw new ShellContractError(`壳 ${shellKind} 能力声明含未知槽位 ${k}`);
  for (const id of ids) if (!(id in slots)) throw new ShellContractError(`壳 ${shellKind} 能力声明缺槽位 ${id}`);
  for (const req of contract.requiredSlots || []) if (slots[req]?.state !== 'provided') throw new ShellContractError(`壳 ${shellKind} 未提供必填槽位 ${req}`);
  for (const [sid, cap] of Object.entries(slots)) {
    if (!['provided', 'degraded', 'unsupported'].includes(cap.state)) throw new ShellContractError(`壳 ${shellKind} 槽位 ${sid} 能力状态非法`);
    if (cap.state === 'degraded') {
      const d = cap.degradation;
      if (!d || !ids.includes(d.target) || d.target === sid || slots[d.target]?.state !== 'provided') throw new ShellContractError(`壳 ${shellKind} 槽位 ${sid} 降级声明非法`);
    } else if (cap.degradation !== undefined) {
      throw new ShellContractError(`壳 ${shellKind} 槽位 ${sid} 非 degraded 不得声明 degradation`);
    }
  }
  // 壳级能力 features（可选，向后兼容）：未知能力 / 状态 / 降级指向均显式报错
  const featureIds = new Set(contract.features || []);
  const features = caps.features || {};
  for (const fk of Object.keys(features)) {
    if (!featureIds.has(fk)) throw new ShellContractError(`壳 ${shellKind} 能力声明含未知壳级能力 ${fk}`);
  }
  for (const [fid, fc] of Object.entries(features)) {
    if (!['provided', 'degraded', 'unsupported'].includes(fc.state)) throw new ShellContractError(`壳 ${shellKind} 能力 ${fid} 状态非法`);
    if (fc.state === 'degraded') {
      const d = fc.degradation;
      const targetKnown = d && (ids.includes(d.target) || featureIds.has(d.target));
      if (!targetKnown || d.target === fid) throw new ShellContractError(`壳 ${shellKind} 能力 ${fid} 降级声明非法`);
      const targetState = ids.includes(d.target) ? slots[d.target]?.state : features[d.target]?.state;
      if (targetState !== 'provided') throw new ShellContractError(`壳 ${shellKind} 能力 ${fid} 降级目标 ${d.target} 必须为 provided`);
    } else if (fc.degradation !== undefined) {
      throw new ShellContractError(`壳 ${shellKind} 能力 ${fid} 非 degraded 不得声明 degradation`);
    }
  }
  // 平台底线（baseline）：每套壳必须 provided 或显式 degraded 到 provided 目标，不得 unsupported / 缺声明
  const baseline = contract.baseline || {};
  for (const sid of baseline.slots || []) {
    const cap = slots[sid];
    if (!cap) throw new ShellContractError(`壳 ${shellKind} 能力声明缺底线槽位 ${sid}`);
    if (cap.state === 'unsupported') throw new ShellContractError(`壳 ${shellKind} 底线槽位 ${sid} 不得 unsupported（平台底线必须 provided 或显式降级到 provided 目标）`);
  }
  for (const fid of baseline.features || []) {
    const fc = features[fid];
    if (!fc) throw new ShellContractError(`壳 ${shellKind} 能力声明缺底线能力 ${fid}（baseline.features 必须显式声明）`);
    if (fc.state === 'unsupported') throw new ShellContractError(`壳 ${shellKind} 底线能力 ${fid} 不得 unsupported`);
  }
  return { contract, capabilities: caps };
}

const isPageModelLike = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && !('tag' in v) && 'content' in v && 'id' in v && 'title' in v;

// 页面视图返回值 → 页面模型。S45 起不再接受裸 VNode：页面必须显式返回页面模型，不接受过渡适配。
export function normalizePageModel(page, result) {
  if (!isPageModelLike(result)) {
    throw new ShellContractError(`页面 ${page?.route ?? page?.id ?? '?'} 视图必须返回页面模型（createPageModel），不接受裸 VNode 或其他返回值`);
  }
  const errs = validatePageModel(result);
  if (errs.length) throw new ShellContractError(`页面模型不合法：${errs.join('；')}`);
  return result;
}

export function buildNoticePageModel({ page = null, id = 'notice', title, content }) {
  return createPageModel({
    id: page?.id ?? id,
    title,
    ...(page?.icon ? { icon: page.icon } : {}),
    requiredSlots: ['main'],
    content,
  });
}

/* 页面需求（requiredSlots / requiredFeatures / 注入槽位）对壳供给的逐项校验：返回全部错误（预检与运行时共用同一判据）。 */
function collectPageSupportErrors(caps, contract, pageModel) {
  const errs = [];
  const featureIds = new Set(contract?.features || []);
  for (const slot of pageModel.requiredSlots || []) {
    const state = caps.slots?.[slot]?.state;
    if (state === 'unsupported') errs.push(`壳 ${caps.shell} 不支持页面所需槽位 ${slot}（且未声明降级）`);
    else if (state === undefined) errs.push(`壳 ${caps.shell} 未声明页面所需槽位 ${slot}`);
  }
  for (const feat of pageModel.requiredFeatures || []) {
    if (!featureIds.has(feat)) { errs.push(`页面所需能力 ${feat} 不在 shell-contract.json features 目录`); continue; }
    const state = caps.features?.[feat]?.state;
    if (state === 'unsupported') errs.push(`壳 ${caps.shell} 不支持页面所需能力 ${feat}`);
    else if (state === undefined) errs.push(`壳 ${caps.shell} 未声明页面所需能力 ${feat}`);
  }
  const injected = Object.keys(pageModel.slots || {});
  if (injected.length) {
    const missing = injected.filter((s) => caps.slots?.[s]?.state === 'unsupported');
    if (missing.length) errs.push(`壳 ${caps.shell} 不支持页面注入槽位：${missing.join(', ')}`);
  }
  return errs;
}

function assertPageModelSupported(caps, contract, pageModel) {
  const errs = collectPageSupportErrors(caps, contract, pageModel);
  if (errs.length) throw new ShellContractError(errs[0]);
}

/* 切壳/构建期预检：按壳能力逐页校验页面模型需求，返回结构化结论（不抛错，调用方据此拦截）。
   运行时兜底仍是 renderShellWithPort 抛 ShellContractError，形成「预检拦截 + 运行时显式报错」双保险。 */
export function preflightShell({ platformDir, shellKind, pageModels = [] }) {
  const result = { ok: true, shell: shellKind, contractVersion: null, errors: [] };
  let loaded;
  try { loaded = loadShellCapabilities(platformDir, shellKind); } catch (e) {
    result.ok = false;
    result.errors.push(e instanceof ShellContractError ? e.message : `加载壳 ${shellKind} 能力声明失败：${e.message}`);
    return result;
  }
  const { contract, capabilities } = loaded;
  result.contractVersion = contract.version;
  for (const model of Array.isArray(pageModels) ? pageModels : [pageModels]) {
    if (!model || typeof model !== 'object') continue;
    const errs = collectPageSupportErrors(capabilities, contract, model);
    for (const e of errs) result.errors.push(`页面 ${model.id ?? '?'}：${e}`);
  }
  result.ok = result.errors.length === 0;
  return result;
}

const ADAPTERS = {
  console: renderConsoleShell,
  cooladmin: renderCooladminShell,
  retiehe: renderRetieheShell,
};
const PAGE_FRAGMENT_ADAPTERS = {
  console: renderConsolePageFragment,
  cooladmin: renderCooladminPageFragment,
  retiehe: renderRetiehePageFragment,
};

function resolveShellRender(request) {
  const { platformDir, pageModel, currentProject, session = null, settings = null, returnTo = '/', defaultShell = 'console', defaultTheme = 'standard' } = request;
  const settingsView = settings || buildSettingsView({ platformDir, session, returnTo });
  const projectView = resolveSettingsProject(platformDir, currentProject, settingsView.preferences);
  const shellKind = projectView?.shell || defaultShell;
  const { contract, capabilities } = loadShellCapabilities(platformDir, shellKind);
  if (capabilities.adapter !== 'native') throw new ShellContractError(`壳 ${shellKind} 适配器类型 ${capabilities.adapter} 在 C05 宿主未启用`);
  assertPageModelSupported(capabilities, contract, pageModel);
  if (!ADAPTERS[shellKind]) throw new ShellContractError(`壳 ${shellKind} 已在 A10 登记能力声明，但 C05 尚无对应渲染适配器（禁止静默回落 console）`);
  const layout = {
    shellKind,
    theme: projectView?.theme || defaultTheme,
    contractVersion: contract.version,
    capabilities,
  };
  return { settingsView, projectView, shellKind, layout };
}

/* 壳端口渲染：先按账号偏好（设置中心保存的外壳/主题套）解析有效外观，再按能力协商渲染。
   settings 投影统一在这里构造（未传时由 platformDir + session 现算），壳适配器只读 settings 不查账号。 */
export function renderShellWithPort(request) {
  const { pageModel } = request;
  const ctx = resolveShellRender(request);
  return ADAPTERS[ctx.shellKind]({ ...request, currentProject: ctx.projectView, settings: ctx.settingsView, pageModel, layout: ctx.layout });
}

/* 局部导航片段渲染：与整页渲染共用同一外观解析、能力校验与页面模型转换，只序列化主区/浮层片段。
   返回 fallback=true 时（页面注入 topbar 等壳级槽位）客户端必须回退普通整页导航，禁止只换主区丢槽位。 */
export function renderShellMainWithPort(request) {
  const { pageModel } = request;
  const ctx = resolveShellRender(request);
  const fragment = PAGE_FRAGMENT_ADAPTERS[ctx.shellKind]({
    ...request,
    currentProject: ctx.projectView,
    settings: ctx.settingsView,
    pageModel,
    layout: ctx.layout,
  });
  return {
    shellKind: ctx.shellKind,
    theme: ctx.layout.theme,
    fallback: Boolean(fragment.fallback),
    navigation: fragment.navigation || {},
    mainHtml: fragment.main === null || fragment.main === undefined ? '' : renderVNodeToString(fragment.main),
    overlayHtml: fragment.overlay === null || fragment.overlay === undefined ? '' : renderVNodeToString(fragment.overlay),
  };
}
