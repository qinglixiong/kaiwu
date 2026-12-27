import type { Diagnostic, Result } from '../../shared/types/index.js';
import type { HostCapabilityProfile } from '../types/index.js';
import type {
  CapabilityKeyEntry,
  HostCapabilityFeatureEntry,
  HostCapabilityProtocolEntry,
  HostCapabilityProvideEntry,
  HostCapabilitySecurityEntry,
  ProtocolEntry,
  SecurityConstraintEntry,
} from './schema-types.ts';
import type { HostCapabilityRegistry } from './registry.ts';
import { validateHostCapabilityProfile } from './validate.ts';
import { verifyHostCapabilityProfileDigest } from './node/digest.ts';

export type Necessity = 'required' | 'optional';
export type DemandMode = 'per-invocation' | 'sustained' | 'peak' | 'burst';
export type Relation = 'serial' | 'parallel';
export type DemandScope = 'per-instance' | 'per-deployment';
export type DemandSubject = 'invocation' | 'instance' | 'deployment' | { sharedPool: string };
export type CapabilityState = HostCapabilityProvideEntry['state'];
export type Basis = HostCapabilityProvideEntry['basis'];
export type CompatibilityOutcome = 'compatible' | 'incompatible' | 'unknown';
export type RequirementOutcome = 'satisfied' | 'violated' | 'unknown';

export type CompatibilityReasonCode =
  | 'CAPABILITY_UNSUPPORTED'
  | 'CAPABILITY_NOT_APPLICABLE'
  | 'CAPABILITY_UNDECLARED'
  | 'CAPABILITY_UNMEASURED'
  | 'BASIS_UNACCEPTED'
  | 'DEMAND_EXCEEDS_PROVIDED'
  | 'REPLICAS_EXCEEDED'
  | 'FEATURE_MISSING'
  | 'PROTOCOL_VERSION_TOO_LOW'
  | 'SECURITY_CONSTRAINT_UNMET';

export type InputRejectCode =
  | 'RES_UNKNOWN_KEY'
  | 'RES_UNKNOWN_FEATURE'
  | 'RES_UNKNOWN_PROTOCOL'
  | 'RES_UNKNOWN_SECURITY_CONSTRAINT'
  | 'RES_UNIT_MISMATCH'
  | 'RES_MODE_NOT_ALLOWED'
  | 'RES_SUBJECT_NOT_ALLOWED'
  | 'RES_POOL_UNDECLARED'
  | 'RES_POOL_KEY_MISMATCH'
  | 'RES_POOL_EMPTY'
  | 'RES_POOL_SELF_REFERENCE'
  | 'RES_CALL_GRAPH_CYCLE'
  | 'RES_ORPHAN_COMPONENT'
  | 'RES_NON_AGGREGATABLE_PARALLEL'
  | 'RES_DUPLICATE_DEMAND'
  | 'RES_NEGATIVE_AMOUNT'
  | 'RES_INVALID_MAX_CALLS'
  | 'RES_CONFLICTING_SECURITY_REQUIREMENT';

export interface ResourceDemand {
  key: string;
  necessity: Necessity;
  amount: number;
  unit: string;
  mode: DemandMode;
  subject: DemandSubject;
  relation?: Relation;
  scope: DemandScope;
}

export interface RuntimeComponent {
  componentId: string;
  resourceDemands?: ResourceDemand[];
}

export interface EntryPoint {
  entryId: string;
  componentId: string;
  kind?: string;
}

export interface CallEdge {
  from: string;
  to: string;
  sync: boolean;
  parallel?: boolean;
  maxCalls?: number;
}

export interface SharedPool {
  poolId: string;
  key: string;
  hostBounded: boolean;
}

export interface RuntimeDefinition {
  entryPoints: EntryPoint[];
  components: RuntimeComponent[];
  calls?: CallEdge[];
  sharedPools?: SharedPool[];
}

export interface HostRequirements {
  resourceDemands?: ResourceDemand[];
  features?: string[];
  protocols?: Array<{ protocol: string; minVersion: string }>;
  securityRequirements?: Array<{ constraint: string; value: string | number | boolean }>;
  securityAdvisories?: Array<{ constraint: string; recommended?: string | number | boolean }>;
}

export interface CompatibilityRequest {
  runtimeDefinition: RuntimeDefinition;
  hostRequirements?: HostRequirements;
  sizing?: { replicas?: number };
  artifacts?: Array<{ artifactId: string; sizeBytes: number }>;
}

export interface CompatibilityOptions {
  /** When true, a profile whose profileDigest does not match its self-excluded canonical JSON is rejected. */
  verifyProfileDigest?: boolean;
}

export interface ProvidedView {
  state: CapabilityState;
  basis?: Basis;
  value?: string | number | boolean;
}

export interface CompatibilityResultEntry {
  key: string;
  domain: string;
  necessity: Necessity;
  demand: { value: number | string | boolean | null; sources: string[]; unit?: string };
  provided: ProvidedView | null;
  outcome: RequirementOutcome;
  reasonCode: CompatibilityReasonCode | null;
}

export interface CompatibilityWarning {
  code: string;
  key?: string;
  domain?: string;
  message: string;
}

export interface CompatibilityAdvisory {
  constraint: string;
  outcome: 'unsatisfied' | 'unknown' | 'unsupported';
  reasonCode: CompatibilityReasonCode;
  message: string;
  recommended?: string | number | boolean;
  provided?: string | number | boolean;
}

export interface CompatibilityReport {
  outcome: CompatibilityOutcome;
  results: CompatibilityResultEntry[];
  warnings: CompatibilityWarning[];
  advisories: CompatibilityAdvisory[];
  assumptions: string[];
}

interface NormalizedDemand {
  key: string;
  necessity: Necessity;
  amount: number;
  mode: DemandMode;
  subject: DemandSubject;
  relation: Relation;
  scope: DemandScope;
  source: string;
}

interface DemandEvaluationInput {
  key: string;
  demandValue: number;
  domain: string;
  necessity: Necessity;
  sources: string[];
  catalogKey: CapabilityKeyEntry;
}

interface InvocationNodeValue {
  value: number;
  hasDemand: boolean;
  hasRequiredDemand: boolean;
  sources: string[];
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return [...diagnostics].sort((a, b) => compareText(a.pointer ?? '', b.pointer ?? '') || compareText(a.code, b.code) || compareText(a.message, b.message));
}

