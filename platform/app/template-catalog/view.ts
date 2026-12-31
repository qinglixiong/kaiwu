/**
 * 模板目录的纯视图侧：维度派生与坐标重组只依赖平台投影与契约，不触碰 Node/DOM。
 * 资产装载（local-fs 等源适配器）在服务端 load 阶段完成，再以实例数组传给视图。
 */
import { ASSET_PREVIEW_ENDS, ASSET_PREVIEW_THEMES } from '../../public/contracts/asset-preview/src/index.ts';
import {
  TEMPLATE_PAGE_LAYOUTS,
  recomposeCoordinates,
  type TemplateCase,
  type TemplateCoordinates,
  type TemplateDimensions,
  type TemplateInstance,
  type TemplateValidationResult,
} from '../../public/contracts/template-instance/src/index.ts';
import type { AssetProjection } from '../showcase/model/projection.ts';

/** 封闭维度表只由平台投影与预览契约派生，实例不得反向扩充维度。 */
export function dimensionsOf(projection: AssetProjection): TemplateDimensions {
  return {
    shell: new Set(projection.shells.map((shell) => shell.id)),
    theme: new Set(projection.themes.map((theme) => theme.id)),
    themeMode: new Set(ASSET_PREVIEW_THEMES),
    pageLayout: new Set(TEMPLATE_PAGE_LAYOUTS),
    pageTemplate: new Set(projection.pageTemplates.map((template) => template.id)),
    end: new Set(ASSET_PREVIEW_ENDS),
  };
}

export interface TemplateViewResolution extends TemplateValidationResult {
  instance?: TemplateInstance;
  caseItem?: TemplateCase;
  coordinates?: TemplateCoordinates;
}

/** 由实例 ID + 案例 ID + 坐标补丁解析可复现视图；组合非法返回明确错误。 */
export function resolveTemplateView(options: {
  instances: readonly TemplateInstance[];
  dimensions: TemplateDimensions;
  instanceId?: string | undefined;
  caseId?: string | undefined;
  coordinatesPatch?: Partial<TemplateCoordinates>;
}): TemplateViewResolution {
  const { instances, dimensions, instanceId, caseId, coordinatesPatch } = options;
  const instance = instanceId === undefined || instanceId === ''
    ? instances[0]
    : instances.find((item) => item.id === instanceId);
  if (instance === undefined) return { ok: false, errors: [`模板实例不存在：${instanceId ?? ''}`] };
  const caseItem = instance.content.cases.find((item) => item.id === (caseId ?? instance.content.defaultCase));
  if (caseItem === undefined) return { ok: false, errors: [`案例不存在：${caseId ?? instance.content.defaultCase}`] };
  const resolved = coordinatesPatch === undefined
    ? { ok: true, errors: [] as readonly string[], coordinates: instance.coordinates }
    : recomposeCoordinates(instance.coordinates, coordinatesPatch, dimensions);
  if (!resolved.ok || resolved.coordinates === undefined) {
    return { ok: false, errors: resolved.errors.length > 0 ? resolved.errors : ['坐标解析失败'] };
  }
  return { ok: true, errors: [], instance, caseItem, coordinates: resolved.coordinates };
}
