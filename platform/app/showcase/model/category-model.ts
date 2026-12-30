/** 品类（category）纯模型：类型、解析与查找，不读盘，服务端与客户端共用。 */
export interface CategoryClosedItem {
  readonly item: string;
  readonly owner: string;
}

export interface CategoryVariant {
  readonly asset: string;
  readonly role: string;
  readonly when: string;
}

export interface CategoryGate {
  readonly gate: string;
  readonly met: boolean;
  readonly evidence: string;
}

export interface CategoryDef {
  readonly id: string;
  readonly title: string;
  readonly problem: string;
  readonly sharedContract: string;
  readonly closed: readonly CategoryClosedItem[];
  readonly open: readonly string[];
  readonly variants: readonly CategoryVariant[];
  readonly promotion: readonly CategoryGate[];
}

export interface CategoryCatalog {
  readonly schema: string;
  readonly categories: readonly CategoryDef[];
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function parseCategory(raw: unknown): CategoryDef {
  if (!isRecord(raw)) throw new Error('品类条目必须是对象');
  const id = raw['id'];
  const title = raw['title'];
  const problem = raw['problem'];
  const sharedContract = raw['sharedContract'];
  if (typeof id !== 'string' || typeof title !== 'string' || typeof problem !== 'string' || typeof sharedContract !== 'string') {
    throw new Error('品类条目缺少 id / title / problem / sharedContract');
  }
  return {
    id,
    title,
    problem,
    sharedContract,
    closed: Array.isArray(raw['closed']) ? raw['closed'].map((item) => {
      if (!isRecord(item) || typeof item['item'] !== 'string' || typeof item['owner'] !== 'string') throw new Error(`品类 ${id} 的 closed 条目必须含 item 与 owner`);
      return { item: item['item'], owner: item['owner'] };
    }) : [],
    open: Array.isArray(raw['open']) ? raw['open'].filter((item): item is string => typeof item === 'string') : [],
    variants: Array.isArray(raw['variants']) ? raw['variants'].map((item) => {
      if (!isRecord(item) || typeof item['asset'] !== 'string' || typeof item['role'] !== 'string' || typeof item['when'] !== 'string') {
        throw new Error(`品类 ${id} 的 variants 条目必须含 asset / role / when`);
      }
      return { asset: item['asset'], role: item['role'], when: item['when'] };
    }) : [],
    promotion: Array.isArray(raw['promotion']) ? raw['promotion'].map((item) => {
      if (!isRecord(item) || typeof item['gate'] !== 'string' || typeof item['met'] !== 'boolean' || typeof item['evidence'] !== 'string') {
        throw new Error(`品类 ${id} 的 promotion 条目必须含 gate / met / evidence`);
      }
      return { gate: item['gate'], met: item['met'], evidence: item['evidence'] };
    }) : [],
  };
}

/** 按 id 取品类；找不到返回 undefined，不抛错，由页面决定如何呈现缺失。 */
export function findCategory(catalog: CategoryCatalog, id: string): CategoryDef | undefined {
  return catalog.categories.find((category) => category.id === id);
}
