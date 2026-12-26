import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rename, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '../../..');
const CLI = path.join(REPO_ROOT, 'tooling/workspace/manager/cli.ts');

interface CliRun {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

function runCli(args: string[], cwd: string): CliRun {
  const result = spawnSync(process.execPath, [CLI, ...args], { cwd, encoding: 'utf8' });
  return { status: result.status, stdout: result.stdout ?? '', stderr: result.stderr ?? '' };
}

function parseEnvelope(run: CliRun): Record<string, unknown> {
  // JSON mode must emit exactly one parseable object on stdout, with no human suffix.
  return JSON.parse(run.stdout) as Record<string, unknown>;
}

async function withTemp(fn: (root: string) => Promise<void>): Promise<void> {
  const root = realpathSync(await mkdtemp(path.join(tmpdir(), 'kaiwu-cli-')));
  try {
    await fn(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

test('project create --json returns a single machine-readable envelope and registers the workspace member', async () => {
  await withTemp(async (root) => {
    const init = runCli(['workspace', 'init', 'ws', '--name', 'CLI Workspace', '--json'], root);
    assert.equal(init.status, 0, init.stderr);
    const initEnvelope = parseEnvelope(init);
    assert.equal(initEnvelope.schema, 'kaiwu.cli-result/1');
    assert.equal(initEnvelope.command, 'workspace.init');
    assert.equal(initEnvelope.ok, true);

    const created = runCli(['project', 'create', 'cli-app', '--workspace', 'ws', '--title', 'CLI App', '--json'], root);
    assert.equal(created.status, 0, created.stdout + created.stderr);
    const envelope = parseEnvelope(created);
    assert.equal(envelope.ok, true);
    assert.equal(envelope.command, 'project.create');
    assert.equal(envelope.exitCode, 0);
    assert.equal(envelope.changed, true);
    assert.equal(envelope.dryRun, false);
    const data = envelope.data as Record<string, unknown>;
    assert.match(String(data.projectId), /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal((data.workspace as Record<string, unknown>).scope, 'workspace');
    assert.equal((data.workspace as Record<string, unknown>).memberId, 'cli-app');
    const shared = JSON.parse(await readFile(path.join(root, 'ws/kaiwu.workspace.json'), 'utf8'));
    assert.equal(shared.members[0].memberId, 'cli-app');
  });
});

test('conflicts return exit 3 with stable error codes and leave existing content untouched', async () => {
  await withTemp(async (root) => {
    const first = runCli(['project', 'create', 'taken-app', '--json'], root);
    assert.equal(first.status, 0, first.stdout + first.stderr);
    const before = await readFile(path.join(root, 'taken-app/kaiwu.project.json'), 'utf8');
    const second = runCli(['project', 'create', 'taken-app', '--json'], root);
    assert.equal(second.status, 3);
    const envelope = parseEnvelope(second);
    assert.equal(envelope.ok, false);
    assert.equal(envelope.exitCode, 3);
    assert.equal(envelope.changed, false);
    const error = envelope.error as Record<string, unknown>;
    assert.equal(error.code, 'PROJECT_DIRECTORY_EXISTS');
    assert.equal(await readFile(path.join(root, 'taken-app/kaiwu.project.json'), 'utf8'), before);
  });
});

test('usage errors return exit 2 with USAGE_INVALID_ARGUMENT', async () => {
  await withTemp(async (root) => {
    const unknown = runCli(['project', 'create', 'bad-app', '--unknown-flag', '--json'], root);
    assert.equal(unknown.status, 2);
    const envelope = parseEnvelope(unknown);
    assert.equal(envelope.ok, false);
    assert.equal((envelope.error as Record<string, unknown>).code, 'USAGE_INVALID_ARGUMENT');
    await assert.rejects(readFile(path.join(root, 'bad-app/kaiwu.project.json')));

    const badName = runCli(['project', 'create', 'Bad_Name', '--json'], root);
    assert.equal(badName.status, 2);
    assert.equal((parseEnvelope(badName).error as Record<string, unknown>).code, 'PROJECT_NAME_INVALID');

    const badTemplate = runCli(['project', 'create', 'ok-app', '--template', 'mobile-native', '--json'], root);
    assert.equal(badTemplate.status, 2);
    assert.equal((parseEnvelope(badTemplate).error as Record<string, unknown>).code, 'TEMPLATE_UNKNOWN');
  });
});

test('--dry-run plans files without creating the project or workspace files', async () => {
  await withTemp(async (root) => {
    const init = runCli(['workspace', 'init', 'dry-ws', '--dry-run', '--json'], root);
    assert.equal(init.status, 0, init.stdout + init.stderr);
    assert.equal((parseEnvelope(init).data as Record<string, unknown>).dryRun, true);
    await assert.rejects(readFile(path.join(root, 'dry-ws/.kaiwu/workspace.local.json')));

    const planned = runCli(['project', 'create', 'dry-app', '--title', 'Dry App', '--dry-run', '--json'], root);
    assert.equal(planned.status, 0, planned.stdout + planned.stderr);
    const envelope = parseEnvelope(planned);
    assert.equal(envelope.ok, true);
    assert.equal(envelope.changed, false);
    assert.equal(envelope.dryRun, true);
    const data = envelope.data as Record<string, unknown>;
    assert.equal(data.dryRun, true);
    assert.ok((data.files as string[]).includes('kaiwu.project.json'));
    assert.ok((data.files as string[]).includes('package.json'));
    await assert.rejects(readFile(path.join(root, 'dry-app/kaiwu.project.json')));
  });
});

test('workspace status reports missing moved projects with exit 1 and a JSON error envelope', async () => {
  await withTemp(async (root) => {
    assert.equal(runCli(['workspace', 'init', 'ws', '--json'], root).status, 0);
    assert.equal(runCli(['project', 'create', 'moved-app', '--workspace', 'ws', '--json'], root).status, 0);
    await rename(path.join(root, 'ws/projects/moved-app'), path.join(root, 'elsewhere'));
    const status = runCli(['workspace', 'status', '--workspace', 'ws', '--json'], root);
    assert.equal(status.status, 1);
    const envelope = parseEnvelope(status);
    assert.equal(envelope.ok, false);
    assert.equal(envelope.exitCode, 1);
    const data = envelope.data as Record<string, unknown>;
    assert.equal(data.ok, false);
    const diagnostics = data.diagnostics as Array<Record<string, unknown>>;
    assert.ok(diagnostics.some((item) => item.code === 'MEMBER_PATH_MISSING'));

    // Relocating restores recognition without changing the project identity.
    const relocated = runCli(['workspace', 'relocate', 'moved-app', path.join(root, 'elsewhere'), '--workspace', 'ws', '--json'], root);
    assert.equal(relocated.status, 0, relocated.stdout + relocated.stderr);
    const restored = runCli(['workspace', 'status', '--workspace', 'ws', '--json'], root);
    assert.equal(restored.status, 0, restored.stdout + restored.stderr);
    assert.equal(parseEnvelope(restored).ok, true);
  });
});

test('human mode keeps errors on stderr and does not prompt for input', async () => {
  await withTemp(async (root) => {
    const created = runCli(['project', 'create', 'human-app', '--no-git'], root);
    assert.equal(created.status, 0, created.stderr);
    assert.match(created.stdout, /已创建独立项目/);
    assert.equal(created.stderr, '');

    const conflict = runCli(['project', 'create', 'human-app'], root);
    assert.equal(conflict.status, 3);
    assert.equal(conflict.stdout, '');
    assert.match(conflict.stderr, /PROJECT_DIRECTORY_EXISTS/);
  });
});

test('root kaiwu.ts routes workspace and project commands to the manager without wrapping JSON', async () => {
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, 'kaiwu.ts'), 'project', 'templates', '--json'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const envelope = JSON.parse(result.stdout) as Record<string, unknown>;
  assert.equal(envelope.command, 'project.templates');
  const templates = (envelope.data as { templates: Array<{ kind: string }> }).templates;
  assert.ok(templates.some((item) => item.kind === 'node-service'));
  assert.ok(templates.some((item) => item.kind === 'browser-web-app'));
});
