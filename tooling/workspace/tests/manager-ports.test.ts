import test from 'node:test';
import assert from 'node:assert/strict';
import { realpathSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { installPlatformPorts } from '../manager/adapters/platform.ts';
import { managerPorts, setManagerPorts } from '../manager/ports/index.ts';
import type { ManagerPorts, ProjectContractPort } from '../manager/ports/index.ts';
import { createManagedProject, templateCatalog } from '../manager/project.ts';
import { generateUuidV7 } from '../../../platform/public/contracts/project-model/src/index.ts';

test('未装配 ports 时给出明确错误，安装平台适配器后可读取模板目录', () => {
  setManagerPorts(undefined);
  try {
    assert.throws(() => templateCatalog(), /尚未装配/);
    installPlatformPorts();
    assert.ok(templateCatalog().length > 0);
  } finally {
    setManagerPorts(undefined);
  }
});

test('管理器用例层不直接导入 platform/ 源码（只能经端口与适配器）', async () => {
  const managerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../manager');
  for (const file of ['cli-core.ts', 'project.ts', 'workspace.ts', 'discovery.ts', 'paths.ts', 'git.ts', 'errors.ts', 'manifests.ts']) {
    const text = await readFile(path.join(managerDir, file), 'utf8');
    assert.doesNotMatch(text, /from\s+['"][^'"]*platform\//, `${file} 不应直接导入 platform/`);
  }
});

test('createManagedProject 通过注入的 TemplateCatalog / ProjectContract 端口执行', async () => {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), 'kaiwu-ports-')));
  const FIXED_PROJECT_ID = generateUuidV7();
  const captured: { kind: string | undefined; out: string | undefined; projectId: string | undefined } = {
    kind: undefined,
    out: undefined,
    projectId: undefined,
  };
  const projectContract: ProjectContractPort = {
    generateUuidV7: () => FIXED_PROJECT_ID,
    loadProjectManifest: async () => { throw new Error('unused'); },
    validateProjectManifest: () => { throw new Error('unused'); },
    parseWorkspaceManifest: () => { throw new Error('unused'); },
    validateWorkspaceManifest: () => { throw new Error('unused'); },
    analyzeWorkspaceManifest: () => { throw new Error('unused'); },
  };
  const ports: ManagerPorts = {
    projectContract,
    templateCatalog: {
      listProfiles: () => [{ kind: 'fake-kind', templateId: 'fake-template', templateVersion: '9.9.9', projectKind: 'other', renderMode: 'ssr' }],
      createProduct: async (input) => {
        captured.kind = input.kind;
        captured.out = input.out;
        captured.projectId = input.projectId;
        return {
          output: input.out,
          files: ['README.md'],
          dryRun: false,
          gitInitialized: false,
          templateId: 'fake-template',
          templateVersion: '9.9.9',
          kind: 'fake-kind',
          projectId: input.projectId ?? FIXED_PROJECT_ID,
          manifestPath: path.join(input.out, 'kaiwu.project.json'),
        };
      },
    },
    host: {
      platformRepoRoot: () => undefined,
    },
  };
  setManagerPorts(ports);
  try {
    const result = await createManagedProject({
      name: 'demo',
      title: 'Demo',
      path: 'demo',
      template: 'fake-kind',
      git: false,
      cwd: root,
    });
    assert.equal(result.projectId, FIXED_PROJECT_ID);
    assert.equal(result.templateId, 'fake-template');
    assert.equal(result.templateVersion, '9.9.9');
    assert.deepEqual(result.files, ['README.md']);
    assert.equal(captured.kind, 'fake-kind');
    assert.equal(captured.projectId, FIXED_PROJECT_ID);
    assert.equal(captured.out, path.join(root, 'demo'));
  } finally {
    setManagerPorts(undefined);
    await rm(root, { recursive: true, force: true });
  }
});

test('宿主身份由端口提供：开发适配器拒绝把项目建在平台仓库内，发布态不冒充仓库身份', async () => {
  const managerDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../manager');
  const repoRoot = path.resolve(managerDir, '../../..');

  installPlatformPorts();
  try {
    assert.equal(typeof managerPorts().host.platformRepoRoot(), 'string');
    await assert.rejects(
      createManagedProject({ name: 'inside-demo', path: path.join(repoRoot, 'inside-demo'), git: false }),
      (error: unknown) => (error as { code?: string }).code === 'PROJECT_INSIDE_PLATFORM_REPO',
    );
  } finally {
    setManagerPorts(undefined);
  }

  const FIXED_ID = generateUuidV7();
  setManagerPorts({
    projectContract: {
      generateUuidV7: () => FIXED_ID,
      loadProjectManifest: async () => { throw new Error('unused'); },
      validateProjectManifest: () => { throw new Error('unused'); },
      parseWorkspaceManifest: () => { throw new Error('unused'); },
      validateWorkspaceManifest: () => { throw new Error('unused'); },
      analyzeWorkspaceManifest: () => { throw new Error('unused'); },
    },
    templateCatalog: {
      listProfiles: () => [{ kind: 'fake-kind', templateId: 'fake-template', templateVersion: '9.9.9', projectKind: 'other', renderMode: 'ssr' }],
      createProduct: async (input) => ({
        output: input.out,
        files: ['README.md'],
        dryRun: true,
        templateId: 'fake-template',
        templateVersion: '9.9.9',
        kind: 'fake-kind',
        projectId: input.projectId ?? FIXED_ID,
        manifestPath: path.join(input.out, 'kaiwu.project.json'),
      }),
    },
    host: { platformRepoRoot: () => undefined },
  });
  const outsideRoot = realpathSync(await mkdtemp(path.join(tmpdir(), 'kaiwu-ports-host-')));
  try {
    const result = await createManagedProject({ name: 'outside-demo', path: 'outside-demo', template: 'fake-kind', git: false, dryRun: true, cwd: outsideRoot });
    assert.equal(result.projectId, FIXED_ID);
  } finally {
    setManagerPorts(undefined);
    await rm(outsideRoot, { recursive: true, force: true });
  }
});
