import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan, planCleanup } from './plan.ts';
import type {
  AdapterEnvConfig,
  AdapterResult,
  CleanupResourceInput,
  CliIo,
  DeploymentManifestView,
  HostCapabilityProfileView,
} from './types.ts';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSET_ROOT = path.resolve(HERE, '..');

const USAGE = [
  'deploy-adapter-cloudflare — 无网络规划 CLI',
  '',
  '用法：',
  '  node src/cli.ts describe',
  '  node src/cli.ts plan --request <plan-bundle.json> [--profile <host-capability.json>]',
  '  node src/cli.ts plan --manifest <manifest.json> --env-config <env-config.json> [--profile <host-capability.json>]',
  '  node src/cli.ts plan-cleanup --resources <cleanup-resources.json>',
  '',
  'CLI 只做纯函数规划，不执行真实部署、不读取环境变量、不联网。',
].join('\n');

const defaultIo: CliIo = {
  stdout: (text) => { process.stdout.write(text); },
  stderr: (text) => { process.stderr.write(text); },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

interface ParsedArgs {
  readonly command: string | undefined;
  readonly flags: ReadonlyMap<string, string>;
  readonly help: boolean;
  readonly error?: string;
}

function parseArgs(argv: readonly string[]): ParsedArgs {
  const flags = new Map<string, string>();
  const positionals: string[] = [];
  let help = false;
  let error: string | undefined;
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === undefined) continue;
    if (token === '--help' || token === '-h') {
      help = true;
      continue;
    }
    if (token.startsWith('--')) {
      const eq = token.indexOf('=');
      if (eq > 2) {
        flags.set(token.slice(2, eq), token.slice(eq + 1));
        continue;
      }
      const name = token.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) {
        error = `缺少参数值：--${name}`;
        break;
      }
      flags.set(name, next);
      i += 1;
      continue;
    }
    positionals.push(token);
  }
  return {
    command: positionals[0],
    flags,
    help,
    ...(error !== undefined ? { error } : {}),
  };
}

function readJsonFile(filePath: string): { ok: true; value: unknown } | { ok: false; message: string } {
  try {
    const text = fs.readFileSync(filePath, 'utf8');
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

function writeJson(io: CliIo, value: unknown): void {
  io.stdout(JSON.stringify(value, null, 2) + '\n');
}

function failIo(io: CliIo, code: string, message: string, exitCode: number): number {
  io.stderr(JSON.stringify({ ok: false, diagnostics: [{ code, message }] }, null, 2) + '\n');
  return exitCode;
}

function resolveProfilePath(flags: ReadonlyMap<string, string>): string {
  return path.resolve(flags.get('profile') ?? path.join(ASSET_ROOT, 'host-capability.json'));
}

function emitResult<T>(io: CliIo, result: AdapterResult<T>): number {
  writeJson(io, result.ok
    ? { ok: true, value: result.value }
    : { ok: false, diagnostics: result.diagnostics });
  return result.ok ? 0 : 1;
}

/**
 * Testable CLI entrypoint. Returns an exit code instead of terminating the process.
 * Performs planning only; it never invokes a host, reads credentials or opens a network connection.
 */
export function cliMain(argv: readonly string[], io: CliIo = defaultIo): number {
  const parsed = parseArgs(argv);
  if (parsed.help || parsed.command === undefined || parsed.command === 'help') {
    io.stdout(USAGE + '\n');
    return parsed.error === undefined ? 0 : 2;
  }
  if (parsed.error !== undefined) {
    io.stderr(parsed.error + '\n' + USAGE + '\n');
    return 2;
  }

  if (parsed.command === 'describe') {
    const adapter = readJsonFile(path.join(ASSET_ROOT, 'adapter.json'));
    if (!adapter.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 adapter.json：${adapter.message}`, 1);
    const profile = readJsonFile(path.join(ASSET_ROOT, 'host-capability.json'));
    if (!profile.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 host-capability.json：${profile.message}`, 1);
    writeJson(io, { ok: true, value: { adapter: adapter.value, hostCapabilityProfile: profile.value } });
    return 0;
  }

  if (parsed.command === 'plan') {
    const profilePath = resolveProfilePath(parsed.flags);
    const profile = readJsonFile(profilePath);
    if (!profile.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 Host Capability Profile：${profile.message}`, 1);

    let manifestValue: unknown;
    let envConfigValue: unknown;
    const requestPath = parsed.flags.get('request');
    if (requestPath !== undefined) {
      const request = readJsonFile(requestPath);
      if (!request.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 plan request：${request.message}`, 1);
      if (!isRecord(request.value)) return failIo(io, 'CLI_INVALID_REQUEST', 'plan request 必须是包含 manifest 与 envConfig 的对象。', 1);
      manifestValue = request.value.manifest;
      envConfigValue = request.value.envConfig;
    } else {
      const manifestPath = parsed.flags.get('manifest');
      const envConfigPath = parsed.flags.get('env-config');
      if (manifestPath === undefined || envConfigPath === undefined) {
        io.stderr('plan 需要 --request 或同时提供 --manifest 与 --env-config\n' + USAGE + '\n');
        return 2;
      }
      const manifest = readJsonFile(manifestPath);
      if (!manifest.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 Deployment Manifest：${manifest.message}`, 1);
      const envConfig = readJsonFile(envConfigPath);
      if (!envConfig.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取 envConfig：${envConfig.message}`, 1);
      manifestValue = manifest.value;
      envConfigValue = envConfig.value;
    }
    const result = plan(
      manifestValue as DeploymentManifestView,
      profile.value as HostCapabilityProfileView,
      envConfigValue as AdapterEnvConfig,
    );
    return emitResult(io, result);
  }

  if (parsed.command === 'plan-cleanup') {
    const resourcesPath = parsed.flags.get('resources');
    if (resourcesPath === undefined) {
      io.stderr('plan-cleanup 需要 --resources <cleanup-resources.json>\n' + USAGE + '\n');
      return 2;
    }
    const parsedResources = readJsonFile(resourcesPath);
    if (!parsedResources.ok) return failIo(io, 'CLI_READ_FAILED', `无法读取清理资源：${parsedResources.message}`, 1);
    const value = isRecord(parsedResources.value) && Array.isArray(parsedResources.value.resources)
      ? parsedResources.value.resources
      : parsedResources.value;
    const result = planCleanup(value as readonly CleanupResourceInput[]);
    return emitResult(io, result);
  }

  io.stderr(`未知子命令：${parsed.command}\n${USAGE}\n`);
  return 2;
}

const invokedPath = process.argv[1];
if (invokedPath !== undefined && path.resolve(invokedPath) === fileURLToPath(import.meta.url)) {
  process.exitCode = cliMain(process.argv.slice(2));
}