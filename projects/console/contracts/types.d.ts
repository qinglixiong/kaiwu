/** 验收台（独立静态布局版）· 纯类型声明，无运行时逻辑。 */

export type ErrorCode =
  | 'NOT_FOUND' | 'BAD_JSON' | 'VALIDATION_FAILED' | 'METHOD_NOT_ALLOWED' | 'INTERNAL_ERROR';

export type SliceId = 'delivery' | 'contracts' | 'design' | 'workbench' | 'docs' | 'directory';
export type NodeKind = 'dir' | 'doc' | 'view';

export interface DirectoryNode {
  path: string;
  kind: NodeKind;
  files: number;
  lines: number;
  children?: DirectoryNode[];
}

export interface DocumentEntry {
  id: string;
  label: string;
  group: string;
  path: string;
  kind: 'doc';
  body: string;
}

export interface SliceMeta {
  id: SliceId;
  title: string;
  metadataOnly: boolean;
}

export interface Notes {
  [docId: string]: string;
}

export interface ApiOk<T> {
  ok: true;
  data: T;
}

export interface ApiErrorBody {
  ok: false;
  error: { code: ErrorCode; message: string };
}

export interface HealthData {
  status: 'ok';
  service: string;
  slices: number;
  documents: number;
  directoryMetadataOnly: boolean;
}
