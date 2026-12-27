/** 独立产品 AI 开发控制面契约（只声明，无运行时逻辑）。ai-dev-control-plane 0.1.0：登记表校验 + 主题命中 + 上下文视图 + CLI。 */

export const REGISTRY_SCHEMA: 'kaiwu.ai-control-plane.registry/1';
export const VIEW_SCHEMA: 'kaiwu.ai-control-plane.view/1';
export const REGISTRY_FILE: string;
export const TOPIC_STATUSES: readonly ['accepted', 'proposed', 'contested'];
export const NON_AUTHORITATIVE_KINDS: readonly ['evidence', 'planning-snapshot', 'reference', 'navigation', 'superseded'];
export const DEFAULT_PROJECT_ROOT: string;

export interface RegistryTopic {
  readonly id: string;
  readonly title: string;
  readonly status: 'accepted' | 'proposed' | 'contested' | string;
  readonly owner: string;
  readonly keywords?: readonly string[];
  readonly conflict?: string;
  readonly note?: string;
}

export interface NonAuthoritativeEntry {
  readonly path: string;
  readonly kind: string;
  readonly note?: string;
}

export interface PendingDecision {
  readonly id: string;
  readonly summary: string;
  readonly refs?: readonly string[];
}

export interface ControlPlaneRegistry {
  readonly schema: string;
  readonly updatedAt: string;
  readonly purpose?: string | undefined;
  readonly topics: readonly RegistryTopic[];
  readonly nonAuthoritative: readonly NonAuthoritativeEntry[];
  readonly pending: readonly PendingDecision[];
}

export interface MatchedTopic {
  readonly id: string;
  readonly title: string;
  readonly status: string;
  readonly owner: string;
  readonly score: number;
}

export interface ContextView {
  readonly schema: 'kaiwu.ai-control-plane.view/1';
  readonly task: string | null;
  readonly registryFile: string;
  readonly matched: readonly MatchedTopic[];
  readonly allTopics: readonly RegistryTopic[];
  readonly pending: readonly PendingDecision[];
  readonly nextSteps: readonly string[];
}

export function isSafeRelativePath(rel: string): boolean;
export function loadRegistry(root: string, registryFile?: string): { registry: ControlPlaneRegistry | null; errors: string[] };
export function checkRegistry(root: string, registryFile?: string): string[];
export function matchTopics(registry: ControlPlaneRegistry, task: string): MatchedTopic[];
export function buildView(root: string, task: string | null, registryFile?: string): { view: ContextView | null; errors: string[] };
export function renderText(view: ContextView): string;
export function detectProjectRoot(startDir?: string): string;
export function parseCli(argv: readonly string[]): { task?: string; check?: boolean; root?: string; registry?: string; json?: boolean; help?: boolean; error?: string };
export function main(argv?: readonly string[], fallbackRoot?: string): number;
