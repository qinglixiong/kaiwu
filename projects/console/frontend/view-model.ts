/** 前端视图模型：静态布局切片、目录树元数据与文档正文选择，纯函数。 */
import CONSTANTS from '../contracts/constants.json' with { type: 'json' };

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

export interface ViewModel {
  title: string;
  slice: string;
  slices: Array<{ id: string; title: string; metadataOnly: boolean }>;
  directory: TreeNode[];
  docs: DocSummary[];
  activeDoc: { id: string; label: string; path: string; body: string } | null;
  notes: Record<string, string>;
  banner: string | null;
  error: string | null;
}

export function flattenNodes(nodes: TreeNode[], depth = 0): Array<TreeNode & { depth: number }> {
  return nodes.flatMap((node) => [{ ...node, depth }, ...flattenNodes(node.children ?? [], depth + 1)]);
}

export function selectDoc(docs: DocSummary[], id: string): DocSummary | null {
  return docs.find((doc) => doc.id === id) ?? docs[0] ?? null;
}

export function createViewModel(input: Omit<ViewModel, 'title' | 'slices'>): ViewModel {
  return {
    ...input,
    title: CONSTANTS.PAGE_TITLE,
    slices: CONSTANTS.SLICES.map((id) => ({ id, title: CONSTANTS.SLICE_TITLES[id], metadataOnly: id === 'directory' })),
  };
}
