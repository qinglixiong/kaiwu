/**
 * 模板目录（平台底座，服务端装载）：通过并列位源适配器装载实例。
 *
 * 平台只持有协议、校验器与自有样例；商业资产清单与凭证不进平台仓库，
 * 由 private-registry / hosted-catalog 保留位在运行时接入，选中即明确拒绝而非静默降级。
 * 纯视图侧的维度与坐标重组在 view.ts，浏览器包不引入本文件。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  validateTemplateInstance,
  type TemplateDimensions,
  type TemplateInstance,
  type TemplateSourceKind,
} from '../../public/contracts/template-instance/src/index.ts';
import { trackReadDir, trackReadText } from '../fs-track.ts';

export { dimensionsOf, resolveTemplateView } from './view.ts';
export type { TemplateViewResolution } from './view.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const LOCAL_TEMPLATE_DIR = path.join(HERE, 'data');

export interface TemplateLoadResult {
  ok: boolean;
  instances: readonly TemplateInstance[];
  errors: readonly string[];
}

export interface TemplateSourceAdapter {
  readonly kind: TemplateSourceKind;
  readonly status: 'active' | 'reserved';
  readonly reason?: string;
  load(options: { dimensions: TemplateDimensions; dir?: string }): TemplateLoadResult;
}

export const RESERVED_SOURCE_REASON: Readonly<Record<'private-registry' | 'hosted-catalog', string>> = Object.freeze({
  'private-registry': '私有资产目录不由平台仓库分发；凭证由运行时注入，private-registry 保留位未接入。',
  'hosted-catalog': '托管资产目录不由平台仓库分发；凭证由运行时注入，hosted-catalog 保留位未接入。',
});

/** 本地自有样例：逐份校验，任何一份不合法都点名报错，不静默丢记录。 */
export function loadLocalInstances(dir: string, dimensions: TemplateDimensions): TemplateLoadResult {
  let entries: fs.Dirent[];
  try {
    entries = trackReadDir(dir);
  } catch {
    return { ok: false, instances: [], errors: [`本地模板目录不可读：${dir}`] };
  }
  const instances: TemplateInstance[] = [];
  const errors: string[] = [];
  for (const entry of entries.filter((item) => item.isFile() && item.name.endsWith('.json')).sort((a, b) => a.name.localeCompare(b.name))) {
    const file = path.join(dir, entry.name);
    let raw: unknown;
    try {
      raw = JSON.parse(trackReadText(file));
    } catch (error) {
      errors.push(`${entry.name} JSON 解析失败：${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const validation = validateTemplateInstance(raw, dimensions);
    if (!validation.ok) {
      errors.push(`${entry.name} 校验失败：${validation.errors.join('；')}`);
      continue;
    }
    instances.push(raw as TemplateInstance);
  }
  return { ok: errors.length === 0, instances, errors };
}

export const TEMPLATE_SOURCE_ADAPTERS: Readonly<Record<TemplateSourceKind, TemplateSourceAdapter>> = Object.freeze({
  'local-fs': {
    kind: 'local-fs',
    status: 'active',
    load: ({ dimensions, dir }) => loadLocalInstances(dir ?? LOCAL_TEMPLATE_DIR, dimensions),
  },
  'private-registry': {
    kind: 'private-registry',
    status: 'reserved',
    reason: RESERVED_SOURCE_REASON['private-registry'],
    load: () => { throw new Error(RESERVED_SOURCE_REASON['private-registry']); },
  },
  'hosted-catalog': {
    kind: 'hosted-catalog',
    status: 'reserved',
    reason: RESERVED_SOURCE_REASON['hosted-catalog'],
    load: () => { throw new Error(RESERVED_SOURCE_REASON['hosted-catalog']); },
  },
});

export function loadTemplateInstances(kind: TemplateSourceKind, dimensions: TemplateDimensions, dir?: string): TemplateLoadResult {
  const adapter = TEMPLATE_SOURCE_ADAPTERS[kind];
  if (adapter === undefined) return { ok: false, instances: [], errors: [`未登记的模板源适配器：${kind}`] };
  try {
    return adapter.load({ dimensions, ...(dir === undefined ? {} : { dir }) });
  } catch (error) {
    return { ok: false, instances: [], errors: [error instanceof Error ? error.message : String(error)] };
  }
}
