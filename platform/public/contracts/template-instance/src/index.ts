/**
 * 模板实例契约（kaiwu.template-instance/1）：
 * 平台只定义有限枚举的坐标维度与组合校验，模板库只存坐标框架里的实例。
 *
 * 不依赖 Node、DOM 或任何具体资产；商业资产目录与授权由外部源适配器提供，
 * 平台仓库只保留窄协议与自有样例，不持有私有资产清单或凭证。
 */
import { PAGE_LAYOUT_IDS, type PageLayoutId } from '../../page-layout/src/index.ts';

export const TEMPLATE_INSTANCE_SCHEMA_ID = 'kaiwu.template-instance/1' as const;
export const TEMPLATE_SOURCE_KINDS = ['local-fs', 'private-registry', 'hosted-catalog'] as const;
export const TEMPLATE_ENTITLEMENTS = ['metadata', 'preview', 'export'] as const;
export const TEMPLATE_THEME_MODES = ['light', 'dark'] as const;
export const TEMPLATE_ENDS = ['desktop', 'tablet', 'mobile'] as const;
/** 页面分区维度不在此处定义：唯一事实源是页面布局契约，这里只做客串引用。 */
export const TEMPLATE_PAGE_LAYOUTS = PAGE_LAYOUT_IDS;
export const SUPPORTED_TEMPLATE_CONTRACTS = Object.freeze({
  shellSlots: 'kaiwu.shell-slots/2',
  assetPreview: 'kaiwu.asset-preview/1',
});

export type TemplateSourceKind = (typeof TEMPLATE_SOURCE_KINDS)[number];
export type TemplateEntitlement = (typeof TEMPLATE_ENTITLEMENTS)[number];
export type TemplateThemeMode = (typeof TEMPLATE_THEME_MODES)[number];
export type TemplateEnd = (typeof TEMPLATE_ENDS)[number];
export type TemplatePageLayout = PageLayoutId;

export interface TemplateCoordinates {
  /** 外壳维度：由平台外壳能力声明派生，如 console / topnav。 */
  shell: string;
  /** 主题族维度：由平台主题资产派生，如 cockpit-theme。 */
  theme: string;
  /** 主题明暗维度：来自平台预览契约的有限枚举。 */
  themeMode: TemplateThemeMode;
  /** 页面分区维度：内容区分格策略，来自平台页面分区有限枚举（single / split-detail / two-column）。 */
  pageLayout: TemplatePageLayout;
  /** 页面结构维度：由平台页面模板清单派生，如 template-list。 */
  pageTemplate: string;
  /** 端维度：来自平台预览契约的有限枚举。 */
  ends: readonly TemplateEnd[];
}

export interface TemplateCase {
  id: string;
  title: string;
  /** 内容变量覆盖：只覆盖文案与数据，不覆盖结构坐标。 */
  values: Readonly<Record<string, string>>;
}

export interface TemplateProvenance {
  /** 目录源适配器：local-fs 可用；private-registry / hosted-catalog 为保留位。 */
  source: TemplateSourceKind;
  /** 内容寻址 URI；不含凭证，凭证由运行时注入。 */
  uri: string;
  /** 内容哈希，形如 sha256:<64 位十六进制>。 */
  hash?: string;
  license: {
    owner: string;
    /** 授权分级：metadata 仅浏览元数据 / preview 全屏试玩 / export 导出源码并实例化。 */
    entitlement: TemplateEntitlement;
    terms?: string;
  };
}

export interface TemplateInstance {
  schema: 'kaiwu.template-instance/1';
  id: string;
  title: string;
  description?: string;
  coordinates: TemplateCoordinates;
  content: { defaultCase: string; cases: readonly TemplateCase[] };
  provenance: TemplateProvenance;
  /** 依赖的契约版本；不兼容时明确拒绝，不静默降级。 */
  contracts: { shellSlots: string; assetPreview: string };
}

