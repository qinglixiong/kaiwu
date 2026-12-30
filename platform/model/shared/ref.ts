/** ModelRef 的构造、字符串编码、解析与校验（纯函数）。 */
import { MODEL_GROUPS, type ModelGroup, type ModelRef, type SourceRef, type ModelMeta } from './types.ts';

const KIND_PATTERN = /^[A-Z][A-Za-z0-9]*$/;
const NAME_PATTERN = /^[a-z0-9][a-z0-9._-]*$/;

export function isModelGroup(value: unknown): value is ModelGroup {
  return typeof value === 'string' && (MODEL_GROUPS as readonly string[]).includes(value);
}

/** 规范键：`group/kind/name`，例如 `frontend/Component/button`。 */
export function modelRefKey(ref: ModelRef): string {
  return `${ref.group}/${ref.kind}/${ref.name}`;
}

export const formatModelRef = modelRefKey;

export function modelRef(group: ModelGroup, kind: string, name: string): ModelRef {
  return { group, kind, name };
}

export function parseModelRef(key: string): ModelRef {
  const parts = key.split('/');
  if (parts.length !== 3 || !isModelGroup(parts[0])) {
    throw new TypeError(`非法模型引用：${key}（应为 group/Kind/name 三段）`);
  }
  const [, kind, name] = parts as [string, string, string];
  if (!KIND_PATTERN.test(kind) || !NAME_PATTERN.test(name)) {
    throw new TypeError(`非法模型引用名称：${key}`);
  }
  return { group: parts[0] as ModelGroup, kind, name };
}

export function equalModelRef(a: ModelRef, b: ModelRef): boolean {
  return a.group === b.group && a.kind === b.kind && a.name === b.name;
}

export function modelRefErrors(ref: unknown): string[] {
  if (!ref || typeof ref !== 'object') return ['ref 必须是对象'];
  const r = ref as Partial<ModelRef>;
  const errors: string[] = [];
  if (!isModelGroup(r.group)) errors.push(`未知领域分组：${String(r.group)}`);
  if (typeof r.kind !== 'string' || !KIND_PATTERN.test(r.kind)) errors.push(`kind 必须是 PascalCase 英文名：${String(r.kind)}`);
  if (typeof r.name !== 'string' || !NAME_PATTERN.test(r.name)) errors.push(`name 必须是小写标识：${String(r.name)}`);
  return errors;
}

export function isValidRepoPath(path: string): boolean {
  if (!path.trim() || path.startsWith('/') || path.startsWith('\\')) return false;
  const segments = path.split(/[\\/]+/);
  return segments.every((seg) => seg !== '..' && seg !== '.' && seg.length > 0);
}

export function metaErrors(meta: unknown): string[] {
  if (!meta || typeof meta !== 'object') return ['meta 必须是对象'];
  const m = meta as Partial<ModelMeta>;
  const errors = modelRefErrors(m.ref);
  if (m.layer !== 'specification' && m.layer !== 'realization') errors.push(`非法 layer：${String(m.layer)}`);
  if (m.status !== 'available' && m.status !== 'reserved') errors.push(`非法 status：${String(m.status)}`);
  if (typeof m.label !== 'string' || !m.label.trim()) errors.push('label 不能为空');
  if (typeof m.summary !== 'string' || !m.summary.trim()) errors.push('summary 不能为空');
  if (typeof m.businessMeaning !== 'string' || !m.businessMeaning.trim()) errors.push('businessMeaning（人话业务含义）不能为空');
  if (typeof m.useWhen !== 'string' || !m.useWhen.trim()) errors.push('useWhen（适用边界）不能为空');
  const source = m.source as SourceRef | undefined;
  if (!source || typeof source.path !== 'string' || !isValidRepoPath(source.path)) {
    errors.push('source.path 必须是仓库内相对路径（不允许绝对路径或 .. 越界）');
  }
  return errors;
}
