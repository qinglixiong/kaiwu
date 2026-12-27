import { computeProfileDigest } from '../src/index.ts';
import type {
  CallEdge,
  CompatibilityRequest,
  DemandMode,
  DemandScope,
  DemandSubject,
  EntryPoint,
  HostCapabilityProfile,
  HostRequirements,
  Necessity,
  Relation,
  ResourceDemand,
  RuntimeComponent,
  SharedPool,
} from '../src/index.ts';

export interface ProvideInput {
  key: string;
  state: string;
  value?: number | string | boolean;
  unit?: string;
  basis?: string;
  documented?: boolean;
  notes?: string;
}

export interface FeatureInput {
  id: string;
  state: string;
  basis?: string;
  documented?: boolean;
}

export interface ProtocolInput {
  protocol: string;
  state: string;
  version?: string;
  basis?: string;
  documented?: boolean;
}

export interface SecurityInput {
  constraint: string;
  state: string;
  value?: number | string | boolean;
  basis?: string;
  documented?: boolean;
}

export interface ProfileInput {
  profileId?: string;
  provides?: ProvideInput[];
  features?: FeatureInput[];
  protocols?: ProtocolInput[];
  security?: SecurityInput[];
  assumptions?: string[];
}

export function makeProfile(input: ProfileInput = {}): HostCapabilityProfile {
  const base = {
    schema: 'kaiwu.host-capability/1',
    profileId: input.profileId ?? 'test-host',
    hostKind: 'test/host',
    adapter: { assetId: 'deploy-adapter-test', version: '0.1.0' },
    measuredAt: '2026-12-27T04:00:00Z',
    provides: input.provides ?? [],
    features: input.features ?? [],
    protocols: input.protocols ?? [],
    security: input.security ?? [],
    assumptions: input.assumptions ?? [],
  };
  return { ...base, profileDigest: computeProfileDigest(base) } as unknown as HostCapabilityProfile;
}

export function provide(key: string, value: number | string | boolean, overrides: Partial<ProvideInput> = {}): ProvideInput {
  const base: ProvideInput = {
    key,
    state: 'supported',
    value,
    basis: 'measured',
  };
  return { ...base, ...overrides };
}

export function demand(overrides: Partial<ResourceDemand> & Pick<ResourceDemand, 'key' | 'amount' | 'unit'>): ResourceDemand {
  const result: ResourceDemand = {
    necessity: 'required',
    mode: 'per-invocation',
    subject: 'invocation',
    relation: 'serial',
    scope: 'per-deployment',
    ...overrides,
  };
  return result;
}

export interface ComponentInput {
  componentId: string;
  demands?: ResourceDemand[];
}

export function component(componentId: string, demands: ResourceDemand[] = []): RuntimeComponent {
  return { componentId, resourceDemands: demands };
}

export function entry(entryId: string, componentId: string): EntryPoint {
  return { entryId, componentId };
}

export function call(from: string, to: string, options: { sync?: boolean; parallel?: boolean; maxCalls?: number } = {}): CallEdge {
  return {
    from,
    to,
    sync: options.sync ?? true,
    parallel: options.parallel ?? false,
    maxCalls: options.maxCalls ?? 1,
  };
}

export function pool(poolId: string, key: string, hostBounded = true): SharedPool {
  return { poolId, key, hostBounded };
}

export interface RequestInput {
  components?: RuntimeComponent[];
  entryPoints?: EntryPoint[];
  calls?: CallEdge[];
  sharedPools?: SharedPool[];
  hostRequirements?: HostRequirements;
  sizing?: { replicas?: number };
  artifacts?: Array<{ artifactId: string; sizeBytes: number }>;
}

export function request(input: RequestInput): CompatibilityRequest {
  const result: CompatibilityRequest = {
    runtimeDefinition: {
      components: input.components ?? [],
      entryPoints: input.entryPoints ?? [],
      calls: input.calls ?? [],
      sharedPools: input.sharedPools ?? [],
    },
  };
  if (input.hostRequirements !== undefined) result.hostRequirements = input.hostRequirements;
  if (input.sizing !== undefined) result.sizing = input.sizing;
  if (input.artifacts !== undefined) result.artifacts = input.artifacts;
  return result;
}

export const subjects = {
  invocation: 'invocation' as DemandSubject,
  instance: 'instance' as DemandSubject,
  deployment: 'deployment' as DemandSubject,
  pool: (poolId: string): DemandSubject => ({ sharedPool: poolId }),
};

export const necessity = (value: Necessity): Necessity => value;
export const mode = (value: DemandMode): DemandMode => value;
export const scope = (value: DemandScope): DemandScope => value;
export const relation = (value: Relation): Relation => value;