/** 封闭维度表：只由平台现行契约与资产声明派生，不接受实例反向扩充。 */
export interface TemplateDimensions {
  shell: ReadonlySet<string>;
  theme: ReadonlySet<string>;
  themeMode: ReadonlySet<TemplateThemeMode>;
  pageLayout: ReadonlySet<TemplatePageLayout>;
  pageTemplate: ReadonlySet<string>;
  end: ReadonlySet<TemplateEnd>;
}

export interface TemplateValidationResult {
  ok: boolean;
  errors: readonly string[];
}

const SLUG = /^[a-z0-9][a-z0-9-]*$/;
const SHA256 = /^sha256:[a-f0-9]{64}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptySlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG.test(value);
}

/** 校验组合坐标是否落在平台封闭维度内；换壳、换肤、换案例都先过这一关。 */
export function validateTemplateCoordinates(value: unknown, dimensions: TemplateDimensions): TemplateValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['coordinates 必须是对象'] };
  if (!nonEmptySlug(value.shell)) errors.push('coordinates.shell 必须是 kebab-case 标识');
  else if (!dimensions.shell.has(value.shell)) errors.push(`coordinates.shell「${value.shell}」不在平台外壳维度内`);
  if (!nonEmptySlug(value.theme)) errors.push('coordinates.theme 必须是 kebab-case 标识');
  else if (!dimensions.theme.has(value.theme)) errors.push(`coordinates.theme「${value.theme}」不在平台主题维度内`);
  if (typeof value.themeMode !== 'string' || !dimensions.themeMode.has(value.themeMode as TemplateThemeMode)) {
    errors.push(`coordinates.themeMode「${String(value.themeMode)}」不在平台明暗维度内`);
  }
  if (typeof value.pageLayout !== 'string' || !dimensions.pageLayout.has(value.pageLayout as TemplatePageLayout)) {
    errors.push(`coordinates.pageLayout「${String(value.pageLayout)}」不在平台页面分区维度内`);
  }
  if (!nonEmptySlug(value.pageTemplate)) errors.push('coordinates.pageTemplate 必须是 kebab-case 标识');
  else if (!dimensions.pageTemplate.has(value.pageTemplate)) errors.push(`coordinates.pageTemplate「${value.pageTemplate}」不在平台页面模板维度内`);
  if (!Array.isArray(value.ends) || value.ends.length === 0) {
    errors.push('coordinates.ends 必须非空');
  } else {
    const seen = new Set<string>();
    for (const end of value.ends) {
      if (typeof end !== 'string' || !dimensions.end.has(end as TemplateEnd)) errors.push(`coordinates.ends 含未知端「${String(end)}」`);
      else if (seen.has(end)) errors.push(`coordinates.ends 重复端「${end}」`);
      else seen.add(end);
    }
  }
  return { ok: errors.length === 0, errors };
}