function diagnostic(code: string, message: string, pointer?: string, remediation?: string): Diagnostic {
  return {
    code,
    severity: 'error',
    message,
    ...(pointer === undefined ? {} : { pointer }),
    ...(remediation === undefined ? {} : { remediation }),
  };
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function subjectKey(subject: DemandSubject): string | null {
  if (typeof subject === 'string') return subject;
  if (typeof subject === 'object' && subject !== null && typeof subject.sharedPool === 'string' && subject.sharedPool.length > 0) {
    return 'pool:' + subject.sharedPool;
  }
  return null;
}

function combineGroup(values: Array<{ value: number; relation: Relation }>): number {
  let serialMax = 0;
  let parallelSum = 0;
  let hasSerial = false;
  let hasParallel = false;
  for (const item of values) {
    if (item.relation === 'parallel') {
      hasParallel = true;
      parallelSum += item.value;
    } else {
      hasSerial = true;
      serialMax = Math.max(serialMax, item.value);
    }
  }
  if (hasSerial && hasParallel) return serialMax + parallelSum;
  if (hasParallel) return parallelSum;
  return serialMax;
}

function providedView(entry: HostCapabilityProvideEntry | HostCapabilityFeatureEntry | HostCapabilityProtocolEntry | HostCapabilitySecurityEntry | undefined): ProvidedView | null {
  if (entry === undefined) return null;
  const view: ProvidedView = { state: entry.state };
  if (entry.basis !== undefined) view.basis = entry.basis;
  if ('value' in entry && entry.value !== undefined) view.value = entry.value;
  if ('version' in entry && typeof entry.version === 'string') view.value = entry.version;
  return view;
}

function basisDecision(
  entry: { state: CapabilityState; basis?: Basis; documented?: boolean },
  acceptUnverifiedBasis: boolean,
  onAcceptedDocumented: () => void,
): 'trusted' | 'unaccepted' {
  if (entry.state !== 'supported') return 'trusted';
  if (entry.basis === 'measured' || entry.basis === 'attested') return 'trusted';
  if (entry.basis === 'documented' && entry.documented === true && acceptUnverifiedBasis) {
    onAcceptedDocumented();
    return 'trusted';
  }
  return 'unaccepted';
}

function compareNumeric(demand: number, provided: number, ops: readonly string[]): boolean {
  if (ops.includes('equals')) return demand === provided;
  if (ops.includes('atMost')) return demand >= provided;
  return demand <= provided;
}

function evaluateCapability(
  input: DemandEvaluationInput,
  profileProvides: ReadonlyMap<string, HostCapabilityProvideEntry>,
  warnings: CompatibilityWarning[],
): CompatibilityResultEntry {
  const entry = profileProvides.get(input.key);
  const base: CompatibilityResultEntry = {
    key: input.key,
    domain: input.domain,
    necessity: input.necessity,
    demand: {
      value: input.demandValue,
      sources: [...input.sources].sort(compareText),
      unit: input.catalogKey.unit,
    },
    provided: providedView(entry),
    outcome: 'unknown',
    reasonCode: null,
  };
  if (entry === undefined) return { ...base, reasonCode: 'CAPABILITY_UNDECLARED' };
  if (entry.state === 'undeclared') return { ...base, reasonCode: 'CAPABILITY_UNDECLARED' };
  if (entry.state === 'unmeasured' || entry.state === 'unmeasurable') return { ...base, reasonCode: 'CAPABILITY_UNMEASURED' };
  if (entry.state === 'unsupported') return { ...base, outcome: 'violated', reasonCode: 'CAPABILITY_UNSUPPORTED' };
  if (entry.state === 'not-applicable') return { ...base, outcome: 'violated', reasonCode: 'CAPABILITY_NOT_APPLICABLE' };

  const basis = basisDecision(entry, input.catalogKey.acceptUnverifiedBasis, () => {
    warnings.push({
      code: 'UNVERIFIED_BASIS_ACCEPTED',
      key: input.key,
      domain: input.domain,
      message: `能力键 ${input.key} 接受 documented 依据并已记录警告。`,
    });
  });
  if (basis === 'unaccepted') return { ...base, reasonCode: 'BASIS_UNACCEPTED' };
  if (!isFiniteNumber(entry.value)) return { ...base, reasonCode: 'CAPABILITY_UNMEASURED' };
  if (compareNumeric(input.demandValue, entry.value, input.catalogKey.ops)) {
    return { ...base, outcome: 'satisfied', reasonCode: null };
  }
  return { ...base, outcome: 'violated', reasonCode: 'DEMAND_EXCEEDS_PROVIDED' };
}

interface ParsedVersion {
  parts: [number, number, number];
  prerelease: string[];
}

function parseVersion(version: string, scheme: 'semver' | 'major-minor'): ParsedVersion | null {
  if (scheme === 'major-minor') {
    const match = /^(\d+)\.(\d+)$/.exec(version);
    if (match === null) return null;
    return { parts: [Number(match[1]), Number(match[2]), 0], prerelease: [] };
  }
  const match = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(version);
  if (match === null) return null;
  return {
    parts: [Number(match[1]), Number(match[2]), Number(match[3])],
    prerelease: match[4] === undefined ? [] : match[4].split('.'),
  };
}

function compareParsedVersion(a: ParsedVersion, b: ParsedVersion): number {
  for (let index = 0; index < 3; index += 1) {
    const left = a.parts[index] ?? 0;
    const right = b.parts[index] ?? 0;
    if (left !== right) return left < right ? -1 : 1;
  }
  if (a.prerelease.length === 0 && b.prerelease.length === 0) return 0;
  if (a.prerelease.length === 0) return 1;
  if (b.prerelease.length === 0) return -1;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const left = a.prerelease[index];
    const right = b.prerelease[index];
    if (left === undefined) return -1;
    if (right === undefined) return 1;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) {
      const l = Number(left);
      const r = Number(right);
      if (l !== r) return l < r ? -1 : 1;
    } else if (leftNumeric !== rightNumeric) {
      return leftNumeric ? -1 : 1;
    } else if (left !== right) {
      return left < right ? -1 : 1;
    }
  }
  return 0;
}

function securityValueRank(entry: SecurityConstraintEntry, value: string | number | boolean): number {
  if (entry.valueType === 'semver' && typeof value === 'string') {
    const parsed = parseVersion(value, 'semver');
    return parsed === null ? Number.NaN : parsed.parts[0] * 1_000_000 + parsed.parts[1] * 1_000 + parsed.parts[2];
  }
  if (entry.valueType === 'boolean' && typeof value === 'boolean') return value ? 1 : 0;
  if (entry.valueType === 'semver') return Number.NaN;
  if (entry.allowedValues !== undefined) {
    const index = entry.allowedValues.indexOf(value);
    return index === -1 ? Number.NaN : index;
  }
  return Number.NaN;
}

