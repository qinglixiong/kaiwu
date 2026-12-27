// Project Manifest 的 schema 版本协商：不认识版本要明确说"版本不认识"，而不是报"字段写错"。
// 唯一事实源是 schemas/versions.json：本模块直接消费该文件，不另存一份人工维护的副本。
import versionsJson from '../../schemas/versions.json' with { type: 'json' };
import type { Diagnostic } from '../../../shared/types/index.js';

export type ProjectSchemaStatus = 'current' | 'deprecated' | 'removed';

export interface ProjectSchemaVersionEntry {
  /** Manifest 的 `schema` 字段值，如 'kaiwu.project/1' */
  readonly id: string;
  readonly status: ProjectSchemaStatus;
  /** 该版本对应的规范 schema 文件（相对 schemas/） */
  readonly schemaFile: string;
  /** 该版本进入 current 的日期 */
  readonly since: string;
  /** deprecated/removed 时的后继版本；current 省略 */
  readonly replacement?: string;
  /** deprecated 时的可执行迁移提示（读哪份迁移说明/跑什么命令） */
  readonly migrateTo?: string;
}

interface VersionsFile {
  readonly manifests: readonly ProjectSchemaVersionEntry[];
}

/** 注册表条目直接来自 schemas/versions.json —— 新增版本只改 JSON，不改代码。 */
export const PROJECT_SCHEMA_VERSIONS: readonly ProjectSchemaVersionEntry[] =
  (versionsJson as unknown as VersionsFile).manifests;

export const CURRENT_PROJECT_SCHEMA = 'kaiwu.project/1';

export function supportedProjectSchemas(entries: readonly ProjectSchemaVersionEntry[] = PROJECT_SCHEMA_VERSIONS): readonly string[] {
  return entries.filter((entry) => entry.status !== 'removed').map((entry) => entry.id);
}

export type SchemaNegotiation =
  /** 未声明 schema：交给 Schema 校验报必填，协商层不抢话 */
  | { readonly kind: 'undeclared' }
  | { readonly kind: 'current'; readonly entry: ProjectSchemaVersionEntry }
  | { readonly kind: 'deprecated'; readonly entry: ProjectSchemaVersionEntry; readonly diagnostic: Diagnostic }
  | { readonly kind: 'unsupported'; readonly declared: string; readonly diagnostic: Diagnostic };

/**
 * 按注册表判定声明版本属于 current / deprecated / unsupported。
 * unsupported 的 message 必须同时给出「收到了什么」和「本工具支持什么」，
 * 否则使用者无法区分「版本太新」和「字段写错」。
 */
export function negotiateProjectSchema(
  declared: unknown,
  entries: readonly ProjectSchemaVersionEntry[] = PROJECT_SCHEMA_VERSIONS,
): SchemaNegotiation {
  if (declared === undefined || declared === null) return { kind: 'undeclared' };
  const value = String(declared);
  const entry = entries.find((item) => item.id === value);
  if (entry === undefined) {
    return {
      kind: 'unsupported',
      declared: value,
      diagnostic: {
        code: 'SCHEMA_VERSION_UNSUPPORTED',
        severity: 'error',
        pointer: '/schema',
        message: `不支持的项目契约版本 ${value}；本工具支持的版本：${supportedProjectSchemas(entries).join('、')}。`,
        remediation: `把 schema 改为 ${CURRENT_PROJECT_SCHEMA}，或改用支持 ${value} 的平台工具版本。`,
      },
    };
  }
  if (entry.status === 'removed') {
    return {
      kind: 'unsupported',
      declared: value,
      diagnostic: {
        code: 'SCHEMA_VERSION_UNSUPPORTED',
        severity: 'error',
        pointer: '/schema',
        message: `项目契约版本 ${value} 已停止支持${entry.replacement === undefined ? '' : `，请升级到 ${entry.replacement}`}。`,
        remediation: entry.migrateTo ?? `把 schema 改为 ${CURRENT_PROJECT_SCHEMA}。`,
      },
    };
  }
  if (entry.status === 'deprecated') {
    return {
      kind: 'deprecated',
      entry,
      diagnostic: {
        code: 'SCHEMA_VERSION_DEPRECATED',
        severity: 'warning',
        pointer: '/schema',
        message: `项目契约版本 ${value} 已弃用${entry.replacement === undefined ? '' : `，后继版本为 ${entry.replacement}`}，本次仍按该版本校验。`,
        remediation: entry.migrateTo ?? `升级 schema 到 ${entry.replacement ?? CURRENT_PROJECT_SCHEMA}。`,
      },
    };
  }
  return { kind: 'current', entry };
}