/** 校验实例完整结构；授权、来源、内容寻址与契约版本均为一等字段。 */
export function validateTemplateInstance(value: unknown, dimensions: TemplateDimensions): TemplateValidationResult {
  const errors: string[] = [];
  if (!isRecord(value)) return { ok: false, errors: ['模板实例必须是对象'] };
  if (value.schema !== TEMPLATE_INSTANCE_SCHEMA_ID) errors.push(`schema 必须是 ${TEMPLATE_INSTANCE_SCHEMA_ID}`);
  if (!nonEmptySlug(value.id)) errors.push('id 必须是 kebab-case 标识');
  if (typeof value.title !== 'string' || !value.title.trim()) errors.push('title 不能为空');
  if (value.description !== undefined && typeof value.description !== 'string') errors.push('description 必须是字符串');

  errors.push(...validateTemplateCoordinates(value.coordinates, dimensions).errors);

  if (!isRecord(value.content)) {
    errors.push('content 必须是对象');
  } else {
    const cases = value.content.cases;
    const defaultCase = value.content.defaultCase;
    if (!Array.isArray(cases) || cases.length === 0) {
      errors.push('content.cases 必须非空');
    } else {
      const ids = new Set<string>();
      for (const item of cases) {
        if (!isRecord(item)) { errors.push('content.cases 含非对象项'); continue; }
        if (!nonEmptySlug(item.id)) errors.push('content.cases[].id 必须是 kebab-case 标识');
        else if (ids.has(item.id)) errors.push(`content.cases 重复案例「${item.id}」`);
        else ids.add(item.id);
        if (typeof item.title !== 'string' || !item.title.trim()) errors.push(`content.cases[${String(item.id)}].title 不能为空`);
        if (!isRecord(item.values) || Object.values(item.values).some((v) => typeof v !== 'string')) {
          errors.push(`content.cases[${String(item.id)}].values 必须是字符串字典`);
        }
      }
      if (typeof defaultCase !== 'string' || !ids.has(defaultCase)) errors.push(`content.defaultCase「${String(defaultCase)}」未登记在 cases 中`);
    }
  }

  if (!isRecord(value.provenance)) {
    errors.push('provenance 必须是对象');
  } else {
    const p = value.provenance;
    if (!(TEMPLATE_SOURCE_KINDS as readonly string[]).includes(String(p.source))) errors.push(`provenance.source「${String(p.source)}」未登记`);
    if (typeof p.uri !== 'string' || !p.uri.trim()) errors.push('provenance.uri 不能为空');
    if (p.hash !== undefined && (typeof p.hash !== 'string' || !SHA256.test(p.hash))) errors.push('provenance.hash 必须是 sha256:<64 位十六进制>');
    if (!isRecord(p.license)) {
      errors.push('provenance.license 必须是对象');
    } else {
      if (typeof p.license.owner !== 'string' || !p.license.owner.trim()) errors.push('provenance.license.owner 不能为空');
      if (!(TEMPLATE_ENTITLEMENTS as readonly string[]).includes(String(p.license.entitlement))) errors.push(`provenance.license.entitlement「${String(p.license.entitlement)}」未登记`);
      if (p.license.terms !== undefined && typeof p.license.terms !== 'string') errors.push('provenance.license.terms 必须是字符串');
    }
  }

  if (!isRecord(value.contracts)) {
    errors.push('contracts 必须是对象');
  } else {
    if (value.contracts.shellSlots !== SUPPORTED_TEMPLATE_CONTRACTS.shellSlots) {
      errors.push(`contracts.shellSlots 必须是 ${SUPPORTED_TEMPLATE_CONTRACTS.shellSlots}，不兼容明确拒绝`);
    }
    if (value.contracts.assetPreview !== SUPPORTED_TEMPLATE_CONTRACTS.assetPreview) {
      errors.push(`contracts.assetPreview 必须是 ${SUPPORTED_TEMPLATE_CONTRACTS.assetPreview}，不兼容明确拒绝`);
    }
  }
  return { ok: errors.length === 0, errors };
}

export function entitlementRank(level: TemplateEntitlement): number {
  return TEMPLATE_ENTITLEMENTS.indexOf(level);
}

export function allowsEntitlement(granted: TemplateEntitlement, required: TemplateEntitlement): boolean {
  return entitlementRank(granted) >= entitlementRank(required);
}

/** 由坐标与案例拼出可复现的视图键；同一组坐标永远得到同一个键。 */
export function templateViewKey(coordinates: TemplateCoordinates, caseId: string): string {
  return [
    `shell=${coordinates.shell}`,
    `theme=${coordinates.theme}`,
    `mode=${coordinates.themeMode}`,
    `layout=${coordinates.pageLayout}`,
    `page=${coordinates.pageTemplate}`,
    `ends=${[...coordinates.ends].sort().join(',')}`,
    `case=${caseId}`,
  ].join('&');
}

/** 在实例坐标上做单维替换，仍走封闭维度校验；不合法返回错误，不静默降级。 */
export function recomposeCoordinates(
  base: TemplateCoordinates,
  patch: Partial<TemplateCoordinates>,
  dimensions: TemplateDimensions,
): TemplateValidationResult & { coordinates?: TemplateCoordinates } {
  const next: TemplateCoordinates = { ...base, ...patch, ends: patch.ends ?? base.ends };
  const result = validateTemplateCoordinates(next, dimensions);
  return result.ok ? { ok: true, errors: [], coordinates: next } : result;
}
