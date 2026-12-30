/** 后端模型边界加载器：从端口契约、适配器源码/manifest、宿主路由源码与 JSON 登记表读取事实。 */
import fs from 'node:fs';
import path from 'node:path';
import { STORAGE_PORT_ID, STORAGE_PORT_VERSION } from '../../public/contracts/storage-port/src/port.ts';
import type {
  AccessControlInput, BackendSourceData, HttpRouteFact, PortInput, StorageAdapterInput,
} from './types.ts';
import type { ModelFragment } from '../shared/index.ts';
import { projectBackendModels } from './project.ts';

function readText(file: string): string {
  try { return fs.readFileSync(file, 'utf8'); } catch { return ''; }
}
function readJson(file: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(fs.readFileSync(file, 'utf8'));
    return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch { return null; }
}

/** 抽取 RecordStore 接口的方法名（只取方法签名行）。 */
export function extractStoreMethods(contractSource: string): string[] {
  const iface = contractSource.match(/interface\s+RecordStore\s*\{([\s\S]*?)\n\}/);
  const body = iface ? iface[1]! : contractSource;
  const names = new Set<string>();
  for (const m of body.matchAll(/^\s{2}([a-zA-Z][a-zA-Z0-9]*)\s*\(/gm)) names.add(m[1]!);
  return [...names];
}

export function detectStorageMechanism(source: string, contractSource: string): StorageAdapterInput['mechanism'] {
  if (source.includes('node:sqlite') || contractSource.includes('Sqlite')) return 'sqlite';
  if (source.includes('node:fs') || source.includes('from \'fs\'')) return 'filesystem';
  return 'web-storage';
}

export function extractHttpRoutes(serverSource: string): HttpRouteFact[] {
  const consts = new Map<string, string>();
  for (const m of serverSource.matchAll(/(?:const|let)\s+([A-Z_][A-Z0-9_]*)\s*=\s*'([^']+)'/g)) consts.set(m[1]!, m[2]!);
  const out: HttpRouteFact[] = [];
  const seen = new Set<string>();
  for (const m of serverSource.matchAll(/method\s*===\s*'([A-Z]+)'[\s\S]{0,60}?pathname\s*===\s*(?:'([^']+)'|([A-Z_][A-Z0-9_]*))/g)) {
    const p = m[2] ?? (m[3] ? consts.get(m[3]) : undefined);
    if (!p) continue;
    const key = `${m[1]} ${p}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ method: m[1]!, path: p });
  }
  return out;
}

export function loadBackendSourceData(repoRoot: string): BackendSourceData {
  const spDir = path.join(repoRoot, 'platform/public/contracts/storage-port');
  const methods = extractStoreMethods(readText(path.join(spDir, 'contract.d.ts')));
  const archPath = 'platform/governance/architecture/Kaiwu目标架构.md';

  const ports: PortInput[] = [
    {
      portId: STORAGE_PORT_ID,
      status: 'available',
      version: STORAGE_PORT_VERSION,
      methods,
      sourcePath: 'platform/public/contracts/storage-port/contract.d.ts',
    },
    ...['object-storage', 'identity', 'payment', 'email', 'queue', 'ai-model'].map((id): PortInput => ({
      portId: id,
      status: 'reserved',
      version: null,
      methods: [],
      sourcePath: archPath,
      sourceSelector: `§6#${id}`,
    })),
  ];

  const adRoot = path.join(repoRoot, 'platform/backend/adapters');
  const storageAdapters: StorageAdapterInput[] = fs.readdirSync(adRoot)
    .filter((id) => fs.existsSync(path.join(adRoot, id, 'manifest.json')))
    .sort()
    .map((id) => {
      const manifest = readJson(path.join(adRoot, id, 'manifest.json')) ?? {};
      const contractRel = typeof manifest.contractSurface === 'string' ? manifest.contractSurface : 'contract.d.ts';
      const srcDir = path.join(adRoot, id, 'src');
      const srcText = fs.existsSync(srcDir)
        ? fs.readdirSync(srcDir).filter((f) => f.endsWith('.ts')).map((f) => readText(path.join(srcDir, f))).join('\n')
        : '';
      const contractText = readText(path.join(adRoot, id, contractRel));
      const publicSurface = Array.isArray(manifest.publicSurface) ? manifest.publicSurface.filter((x): x is string => typeof x === 'string') : [];
      const dependencies = Array.isArray(manifest.dependencies) ? manifest.dependencies.filter((x): x is string => typeof x === 'string') : [];
      const mechanism = detectStorageMechanism(srcText, contractText);
      return {
        adapterId: id,
        version: typeof manifest.version === 'string' ? manifest.version : '0.0.0',
        manifestPath: `platform/backend/adapters/${id}/manifest.json`,
        contractSurface: contractRel,
        publicSurface,
        dependencies,
        mechanism,
        portId: STORAGE_PORT_ID,
        runtime: mechanism === 'web-storage' ? 'browser-or-web-api' : 'node',
      };
    });

  const serverRel = 'platform/app/hosts/node-http/server.ts';
  const serverSource = readText(path.join(repoRoot, serverRel));
  const httpApis = [{
    hostId: 'platform-node-http',
    version: '1',
    sourcePath: serverRel,
    routes: extractHttpRoutes(serverSource),
  }];

  const accessControls: AccessControlInput[] = [
    {
      id: 'local-anonymous',
      status: 'available',
      mode: 'local-anonymous',
      authenticated: false,
      roles: [],
      sourcePath: serverRel,
      summary: '当前统一应用宿主按本机 Local 模式运行，无登录账号门槛，监听与鉴权边界由宿主进程控制。',
    },
    {
      id: 'rbac',
      status: 'reserved',
      mode: 'rbac',
      authenticated: true,
      roles: [],
      sourcePath: archPath,
      summary: '目标架构要求身份认证通过可替换端口接入；角色与权限模型位置已预留，尚未实现。',
    },
  ];

  const capKeysJson = readJson(path.join(repoRoot, 'platform/public/contracts/host-capability/capability-keys.json')) ?? {};
  const capKeys = Array.isArray(capKeysJson.keys)
    ? capKeysJson.keys.map((k) => (k && typeof k === 'object' && 'key' in k ? String((k as { key: unknown }).key) : '')).filter(Boolean)
    : [];
  const secJson = readJson(path.join(repoRoot, 'platform/public/contracts/host-capability/registries/security-constraint-registry.json')) ?? {};
  const constraintCount = Array.isArray(secJson.constraints) ? secJson.constraints.length : 0;

  const schemaJson = readJson(path.join(repoRoot, 'platform/public/contracts/capability-contract/schemas/capability-contract.schema.json')) ?? {};
  const props = schemaJson.properties && typeof schemaJson.properties === 'object' && !Array.isArray(schemaJson.properties)
    ? Object.keys(schemaJson.properties as Record<string, unknown>)
    : [];

  return {
    ports,
    storageAdapters,
    httpApis,
    accessControls,
    hostCapabilities: [{
      id: 'host-capability',
      capabilityKeys: capKeys,
      constraintCount,
      sourcePath: 'platform/public/contracts/host-capability/capability-keys.json',
    }],
    capabilityFormat: {
      id: 'capability-contract',
      schemaProperties: props,
      sourcePath: 'platform/public/contracts/capability-contract/schemas/capability-contract.schema.json',
    },
  };
}

export function loadBackendModelFragment(repoRoot: string): ModelFragment {
  return projectBackendModels(loadBackendSourceData(repoRoot));
}