function satisfiesSecurityConstraint(entry: SecurityConstraintEntry, required: string | number | boolean, provided: string | number | boolean): boolean {
  if (entry.valueType === 'semver') {
    if (typeof required !== 'string' || typeof provided !== 'string') return false;
    const left = parseVersion(provided, 'semver');
    const right = parseVersion(required, 'semver');
    if (left === null || right === null) return false;
    const comparison = compareParsedVersion(left, right);
    if (entry.comparator === 'equals') return comparison === 0;
    return comparison >= 0;
  }
  if (entry.valueType === 'boolean') {
    if (typeof required !== 'boolean' || typeof provided !== 'boolean') return false;
    if (entry.comparator === 'equals') return provided === required;
    return provided === true || required === false;
  }
  if (entry.valueType === 'string') {
    if (typeof required !== 'string' || typeof provided !== 'string') return false;
    if (entry.comparator === 'inSet') {
      return entry.allowedValues !== undefined && entry.allowedValues.includes(provided) && entry.allowedValues.includes(required);
    }
    if (entry.comparator === 'atLeast') return provided >= required;
    return provided === required;
  }
  // enum: use the declared allowedValues order as the strength ranking.
  const requiredRank = securityValueRank(entry, required);
  const providedRank = securityValueRank(entry, provided);
  if (Number.isNaN(requiredRank) || Number.isNaN(providedRank)) return false;
  if (entry.comparator === 'equals') return providedRank === requiredRank;
  return providedRank >= requiredRank;
}

/**
 * Merge two hard security requirement values for the same constraint into the strictest one.
 *
 * `atLeast` requirements are totally ordered by the comparator's own ranking, so duplicates collapse
 * to the strictest value and the verdict becomes independent of input order. `equals` and `inSet`
 * requirements pin an exact value, so two different values cannot both hold: those (and values the
 * comparator cannot rank) return `undefined` and the caller rejects the input instead of silently
 * keeping whichever value came first.
 */
function strictestSecurityValue(
  entry: SecurityConstraintEntry,
  current: string | number | boolean,
  next: string | number | boolean,
): string | number | boolean | undefined {
  if (current === next) return current;
  if (entry.comparator !== 'atLeast') return undefined;
  if (entry.valueType === 'semver') {
    if (typeof current !== 'string' || typeof next !== 'string') return undefined;
    const parsedCurrent = parseVersion(current, 'semver');
    const parsedNext = parseVersion(next, 'semver');
    if (parsedCurrent === null || parsedNext === null) return undefined;
    return compareParsedVersion(parsedNext, parsedCurrent) > 0 ? next : current;
  }
  if (entry.valueType === 'boolean') {
    if (typeof current !== 'boolean' || typeof next !== 'boolean') return undefined;
    return current === true ? current : next;
  }
  if (entry.valueType === 'enum') {
    const currentRank = securityValueRank(entry, current);
    const nextRank = securityValueRank(entry, next);
    if (Number.isNaN(currentRank) || Number.isNaN(nextRank)) return undefined;
    return nextRank > currentRank ? next : current;
  }
  if (typeof current !== 'string' || typeof next !== 'string') return undefined;
  // string atLeast uses the same lexicographic ordering as satisfiesSecurityConstraint.
  return next > current ? next : current;
}

function evaluateSecurityBase(
  constraintEntry: SecurityConstraintEntry,
  requiredValue: string | number | boolean,
  profileEntry: HostCapabilitySecurityEntry | undefined,
  warnings: CompatibilityWarning[],
): { outcome: RequirementOutcome; reasonCode: CompatibilityReasonCode | null; provided: ProvidedView | null } {
  if (profileEntry === undefined) return { outcome: 'unknown', reasonCode: 'CAPABILITY_UNDECLARED', provided: null };
  const provided = providedView(profileEntry);
  if (profileEntry.state === 'undeclared') return { outcome: 'unknown', reasonCode: 'CAPABILITY_UNDECLARED', provided };
  if (profileEntry.state === 'unmeasured' || profileEntry.state === 'unmeasurable') return { outcome: 'unknown', reasonCode: 'CAPABILITY_UNMEASURED', provided };
  if (profileEntry.state === 'unsupported' || profileEntry.state === 'not-applicable') {
    return { outcome: 'violated', reasonCode: 'SECURITY_CONSTRAINT_UNMET', provided };
  }
  const basis = basisDecision(profileEntry, false, () => {
    warnings.push({ code: 'UNVERIFIED_BASIS_ACCEPTED', key: `security:${constraintEntry.constraint}`, message: '安全约束不接受未验证依据。' });
  });
  if (basis === 'unaccepted') return { outcome: 'unknown', reasonCode: 'BASIS_UNACCEPTED', provided };
  if (profileEntry.value === undefined) return { outcome: 'unknown', reasonCode: 'CAPABILITY_UNMEASURED', provided };
  if (!satisfiesSecurityConstraint(constraintEntry, requiredValue, profileEntry.value)) {
    return { outcome: 'violated', reasonCode: 'SECURITY_CONSTRAINT_UNMET', provided };
  }
  return { outcome: 'satisfied', reasonCode: null, provided };
}

/**
 * Compute compatibility per A1 §5.4–5.7:
 * - CPU time (additive-time) is summed across sync parallel branches; never max.
 * - elapsed-time maxes parallel branches; space sums parallel invocation branches.
 * - unknown host basis/state never becomes satisfied.
 * - securityRequirements are hard; securityAdvisories only produce advisory entries.
 */
