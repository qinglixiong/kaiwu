import test from 'node:test';
import assert from 'node:assert/strict';
import { compilePortableGlob, matchesLocationPatterns } from '../src/location-glob.ts';

test('portable glob supports literals, star, question mark, globstar and root-level globstar matches', () => {
  const cases: Array<[string, string, boolean]> = [
    ['src/*.ts', 'src/index.ts', true],
    ['src/*.ts', 'src/nested/index.ts', false],
    ['src/?.ts', 'src/a.ts', true],
    ['src/?.ts', 'src/ab.ts', false],
    ['**/*.ts', 'index.ts', true],
    ['**/*.ts', 'src/nested/index.ts', true],
    ['src/**/index.ts', 'src/index.ts', true],
    ['src/**/index.ts', 'src/nested/index.ts', true],
    ['src/**', 'src', true],
    ['src/**', 'src/nested/file.ts', true],
  ];
  for (const [pattern, value, expected] of cases) {
    const compiled = compilePortableGlob(pattern);
    assert.ok(compiled, pattern);
    assert.equal(compiled.matches(value), expected, pattern + ' -> ' + value);
  }
});

test('portable glob supports enumerated and negated character classes including dotfiles', () => {
  const positive = compilePortableGlob('src/[ab].ts');
  const negative = compilePortableGlob('src/[!a].ts');
  const dotfiles = compilePortableGlob('**/*');
  assert.ok(positive);
  assert.ok(negative);
  assert.ok(dotfiles);
  assert.equal(positive.matches('src/a.ts'), true);
  assert.equal(positive.matches('src/c.ts'), false);
  assert.equal(negative.matches('src/b.ts'), true);
  assert.equal(negative.matches('src/a.ts'), false);
  assert.equal(dotfiles.matches('src/.hidden'), true);
});

test('portable glob rejects absolute, traversal, negation, malformed and unsupported syntax', () => {
  for (const pattern of [
    '', '/src/*.ts', '../*.ts', 'src/../*.ts', 'src//*.ts', 'src/*.ts/',
    'src\\*.ts', '!src/*.ts', 'src/**suffix.ts', 'src/[].ts', 'src/[a-z].ts',
    'src/[a-z].ts',
  ]) {
    assert.equal(compilePortableGlob(pattern), undefined, pattern);
  }
});

test('brace and extglob syntax is treated literally rather than expanded', () => {
  const brace = compilePortableGlob('src/{a,b}.ts');
  const extglob = compilePortableGlob('src/!(a).ts');
  assert.ok(brace);
  assert.ok(extglob);
  assert.equal(brace.matches('src/a.ts'), false);
  assert.equal(brace.matches('src/{a,b}.ts'), true);
  assert.equal(extglob.matches('src/a.ts'), false);
});

test('exclude patterns always override include patterns', () => {
  const include = [compilePortableGlob('**/*.ts')!];
  const exclude = [compilePortableGlob('generated/**')!];
  assert.equal(matchesLocationPatterns('src/index.ts', include, exclude), true);
  assert.equal(matchesLocationPatterns('generated/index.ts', include, exclude), false);
  assert.equal(matchesLocationPatterns('src/index.js', [], []), true);
});
