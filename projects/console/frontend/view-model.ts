/** 前端视图模型：静态布局切片、目录树元数据与文档正文选择，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };
import type { SliceId, SliceMeta } from '../contracts/types.d.ts';

export interface TreeNode {
  path: string;
  kind: 'dir' | 'doc' | 'view';
  files: number;
  lines: number;
  children?: TreeNode[];
}

export interface DocSummary {
  id: string;
  label: string;
  group: string;
  path: string;
  length: number;
}

export interface ActiveDoc {
  id: string;
  label: string;
  path: string;
  body: string;
}

export interface ViewModel {
  title: string;
  slice: string;
  slices: SliceMeta[];
  directory: TreeNode[];
  docs: DocSummary[];
  activeDoc: ActiveDoc | null;
  notes: Record<string, string>;
  banner: string | null;
  error: string | null;
}

const SLICE_TITLES: Record<string, string> = CONSTANTS.SLICE_TITLES;
const SLICE_IDS = CONSTANTS.SLICES as SliceId[];

export function flattenNodes(nodes: TreeNode[], depth = 0): Array<TreeNode & { depth: number }> {
  return nodes.flatMap((node) => [{ ...node, depth }, ...flattenNodes(node.children ?? [], depth + 1)]);
}

export function selectDoc<T extends { id: string }>(docs: T[], id: string): T | null {
  return docs.find((doc) => doc.id === id) ?? docs[0] ?? null;
}

export function createViewModel(input: Omit<ViewModel, 'title' | 'slices'> & { slices?: SliceMeta[] | undefined }): ViewModel {
  return {
    ...input,
    title: CONSTANTS.PAGE_TITLE,
    slices: input.slices ?? SLICE_IDS.map((id) => ({ id, title: SLICE_TITLES[id] ?? id, metadataOnly: id === 'directory' })),
  };
}