export function computeCompatibility(
  request: CompatibilityRequest,
  profile: HostCapabilityProfile,
  registry: HostCapabilityRegistry,
  options: CompatibilityOptions = {},
): Result<CompatibilityReport> {
  const validation = validateHostCapabilityProfile(profile);
  if (!validation.ok) return { ok: false, diagnostics: validation.diagnostics };
  if (options.verifyProfileDigest === true && !verifyHostCapabilityProfileDigest(profile as unknown as Record<string, unknown>)) {
    return {
      ok: false,
      diagnostics: [diagnostic('PROFILE_DIGEST_MISMATCH', 'Host Capability Profile 的 profileDigest 与剥离自身字段后的重算结果不一致。', '/profileDigest')],
    };
  }

  const diagnostics: Diagnostic[] = [];
  const reject = (code: InputRejectCode | string, message: string, pointer?: string): void => {
    diagnostics.push(diagnostic(code, message, pointer));
  };

  // ---- Resolve profile entries against registries (unknown ids are input errors) ----
  const profileProvides = new Map<string, HostCapabilityProvideEntry>();
  profile.provides.forEach((entry, index) => {
    if (!registry.keyByKey.has(entry.key)) {
      reject('RES_UNKNOWN_KEY', `画像中的能力键未在 capability-keys.json 登记：${entry.key}`, `/provides/${index}/key`);
    }
    profileProvides.set(entry.key, entry);
  });
  const profileFeatures = new Map<string, HostCapabilityFeatureEntry>();
  profile.features.forEach((entry, index) => {
    if (!registry.featureById.has(entry.id)) {
      reject('RES_UNKNOWN_FEATURE', `画像中的 feature 未在 feature-keys.json 登记：${entry.id}`, `/features/${index}/id`);
    }
    profileFeatures.set(entry.id, entry);
  });
  const profileProtocols = new Map<string, HostCapabilityProtocolEntry>();
  profile.protocols.forEach((entry, index) => {
    if (!registry.protocolByName.has(entry.protocol)) {
      reject('RES_UNKNOWN_PROTOCOL', `画像中的 protocol 未在 protocol-registry.json 登记：${entry.protocol}`, `/protocols/${index}/protocol`);
    }
    profileProtocols.set(entry.protocol, entry);
  });
  const profileSecurity = new Map<string, HostCapabilitySecurityEntry>();
  profile.security.forEach((entry, index) => {
    if (!registry.constraintByName.has(entry.constraint)) {
      reject('RES_UNKNOWN_SECURITY_CONSTRAINT', `画像中的安全约束未在 security-constraint-registry.json 登记：${entry.constraint}`, `/security/${index}/constraint`);
    }
    profileSecurity.set(entry.constraint, entry);
  });

  const runtime = request.runtimeDefinition;
  const components = runtime.components ?? [];
  const entryPoints = runtime.entryPoints ?? [];
  const calls = runtime.calls ?? [];
  const pools = runtime.sharedPools ?? [];
  const hostRequirements: HostRequirements = request.hostRequirements ?? {};

  const componentIds = new Set(components.map((component) => component.componentId));
  for (const [index, entryPoint] of entryPoints.entries()) {
    if (!componentIds.has(entryPoint.componentId)) {
      reject('RES_ORPHAN_COMPONENT', `入口 ${entryPoint.entryId} 指向不存在的组件 ${entryPoint.componentId}`, `/runtimeDefinition/entryPoints/${index}/componentId`);
    }
  }
  const poolById = new Map<string, SharedPool & { index: number }>();
  pools.forEach((pool, index) => {
    if (poolById.has(pool.poolId)) {
      reject('RES_POOL_KEY_MISMATCH', `共享池 id 重复：${pool.poolId}`, `/runtimeDefinition/sharedPools/${index}/poolId`);
      return;
    }
    poolById.set(pool.poolId, { ...pool, index });
    const keyEntry = registry.keyByKey.get(pool.key);
    if (keyEntry === undefined) {
      reject('RES_UNKNOWN_KEY', `共享池引用了未登记能力键：${pool.key}`, `/runtimeDefinition/sharedPools/${index}/key`);
    } else if (!keyEntry.subjects.includes('pool')) {
      reject('RES_SUBJECT_NOT_ALLOWED', `能力键 ${pool.key} 不允许 pool 聚合域`, `/runtimeDefinition/sharedPools/${index}/key`);
    }
  });

  // ---- Validate calls, sync cycles and reachability ----
  const syncAdjacency = new Map<string, string[]>();
  const allAdjacency = new Map<string, string[]>();
  const addEdge = (map: Map<string, string[]>, from: string, to: string): void => {
    const list = map.get(from) ?? [];
    list.push(to);
    map.set(from, list);
  };
  for (const [index, call] of calls.entries()) {
    if (call.maxCalls !== undefined && call.maxCalls !== null
      && (typeof call.maxCalls !== 'number' || !Number.isFinite(call.maxCalls) || !Number.isInteger(call.maxCalls) || call.maxCalls < 1)) {
      reject('RES_INVALID_MAX_CALLS', `调用边 ${call.from} → ${call.to} 的 maxCalls 必须是大于等于 1 的整数（当前 ${String(call.maxCalls)}）。`, `/runtimeDefinition/calls/${index}/maxCalls`);
    }
    if (!componentIds.has(call.from) || !componentIds.has(call.to)) {
      reject('RES_ORPHAN_COMPONENT', `调用边 ${call.from} → ${call.to} 引用了不存在的组件`, `/runtimeDefinition/calls/${index}`);
      continue;
    }
    addEdge(allAdjacency, call.from, call.to);
    if (call.sync) addEdge(syncAdjacency, call.from, call.to);
  }
  const revisit = new Set<string>();
  const visiting = new Set<string>();
  let hasCycle = false;
  const visit = (componentId: string): void => {
    if (hasCycle) return;
    if (visiting.has(componentId)) {
      hasCycle = true;
      return;
    }
    if (revisit.has(componentId)) return;
    visiting.add(componentId);
    for (const next of syncAdjacency.get(componentId) ?? []) visit(next);
    visiting.delete(componentId);
    revisit.add(componentId);
  };
  for (const componentId of componentIds) visit(componentId);
  if (hasCycle) reject('RES_CALL_GRAPH_CYCLE', '同步调用图中存在环。', '/runtimeDefinition/calls');

  const reachable = new Set<string>();
  const queue: string[] = [];
  for (const entryPoint of entryPoints) {
    if (!componentIds.has(entryPoint.componentId)) continue;
    if (!reachable.has(entryPoint.componentId)) {
      reachable.add(entryPoint.componentId);
      queue.push(entryPoint.componentId);
    }
  }
  while (queue.length > 0) {
    const current = queue.shift();
    if (current === undefined) break;
    for (const next of allAdjacency.get(current) ?? []) {
      if (!reachable.has(next)) {
        reachable.add(next);
        queue.push(next);
      }
    }
  }
  components.forEach((component, index) => {
    if (!reachable.has(component.componentId)) {
      reject('RES_ORPHAN_COMPONENT', `组件 ${component.componentId} 不可从任何入口到达。`, `/runtimeDefinition/components/${index}/componentId`);
    }
  });

  // ---- Validate resource demands and build normalized lists ----
  const componentDemands = new Map<string, NormalizedDemand[]>();
  const hostDemands: NormalizedDemand[] = [];
  const poolMemberCount = new Map<string, number>();

  const validateDemands = (demands: readonly ResourceDemand[] | undefined, owner: string, pointerBase: string, sink: NormalizedDemand[]): void => {
    if (demands === undefined) return;
    const seen = new Set<string>();
    demands.forEach((demand, index) => {
      const pointer = `${pointerBase}/${index}`;
      const keyEntry = registry.keyByKey.get(demand.key);
      if (keyEntry === undefined) {
        reject('RES_UNKNOWN_KEY', `需求引用了未登记能力键：${demand.key}`, `${pointer}/key`);
        return;
      }
      if (demand.unit !== keyEntry.unit) {
        reject('RES_UNIT_MISMATCH', `需求单位 ${demand.unit} 与目录登记单位 ${keyEntry.unit} 不一致。`, `${pointer}/unit`);
      }
      if (!isFiniteNumber(demand.amount) || demand.amount < 0) {
        reject('RES_NEGATIVE_AMOUNT', '需求 amount 必须是非负有限数值。', `${pointer}/amount`);
      }
      if (keyEntry.providedOnly) {
        reject('RES_SUBJECT_NOT_ALLOWED', `能力键 ${demand.key} 只由宿主提供，不可作为需求键。`, `${pointer}/key`);
        return;
      }
      if (!keyEntry.demandModes.includes(demand.mode)) {
        reject('RES_MODE_NOT_ALLOWED', `需求 mode ${demand.mode} 不被能力键 ${demand.key} 允许。`, `${pointer}/mode`);
      }
      if (demand.relation === 'parallel' && !keyEntry.aggregatable) {
        reject('RES_NON_AGGREGATABLE_PARALLEL', `能力键 ${demand.key} 不可聚合，不能标记为 parallel。`, `${pointer}/relation`);
      }
      if (demand.scope !== 'per-instance' && demand.scope !== 'per-deployment') {
        reject('RES_SUBJECT_NOT_ALLOWED', '需求 scope 必须为 per-instance 或 per-deployment。', `${pointer}/scope`);
      }
      const normalizedSubjectKey = subjectKey(demand.subject);
      if (normalizedSubjectKey === null) {
        reject('RES_SUBJECT_NOT_ALLOWED', '需求 subject 形状不合法。', `${pointer}/subject`);
        return;
      }
      if (typeof demand.subject === 'string') {
        if (!keyEntry.subjects.includes(demand.subject)) {
          reject('RES_SUBJECT_NOT_ALLOWED', `能力键 ${demand.key} 不允许 subject ${demand.subject}。`, `${pointer}/subject`);
        }
      } else {
        const poolId = demand.subject.sharedPool;
        const pool = poolById.get(poolId);
        if (pool === undefined) {
          reject('RES_POOL_UNDECLARED', `需求引用了未声明的共享池：${poolId}`, `${pointer}/subject/sharedPool`);
        } else {
          if (pool.key !== demand.key) {
            reject('RES_POOL_KEY_MISMATCH', `共享池 ${poolId} 的能力键是 ${pool.key}，与成员需求键 ${demand.key} 不一致。`, `${pointer}/key`);
          }
          if (poolId === owner) {
            reject('RES_POOL_SELF_REFERENCE', `组件 ${owner} 不能把自身作为共享池成员。`, `${pointer}/subject/sharedPool`);
          }
          poolMemberCount.set(poolId, (poolMemberCount.get(poolId) ?? 0) + 1);
        }
        if (!keyEntry.subjects.includes('pool')) {
          reject('RES_SUBJECT_NOT_ALLOWED', `能力键 ${demand.key} 不允许 pool 聚合域。`, `${pointer}/subject`);
        }
      }
      const duplicateKey = `${demand.key}|${demand.mode}|${normalizedSubjectKey}`;
      if (seen.has(duplicateKey)) {
        reject('RES_DUPLICATE_DEMAND', `同一所有者下重复的需求：${duplicateKey}`, pointer);
      }
      seen.add(duplicateKey);
      sink.push({
        key: demand.key,
        necessity: demand.necessity === 'optional' ? 'optional' : 'required',
        amount: demand.amount,
        mode: demand.mode,
        subject: demand.subject,
        relation: demand.relation === 'parallel' ? 'parallel' : 'serial',
        scope: demand.scope,
        source: owner,
      });
    });
  };

  components.forEach((component, index) => {
    const sink: NormalizedDemand[] = [];
    validateDemands(component.resourceDemands, `component:${component.componentId}`, `/runtimeDefinition/components/${index}/resourceDemands`, sink);
    componentDemands.set(component.componentId, sink);
  });
  validateDemands(hostRequirements.resourceDemands, 'hostRequirements', '/hostRequirements/resourceDemands', hostDemands);

  pools.forEach((pool) => {
    if ((poolMemberCount.get(pool.poolId) ?? 0) === 0) {
      reject('RES_POOL_EMPTY', `共享池 ${pool.poolId} 没有任何成员需求。`, `/runtimeDefinition/sharedPools/${poolById.get(pool.poolId)?.index ?? 0}`);
    }
  });

  // ---- Validate feature/protocol/security identifiers ----
  const requiredFeatures = [...new Set(hostRequirements.features ?? [])];
  requiredFeatures.forEach((feature, index) => {
    if (!registry.featureById.has(feature)) {
      reject('RES_UNKNOWN_FEATURE', `未登记的 feature：${feature}`, `/hostRequirements/features/${index}`);
    }
  });
  const requiredProtocols = hostRequirements.protocols ?? [];
  requiredProtocols.forEach((requirement, index) => {
    if (!registry.protocolByName.has(requirement.protocol)) {
      reject('RES_UNKNOWN_PROTOCOL', `未登记的 protocol：${requirement.protocol}`, `/hostRequirements/protocols/${index}/protocol`);
    }
  });
  const securityRequirements = hostRequirements.securityRequirements ?? [];
  securityRequirements.forEach((requirement, index) => {
    if (!registry.constraintByName.has(requirement.constraint)) {
      reject('RES_UNKNOWN_SECURITY_CONSTRAINT', `未登记的安全约束：${requirement.constraint}`, `/hostRequirements/securityRequirements/${index}/constraint`);
    }
  });
  // Duplicate hard security requirements collapse into one strictest value so the verdict never
  // depends on input order; requirements that cannot reduce to one value are rejected as invalid.
  const securityRequired = new Map<string, string | number | boolean>();
  for (const [index, requirement] of securityRequirements.entries()) {
    const constraintEntry = registry.constraintByName.get(requirement.constraint);
    if (constraintEntry === undefined) continue;
    const existing = securityRequired.get(requirement.constraint);
    if (existing === undefined) {
      securityRequired.set(requirement.constraint, requirement.value);
      continue;
    }
    const merged = strictestSecurityValue(constraintEntry, existing, requirement.value);
    if (merged === undefined) {
      reject('RES_CONFLICTING_SECURITY_REQUIREMENT', `安全要求 ${requirement.constraint} 重复且无法合并为单一最严格条件（${String(existing)} 与 ${String(requirement.value)}）。`, `/hostRequirements/securityRequirements/${index}`);
      continue;
    }
    securityRequired.set(requirement.constraint, merged);
  }
  const securityAdvisories = hostRequirements.securityAdvisories ?? [];
  securityAdvisories.forEach((advisory, index) => {
    if (!registry.constraintByName.has(advisory.constraint)) {
      reject('RES_UNKNOWN_SECURITY_CONSTRAINT', `未登记的安全约束：${advisory.constraint}`, `/hostRequirements/securityAdvisories/${index}/constraint`);
    }
  });

  const replicasInput = request.sizing?.replicas ?? 1;
  if (!Number.isInteger(replicasInput) || replicasInput < 1) {
    reject('RES_NEGATIVE_AMOUNT', 'sizing.replicas 必须是大于等于 1 的整数。', '/sizing/replicas');
  }
  const replicas = Number.isInteger(replicasInput) && replicasInput >= 1 ? replicasInput : 1;

  if (diagnostics.length > 0) {
    return { ok: false, diagnostics: sortDiagnostics(diagnostics) };
  }

  // ---- Evaluate ----
  const warnings: CompatibilityWarning[] = [];
  const results: CompatibilityResultEntry[] = [];
  const assumptions = new Set<string>(profile.assumptions ?? []);

  const catalogKeys = new Set<string>();
  for (const list of componentDemands.values()) for (const demand of list) catalogKeys.add(demand.key);
  for (const demand of hostDemands) catalogKeys.add(demand.key);

  // 1) Invocation domain: per entry point, sync call tree.
  const syncChildren = new Map<string, Array<{ to: string; parallel: boolean; maxCalls: number }>>();
  for (const call of calls) {
    if (!call.sync) continue;
    const list = syncChildren.get(call.from) ?? [];
    list.push({ to: call.to, parallel: call.parallel === true, maxCalls: call.maxCalls ?? 1 });
    syncChildren.set(call.from, list);
  }
  const invocationDemands = new Map<string, Map<string, NormalizedDemand>>();
  for (const [componentId, demands] of componentDemands) {
    for (const demand of demands) {
      if (demand.subject !== 'invocation') continue;
      const map = invocationDemands.get(componentId) ?? new Map<string, NormalizedDemand>();
      map.set(demand.key, demand);
      invocationDemands.set(componentId, map);
    }
  }
  const invocationKeys = new Set<string>();
  for (const map of invocationDemands.values()) for (const key of map.keys()) invocationKeys.add(key);

  const combineInvocation = (metric: string, own: number, children: Array<{ value: number; parallel: boolean; maxCalls: number }>): number => {
    let sum = 0;
    let serialElapsed = 0;
    let parallelElapsedMax = 0;
    let hasParallel = false;
    let serialSpaceMax = 0;
    let parallelSpaceSum = 0;
    for (const child of children) {
      if (metric === 'elapsed-time') {
        if (child.parallel) {
          hasParallel = true;
          parallelElapsedMax = Math.max(parallelElapsedMax, child.value);
        } else {
          serialElapsed += child.maxCalls * child.value;
        }
      } else if (metric === 'space') {
        if (child.parallel) {
          parallelSpaceSum += child.maxCalls * child.value;
        } else {
          serialSpaceMax = Math.max(serialSpaceMax, child.value);
        }
      } else {
        sum += child.maxCalls * child.value;
      }
    }
    if (metric === 'elapsed-time') return own + serialElapsed + (hasParallel ? parallelElapsedMax : 0);
    if (metric === 'space') return own + Math.max(serialSpaceMax, parallelSpaceSum);
    return own + sum;
  };

  for (const entryPoint of [...entryPoints].sort((a, b) => compareText(a.entryId, b.entryId))) {
    if (!componentIds.has(entryPoint.componentId)) continue;
    for (const key of [...invocationKeys].sort(compareText)) {
      const catalogKey = registry.keyByKey.get(key);
      if (catalogKey === undefined) continue;
      const memo = new Map<string, InvocationNodeValue>();
      const evaluateNode = (componentId: string): InvocationNodeValue => {
        const cached = memo.get(componentId);
        if (cached !== undefined) return cached;
        const ownDemand = invocationDemands.get(componentId)?.get(key);
        const own = ownDemand?.amount ?? 0;
        const childValues: Array<{ value: number; parallel: boolean; maxCalls: number }> = [];
        const sourceSet = new Set<string>();
        let hasDemand = ownDemand !== undefined;
        let hasRequiredDemand = ownDemand?.necessity === 'required';
        if (ownDemand !== undefined) sourceSet.add(`component:${componentId}`);
        for (const child of syncChildren.get(componentId) ?? []) {
          const childValue = evaluateNode(child.to);
          childValues.push({ value: childValue.value, parallel: child.parallel, maxCalls: child.maxCalls });
          if (childValue.hasDemand) hasDemand = true;
          if (childValue.hasRequiredDemand) hasRequiredDemand = true;
          for (const source of childValue.sources) sourceSet.add(source);
        }
        const result: InvocationNodeValue = {
          value: combineInvocation(catalogKey.metrics, own, childValues),
          hasDemand,
          hasRequiredDemand,
          sources: [...sourceSet].sort(compareText),
        };
        memo.set(componentId, result);
        return result;
      };
      const node = evaluateNode(entryPoint.componentId);
      if (!node.hasDemand) continue;
      results.push(evaluateCapability({
        key,
        demandValue: node.value,
        domain: `invocation:${entryPoint.entryId}`,
        necessity: node.hasRequiredDemand ? 'required' : 'optional',
        sources: node.sources,
        catalogKey,
      }, profileProvides, warnings));
    }
  }

  // 2) Instance / deployment domains from component and deployment-level demands.
  const collectDomain = (subjectKind: 'instance' | 'deployment'): NormalizedDemand[] => {
    const collected: NormalizedDemand[] = [];
    for (const demands of componentDemands.values()) {
      for (const demand of demands) {
        if (demand.subject === subjectKind) collected.push(demand);
      }
    }
    for (const demand of hostDemands) {
      if (demand.subject === subjectKind) collected.push(demand);
    }
    return collected;
  };

  for (const domain of ['instance', 'deployment'] as const) {
    const demands = collectDomain(domain);
    const grouped = new Map<string, NormalizedDemand[]>();
    for (const demand of demands) {
      const list = grouped.get(demand.key) ?? [];
      list.push(demand);
      grouped.set(demand.key, list);
    }
    for (const [key, group] of [...grouped.entries()].sort((a, b) => compareText(a[0], b[0]))) {
      const catalogKey = registry.keyByKey.get(key);
      if (catalogKey === undefined) continue;
      const value = combineGroup(group.map((demand) => ({
        value: demand.amount * (demand.scope === 'per-instance' ? replicas : 1),
        relation: demand.relation,
      })));
      const necessity: Necessity = group.some((demand) => demand.necessity === 'required') ? 'required' : 'optional';
      const sources = [...new Set(group.map((demand) => demand.source))].sort(compareText);
      results.push(evaluateCapability({ key, demandValue: value, domain, necessity, sources, catalogKey }, profileProvides, warnings));
    }
  }

  // 3) Shared pools.
  for (const pool of [...pools].sort((a, b) => compareText(a.poolId, b.poolId))) {
    const members: NormalizedDemand[] = [];
    for (const demands of componentDemands.values()) {
      for (const demand of demands) {
        if (typeof demand.subject === 'object' && demand.subject.sharedPool === pool.poolId) members.push(demand);
      }
    }
    for (const demand of hostDemands) {
      if (typeof demand.subject === 'object' && demand.subject.sharedPool === pool.poolId) members.push(demand);
    }
    if (members.length === 0) continue;
    const catalogKey = registry.keyByKey.get(pool.key);
    if (catalogKey === undefined) continue;
    const value = combineGroup(members.map((demand) => ({
      value: demand.amount * (demand.scope === 'per-instance' ? replicas : 1),
      relation: demand.relation,
    })));
    const necessity: Necessity = members.some((demand) => demand.necessity === 'required') ? 'required' : 'optional';
    const sources = [...new Set(members.map((demand) => demand.source))].sort(compareText);
    const domain = `pool:${pool.poolId}`;
    if (pool.hostBounded) {
      results.push(evaluateCapability({ key: pool.key, demandValue: value, domain, necessity, sources, catalogKey }, profileProvides, warnings));
    } else {
      warnings.push({ code: 'POOL_NOT_HOST_BOUNDED', key: pool.key, domain, message: `共享池 ${pool.poolId} 声明 hostBounded=false，未与宿主上限比较。` });
      results.push({
        key: pool.key,
        domain,
        necessity,
        demand: { value, sources, unit: catalogKey.unit },
        provided: null,
        outcome: 'satisfied',
        reasonCode: null,
      });
    }
  }

  // 4) Replica upper bound from host capability `compute.maxReplicas` (providedOnly).
  const maxReplicasKey = registry.keyByKey.get('compute.maxReplicas');
  if (maxReplicasKey !== undefined) {
    const entry = profileProvides.get('compute.maxReplicas');
    const base: CompatibilityResultEntry = {
      key: 'compute.maxReplicas',
      domain: 'deployment',
      necessity: 'required',
      demand: { value: replicas, sources: ['sizing.replicas'], unit: maxReplicasKey.unit },
      provided: providedView(entry),
      outcome: 'unknown',
      reasonCode: null,
    };
    if (entry === undefined || entry.state === 'undeclared') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNDECLARED' });
    } else if (entry.state === 'unmeasured' || entry.state === 'unmeasurable') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNMEASURED' });
    } else if (entry.state === 'unsupported') {
      results.push({ ...base, outcome: 'violated', reasonCode: 'CAPABILITY_UNSUPPORTED' });
    } else if (entry.state === 'not-applicable') {
      results.push({ ...base, outcome: 'violated', reasonCode: 'CAPABILITY_NOT_APPLICABLE' });
    } else {
      const basis = basisDecision(entry, maxReplicasKey.acceptUnverifiedBasis, () => {
        warnings.push({ code: 'UNVERIFIED_BASIS_ACCEPTED', key: 'compute.maxReplicas', domain: 'deployment', message: '能力键 compute.maxReplicas 接受 documented 依据并已记录警告。' });
      });
      if (basis === 'unaccepted') {
        results.push({ ...base, reasonCode: 'BASIS_UNACCEPTED' });
      } else if (!isFiniteNumber(entry.value)) {
        results.push({ ...base, reasonCode: 'CAPABILITY_UNMEASURED' });
      } else if (replicas <= entry.value) {
        results.push({ ...base, outcome: 'satisfied', reasonCode: null });
      } else {
        results.push({ ...base, outcome: 'violated', reasonCode: 'REPLICAS_EXCEEDED' });
      }
    }
  }

  // 5) Per-artifact upper bound (artifact.maxBytes).
  const artifactKey = registry.keyByKey.get('artifact.maxBytes');
  if (artifactKey !== undefined && request.artifacts !== undefined) {
    for (const artifact of [...request.artifacts].sort((a, b) => compareText(a.artifactId, b.artifactId))) {
      results.push(evaluateCapability({
        key: 'artifact.maxBytes',
        demandValue: artifact.sizeBytes,
        domain: `artifact:${artifact.artifactId}`,
        necessity: 'required',
        sources: [`artifact:${artifact.artifactId}`],
        catalogKey: artifactKey,
      }, profileProvides, warnings));
    }
  }

  // 6) Features (required).
  for (const featureId of requiredFeatures) {
    const featureEntry = profileFeatures.get(featureId);
    const base: CompatibilityResultEntry = {
      key: `feature:${featureId}`,
      domain: 'feature',
      necessity: 'required',
      demand: { value: null, sources: ['hostRequirements.features'] },
      provided: providedView(featureEntry),
      outcome: 'unknown',
      reasonCode: null,
    };
    if (featureEntry === undefined || featureEntry.state === 'undeclared') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNDECLARED' });
    } else if (featureEntry.state === 'unsupported' || featureEntry.state === 'not-applicable') {
      results.push({ ...base, outcome: 'violated', reasonCode: 'FEATURE_MISSING' });
    } else if (featureEntry.state === 'unmeasured' || featureEntry.state === 'unmeasurable') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNMEASURED' });
    } else {
      const basis = basisDecision(featureEntry, false, () => {
        warnings.push({ code: 'UNVERIFIED_BASIS_ACCEPTED', key: `feature:${featureId}`, message: 'feature 不接受未验证依据。' });
      });
      results.push(basis === 'unaccepted'
        ? { ...base, reasonCode: 'BASIS_UNACCEPTED' }
        : { ...base, outcome: 'satisfied', reasonCode: null });
    }
  }

  // 7) Protocols (required).
  const protocolRequirements = new Map<string, string>();
  for (const requirement of requiredProtocols) {
    const previous = protocolRequirements.get(requirement.protocol);
    const protocolEntry = registry.protocolByName.get(requirement.protocol);
    if (previous === undefined) {
      protocolRequirements.set(requirement.protocol, requirement.minVersion);
    } else if (protocolEntry !== undefined) {
      const oldParsed = parseVersion(previous, protocolEntry.versionScheme);
      const newParsed = parseVersion(requirement.minVersion, protocolEntry.versionScheme);
      if (oldParsed !== null && newParsed !== null && compareParsedVersion(newParsed, oldParsed) > 0) {
        protocolRequirements.set(requirement.protocol, requirement.minVersion);
      }
    }
  }
  for (const protocol of [...protocolRequirements.keys()].sort(compareText)) {
    const minVersion = protocolRequirements.get(protocol) ?? '';
    const protocolEntry = registry.protocolByName.get(protocol);
    const hostEntry = profileProtocols.get(protocol);
    const base: CompatibilityResultEntry = {
      key: `protocol:${protocol}`,
      domain: 'protocol',
      necessity: 'required',
      demand: { value: minVersion, sources: ['hostRequirements.protocols'] },
      provided: providedView(hostEntry),
      outcome: 'unknown',
      reasonCode: null,
    };
    if (protocolEntry === undefined) continue;
    if (hostEntry === undefined || hostEntry.state === 'undeclared') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNDECLARED' });
    } else if (hostEntry.state === 'unsupported' || hostEntry.state === 'not-applicable') {
      results.push({ ...base, outcome: 'violated', reasonCode: 'PROTOCOL_VERSION_TOO_LOW' });
    } else if (hostEntry.state === 'unmeasured' || hostEntry.state === 'unmeasurable') {
      results.push({ ...base, reasonCode: 'CAPABILITY_UNMEASURED' });
    } else {
      const basis = basisDecision(hostEntry, false, () => {
        warnings.push({ code: 'UNVERIFIED_BASIS_ACCEPTED', key: `protocol:${protocol}`, message: 'protocol 不接受未验证依据。' });
      });
      if (basis === 'unaccepted') {
        results.push({ ...base, reasonCode: 'BASIS_UNACCEPTED' });
      } else {
        const requiredParsed = parseVersion(minVersion, protocolEntry.versionScheme);
        const providedParsed = hostEntry.version === undefined ? null : parseVersion(hostEntry.version, protocolEntry.versionScheme);
        if (requiredParsed === null || providedParsed === null) {
          results.push({ ...base, reasonCode: 'CAPABILITY_UNMEASURED' });
        } else if (compareParsedVersion(providedParsed, requiredParsed) < 0) {
          results.push({ ...base, outcome: 'violated', reasonCode: 'PROTOCOL_VERSION_TOO_LOW' });
        } else {
          results.push({ ...base, outcome: 'satisfied', reasonCode: null });
        }
      }
    }
  }

  // 8) Security requirements (hard constraints; never downgraded to advisories).
  //    Duplicates were already merged into the strictest value during validation.
  for (const constraint of [...securityRequired.keys()].sort(compareText)) {
    const constraintEntry = registry.constraintByName.get(constraint);
    if (constraintEntry === undefined) continue;
    const requiredValue = securityRequired.get(constraint);
    if (requiredValue === undefined) continue;
    const hostEntry = profileSecurity.get(constraint);
    const evaluated = evaluateSecurityBase(constraintEntry, requiredValue, hostEntry, warnings);
    results.push({
      key: `security:${constraint}`,
      domain: 'security',
      necessity: 'required',
      demand: { value: requiredValue, sources: ['hostRequirements.securityRequirements'] },
      provided: evaluated.provided,
      outcome: evaluated.outcome,
      reasonCode: evaluated.reasonCode,
    });
  }

  // 9) Security advisories (never affect the compatibility summary).
  const advisoryList: CompatibilityAdvisory[] = [];
  for (const advisory of securityAdvisories) {
    const constraintEntry = registry.constraintByName.get(advisory.constraint);
    if (constraintEntry === undefined) continue;
    const recommended = advisory.recommended;
    if (recommended === undefined) continue;
    const hostEntry = profileSecurity.get(advisory.constraint);
    const evaluated = evaluateSecurityBase(constraintEntry, recommended, hostEntry, warnings);
    if (evaluated.outcome === 'satisfied') continue;
    const outcome: CompatibilityAdvisory['outcome'] = evaluated.reasonCode === 'CAPABILITY_UNSUPPORTED' || evaluated.reasonCode === 'CAPABILITY_NOT_APPLICABLE'
      ? 'unsupported'
      : evaluated.outcome === 'unknown' ? 'unknown' : 'unsatisfied';
    const item: CompatibilityAdvisory = {
      constraint: advisory.constraint,
      outcome,
      reasonCode: evaluated.reasonCode ?? 'SECURITY_CONSTRAINT_UNMET',
      message: `安全提示 ${advisory.constraint} 未满足（建议值 ${String(recommended)}），不影响兼容结论。`,
      recommended,
    };
    if (hostEntry !== undefined && hostEntry.value !== undefined) item.provided = hostEntry.value;
    advisoryList.push(item);
  }

  // ---- Summarize ----
  results.sort((a, b) => compareText(a.key, b.key) || compareText(a.domain, b.domain));
  for (const result of results) {
    if (result.necessity !== 'optional' || result.outcome === 'satisfied') continue;
    warnings.push({
      code: 'OPTIONAL_REQUIREMENT_UNMET',
      key: result.key,
      domain: result.domain,
      message: `可选需求 ${result.key}（${result.domain}）未满足：${result.reasonCode ?? result.outcome}`,
    });
  }
  if (results.some((result) => result.key === 'compute.maxConcurrency' || result.key === 'network.outboundConcurrency')) {
    assumptions.add('exclusive-host-quota');
  }

  const requiredResults = results.filter((result) => result.necessity === 'required');
  let outcome: CompatibilityOutcome = 'compatible';
  if (requiredResults.some((result) => result.outcome === 'violated')) outcome = 'incompatible';
  else if (requiredResults.some((result) => result.outcome === 'unknown')) outcome = 'unknown';

  warnings.sort((a, b) => compareText(a.code, b.code) || compareText(a.key ?? '', b.key ?? '') || compareText(a.message, b.message));
  advisoryList.sort((a, b) => compareText(a.constraint, b.constraint));

  return {
    ok: true,
    diagnostics: [],
    value: {
      outcome,
      results,
      warnings,
      advisories: advisoryList,
      assumptions: [...assumptions].sort(compareText),
    },
  };
}