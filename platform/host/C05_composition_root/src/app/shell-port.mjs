// C05 壳端口（Ports & Adapters）：页面模型 → 壳能力校验 → 壳适配器渲染。
// 唯一事实源：A10 shells/contract/shell-contract.json（槽位）与 shells/<name>/capabilities.json（壳能力）；
// 页面模型来自 A01 createPageModel/validatePageModel。缺槽/未知槽/无适配器一律显式报错，禁止静默降级或回落。
import fs from 'node:fs';
import path from 'node:path';
import { createPageModel, validatePageModel } from '#a01';
import { ShellContractError } from './shell-errors.mjs';
import { renderConsoleShell } from './shell.mjs';
import { renderCooladminShell } from './shell-cooladmin.mjs';

export { ShellContractError };

const contractCache = new Map();
export function loadShellContract(platformDir) {
  const file = path.join(platformDir, 'design-system/A10_design_system/shells/contract/shell-contract.json');
  if (contractCache.has(file)) return contractCache.get(file);
  let contract;
  try { contract = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { throw new ShellContractError(`读取壳槽位契约失败：${e.message}`); }
  if (contract.$schema !== 'a10/shell-contract@1' || !Array.isArray(contract.slots) || !contract.slots.length) throw new ShellContractError('壳槽位契约格式非法');
  if (contract.policies?.implicitFallback !== false) throw new ShellContractError('壳槽位契约必须禁止隐式降级（policies.implicitFallback=false）');
  contractCache.set(file, contract);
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

function assertPageModelSupported(caps, pageModel) {
  for (const slot of pageModel.requiredSlots || []) {
    const state = caps.slots[slot]?.state;
    if (state === 'unsupported') throw new ShellContractError(`壳 ${caps.shell} 不支持页面所需槽位 ${slot}（且未声明降级）`);
  }
  const injected = Object.keys(pageModel.slots || {});
  if (injected.length) {
    const missing = injected.filter((s) => caps.slots[s]?.state === 'unsupported');
    if (missing.length) throw new ShellContractError(`壳 ${caps.shell} 不支持页面注入槽位：${missing.join(', ')}`);
  }
}

const ADAPTERS = {
  console: renderConsoleShell,
  cooladmin: renderCooladminShell,
};

export function renderShellWithPort(request) {
  const { platformDir, pageModel, currentProject, defaultShell = 'console', defaultAppearance = 'standard' } = request;
  const shellKind = currentProject?.shell || defaultShell;
  const { contract, capabilities } = loadShellCapabilities(platformDir, shellKind);
  if (capabilities.adapter !== 'native') throw new ShellContractError(`壳 ${shellKind} 适配器类型 ${capabilities.adapter} 在 C05 宿主未启用`);
  assertPageModelSupported(capabilities, pageModel);
  const adapter = ADAPTERS[shellKind];
  if (!adapter) throw new ShellContractError(`壳 ${shellKind} 已在 A10 登记能力声明，但 C05 尚无对应渲染适配器（禁止静默回落 console）`);
  const layout = {
    shellKind,
    appearance: currentProject?.appearance || defaultAppearance,
    contractVersion: contract.version,
    capabilities,
  };
  return adapter({ ...request, pageModel, layout });
}
