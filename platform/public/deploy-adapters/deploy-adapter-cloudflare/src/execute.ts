import {
  getCredentialNamesForPermission,
  getPermissionDefinition,
} from './catalog.ts';
import type {
  AdapterPlanStep,
  CloudflareHostCallOptions,
  CloudflareHostOperation,
  CloudflareHostResult,
  ExecuteStepContext,
  PlannedResource,
  ResourceKind,
  StepExecutionResult,
} from './types.ts';

const RESOURCE_NAME_RE = /^[a-z0-9][a-z0-9-]{0,62}$/;
const RESOURCE_ID_RE = /^(pages|worker|route):(.+)$/;
const RESOURCE_KINDS: readonly ResourceKind[] = ['pages', 'worker', 'route'];
const HOST_STATUSES = ['succeeded', 'failed', 'cancelled', 'timed-out', 'unknown'] as const;

interface ResolvedOperation {
  readonly operation: CloudflareHostOperation;
  readonly createdResource?: PlannedResource & { readonly deploymentIdLabel: string };
  readonly removedResourceId?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isResourceKind(value: unknown): value is ResourceKind {
  return typeof value === 'string' && (RESOURCE_KINDS as readonly string[]).includes(value);
}

function parseResourceId(resourceId: string): { kind: ResourceKind; name: string } | undefined {
  const match = RESOURCE_ID_RE.exec(resourceId);
  if (match === null) return undefined;
  const rawKind = match[1];
  const name = match[2];
  if (!isResourceKind(rawKind) || name === undefined || name.length === 0) return undefined;
  if (rawKind === 'route') {
    if (!/^\S+$/.test(name)) return undefined;
  } else if (!RESOURCE_NAME_RE.test(name)) {
    return undefined;
  }
  return { kind: rawKind, name };
}

function isAborted(signal: AbortSignal | undefined): boolean {
  return signal?.aborted === true;
}

function baseFailure(stepId: string, op: string | undefined, code: string, message: string): StepExecutionResult {
  return {
    ok: false,
    status: 'failed',
    stepId,
    ...(op !== undefined ? { op } : {}),
    code,
    message,
  };
}

function redactSecrets(message: string, credentials: Readonly<Record<string, string>>): string {
  let redacted = message;
  for (const value of Object.values(credentials)) {
    if (typeof value === 'string' && value.length > 0) {
      redacted = redacted.split(value).join('[REDACTED]');
    }
  }
  return redacted.length > 500 ? redacted.slice(0, 500) + '…' : redacted;
}

function errorKind(error: unknown): 'cancelled' | 'timed-out' | 'failed' {
  if (isRecord(error)) {
    if (error.kind === 'timeout' || error.name === 'TimeoutError' || error.code === 'ETIMEDOUT') return 'timed-out';
    if (error.name === 'AbortError' || error.code === 'ABORT_ERR') return 'cancelled';
  }
  if (error instanceof Error) {
    if (error.name === 'TimeoutError') return 'timed-out';
    if (error.name === 'AbortError') return 'cancelled';
    const code = (error as Error & { code?: unknown }).code;
    if (code === 'ETIMEDOUT') return 'timed-out';
    if (code === 'ABORT_ERR') return 'cancelled';
  }
  return 'failed';
}

function resolveOperation(
  step: AdapterPlanStep,
  ctx: ExecuteStepContext,
): ResolvedOperation | StepExecutionResult {
  const stepId = step.stepId;
  const op = step.op;
  const envConfig = ctx.envConfig;
  const paths = isRecord(envConfig?.paths) ? envConfig.paths : {};
  const projects = isRecord(envConfig?.projects) ? envConfig.projects : {};

  if (op === 'cf.pages.deploy') {
    const directory = paths.staticBundle;
    const projectName = projects.pagesProject;
    if (!nonEmptyString(directory) || typeof projectName !== 'string' || !RESOURCE_NAME_RE.test(projectName)) {
      return baseFailure(stepId, op, 'ADAPTER_ENV_CONFIG_INVALID', 'pages 部署需要 envConfig.paths.staticBundle 与合法的 projects.pagesProject。');
    }
    const resourceId = `pages:${projectName}`;
    if (step.resourceId !== undefined && step.resourceId !== resourceId) {
      return baseFailure(stepId, op, 'ADAPTER_STEP_RESOURCE_MISMATCH', 'step.resourceId 与 envConfig 推导的 pages 资源不一致。');
    }
    return {
      operation: { kind: 'pages.deploy', deploymentId: ctx.deploymentId, projectName, directory },
      createdResource: { resourceId, kind: 'pages', deploymentIdLabel: ctx.deploymentId },
    };
  }

  if (op === 'cf.worker.deploy') {
    const entryPath = paths.workerBundle;
    const workerName = projects.workerName;
    if (!nonEmptyString(entryPath) || typeof workerName !== 'string' || !RESOURCE_NAME_RE.test(workerName)) {
      return baseFailure(stepId, op, 'ADAPTER_ENV_CONFIG_INVALID', 'worker 部署需要 envConfig.paths.workerBundle 与合法的 projects.workerName。');
    }
    const resourceId = `worker:${workerName}`;
    if (step.resourceId !== undefined && step.resourceId !== resourceId) {
      return baseFailure(stepId, op, 'ADAPTER_STEP_RESOURCE_MISMATCH', 'step.resourceId 与 envConfig 推导的 worker 资源不一致。');
    }
    return {
      operation: { kind: 'worker.deploy', deploymentId: ctx.deploymentId, workerName, entryPath },
      createdResource: { resourceId, kind: 'worker', deploymentIdLabel: ctx.deploymentId },
    };
  }

  if (op === 'cf.route.write') {
    const workerName = projects.workerName;
    const routes = envConfig?.routes;
    if (typeof workerName !== 'string' || !RESOURCE_NAME_RE.test(workerName) || !Array.isArray(routes)) {
      return baseFailure(stepId, op, 'ADAPTER_ENV_CONFIG_INVALID', 'route.write 需要合法的 envConfig.projects.workerName 与 routes 列表。');
    }
    if (!nonEmptyString(step.resourceId)) {
      return baseFailure(stepId, op, 'ADAPTER_STEP_RESOURCE_MISMATCH', 'route.write 步骤必须声明 route:<pattern> 资源。');
    }
    const parsed = parseResourceId(step.resourceId);
    if (parsed === undefined || parsed.kind !== 'route' || !routes.includes(parsed.name)) {
      return baseFailure(stepId, op, 'ADAPTER_STEP_RESOURCE_MISMATCH', 'route.write 的 resourceId 不在 envConfig.routes 内。');
    }
    return {
      operation: { kind: 'route.write', deploymentId: ctx.deploymentId, workerName, pattern: parsed.name },
      createdResource: { resourceId: step.resourceId, kind: 'route', deploymentIdLabel: ctx.deploymentId },
    };
  }

  if (op === 'cf.resource.delete') {
    if (!nonEmptyString(step.resourceId)) {
      return baseFailure(stepId, op, 'ADAPTER_RESOURCE_REQUIRED', 'resource.delete 步骤必须声明要删除的 resourceId。');
    }
    const parsed = parseResourceId(step.resourceId);
    if (parsed === undefined) {
      return baseFailure(stepId, op, 'ADAPTER_STEP_RESOURCE_MISMATCH', 'resource.delete 的 resourceId 不是本适配器生成的受控格式。');
    }
    const resource = ctx.resource;
    if (!isRecord(resource)) {
      return baseFailure(stepId, op, 'RESOURCE_NOT_OWNED_BY_DEPLOYMENT', 'resource.delete 必须携带原部署创建的 resource 归属信息。');
    }
    if (resource.resourceId !== step.resourceId
      || resource.kind !== parsed.kind
      || resource.deploymentIdLabel !== ctx.deploymentId) {
      return baseFailure(stepId, op, 'RESOURCE_NOT_OWNED_BY_DEPLOYMENT', '删除资源与步骤、原 deploymentId 标签不匹配。');
    }
    if (parsed.kind === 'pages') {
      return {
        operation: { kind: 'pages.delete', deploymentId: ctx.deploymentId, projectName: parsed.name },
        removedResourceId: step.resourceId,
      };
    }
    if (parsed.kind === 'worker') {
      return {
        operation: { kind: 'worker.delete', deploymentId: ctx.deploymentId, workerName: parsed.name },
        removedResourceId: step.resourceId,
      };
    }
    const workerName = projects.workerName;
    if (typeof workerName !== 'string' || !RESOURCE_NAME_RE.test(workerName)) {
      return baseFailure(stepId, op, 'ADAPTER_ENV_CONFIG_INVALID', '删除 route 需要 envConfig.projects.workerName 以定位所属 Worker。');
    }
    return {
      operation: { kind: 'route.delete', deploymentId: ctx.deploymentId, workerName, pattern: parsed.name },
      removedResourceId: step.resourceId,
    };
  }

  return baseFailure(stepId, op, 'UNKNOWN_PERMISSION', `步骤操作 ${op} 不在适配器权限目录内。`);
}

/**
 * Execute one authorized step through the injected host port.
 * The harness must validate authorization, revocation, expiry and step-plan digest before calling;
 * this function never reads ambient environment variables, never performs network I/O itself,
 * and never forwards credentials other than those declared for the step's permission.
 */
export async function executeStep(
  step: AdapterPlanStep,
  ctx: ExecuteStepContext,
): Promise<StepExecutionResult> {
  if (!isRecord(step) || !nonEmptyString(step.stepId) || !nonEmptyString(step.op)) {
    return baseFailure(
      isRecord(step) && typeof step.stepId === 'string' ? step.stepId : '',
      undefined,
      'ADAPTER_STEP_INVALID',
      '步骤必须包含非空 stepId 与 op。',
    );
  }
  const stepId = step.stepId;
  const op = step.op;

  if (!isRecord(ctx) || !nonEmptyString(ctx.deploymentId) || !isRecord(ctx.credentials) || !isRecord(ctx.host)
    || typeof ctx.host.execute !== 'function') {
    return baseFailure(stepId, op, 'ADAPTER_CONTEXT_INVALID', '执行上下文缺少 deploymentId、credentials 或宿主端口 host.execute。');
  }
  const permission = getPermissionDefinition(op);
  if (permission === undefined) {
    return baseFailure(stepId, op, 'UNKNOWN_PERMISSION', `步骤操作 ${op} 不在适配器权限目录内。`);
  }
  if (isAborted(ctx.signal)) {
    return {
      ok: false,
      status: 'cancelled',
      stepId,
      op,
      code: 'ADAPTER_CANCELLED',
      message: '步骤开始前已收到取消信号，未调用宿主。',
    };
  }

  const credentials = ctx.credentials;
  const requiredNames = getCredentialNamesForPermission(op);
  const scopedCredentials: Record<string, string> = {};
  for (const name of requiredNames) {
    const value = credentials[name];
    if (typeof value !== 'string' || value.length === 0) {
      return baseFailure(stepId, op, 'ADAPTER_CREDENTIAL_MISSING', `缺少执行 ${op} 所需凭据：${name}。`);
    }
    scopedCredentials[name] = value;
  }

  const resolved = resolveOperation(step, ctx);
  if (!('operation' in resolved)) return resolved;

  let hostResult: CloudflareHostResult;
  try {
    const options: CloudflareHostCallOptions = {
      credentials: scopedCredentials,
      ...(ctx.timeoutMs !== undefined ? { timeoutMs: ctx.timeoutMs } : {}),
      ...(ctx.signal !== undefined ? { signal: ctx.signal } : {}),
    };
    hostResult = await ctx.host.execute(resolved.operation, options);
  } catch (error) {
    const kind = errorKind(error);
    if (kind === 'cancelled' || isAborted(ctx.signal)) {
      return {
        ok: false,
        status: 'cancelled',
        stepId,
        op,
        code: 'ADAPTER_CANCELLED',
        message: '宿主调用被取消（在途调用结果以宿主实际状态为准）。',
      };
    }
    if (kind === 'timed-out') {
      return {
        ok: false,
        status: 'timed-out',
        stepId,
        op,
        code: 'ADAPTER_TIMEOUT',
        message: '宿主调用超时（在途调用可能仍完成，需由对账确认）。',
      };
    }
    const rawMessage = error instanceof Error ? error.message : String(error);
    return {
      ok: false,
      status: 'failed',
      stepId,
      op,
      code: 'ADAPTER_HOST_ERROR',
      message: redactSecrets(rawMessage, credentials),
    };
  }

  if (!isRecord(hostResult) || !(HOST_STATUSES as readonly string[]).includes(hostResult.status)) {
    return baseFailure(stepId, op, 'ADAPTER_HOST_INVALID_RESULT', '宿主端口返回了无法识别的结果状态。');
  }
  const rawMessage = typeof hostResult.message === 'string' ? hostResult.message : undefined;
  const message = rawMessage === undefined ? undefined : redactSecrets(rawMessage, credentials);
  const retryable = typeof hostResult.retryable === 'boolean' ? hostResult.retryable : undefined;
  const externalId = nonEmptyString(hostResult.externalId) ? hostResult.externalId : undefined;
  const common = {
    stepId,
    op,
    ...(message !== undefined ? { message } : {}),
    ...(retryable !== undefined ? { retryable } : {}),
    ...(externalId !== undefined ? { externalId } : {}),
  };

  if (hostResult.status === 'succeeded') {
    return {
      ok: true,
      status: 'succeeded',
      ...common,
      ...(resolved.createdResource !== undefined ? { createdResource: resolved.createdResource } : {}),
      ...(resolved.removedResourceId !== undefined ? { removedResourceId: resolved.removedResourceId } : {}),
    };
  }
  if (hostResult.status === 'cancelled') {
    return { ok: false, status: 'cancelled', ...common, code: 'ADAPTER_CANCELLED' };
  }
  if (hostResult.status === 'timed-out') {
    return { ok: false, status: 'timed-out', ...common, code: 'ADAPTER_TIMEOUT' };
  }
  if (hostResult.status === 'unknown') {
    return { ok: false, status: 'unknown', ...common, code: 'ADAPTER_HOST_OUTCOME_UNKNOWN' };
  }
  return { ok: false, status: 'failed', ...common, code: 'ADAPTER_HOST_FAILED' };
}

