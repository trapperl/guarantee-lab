'use strict';

const { before, after, test } = require('node:test');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { inspectChange } = require('./guard.js');
const { checkPR } = require('./pr.js');
const fixture = require('./trial/fixture.js');

const protectedFiles = [
  'gate.js',
  'tests/check.test.js',
  'authority/example.rt',
  'prompts/review.md',
  '.github/workflows/check.yml',
  'v05/guard.js',
];
const candidate = 'submissions/answer.ts';
let gitDir, base, original, revised, link;

// Use a private bare repository. The fixtures require no working tree.
function git(args, input) {
  return execFileSync('git', args, {
    cwd: gitDir, input, encoding: 'utf8',
    env: {
      PATH: process.env.PATH,
      HOME: gitDir,
      TMPDIR: tmpdir(),
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_AUTHOR_NAME: 'Fixture', GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
      GIT_COMMITTER_NAME: 'Fixture', GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
      GIT_AUTHOR_DATE: '2020-01-01T00:00:00Z', GIT_COMMITTER_DATE: '2020-01-01T00:00:00Z',
    },
  }).trim();
}

// Rebuild the index from the specified parent on each call so cases are isolated.
function commit(parent, edits) {
  git(['read-tree', parent || '--empty']);
  const records = edits.map(([path, blob, mode = '100644']) => {
    const entry = blob ? `${mode} ${blob}` : `0 ${'0'.repeat(40)}`;
    return `${entry}\t${path}\0`;
  });
  if (records.length) git(['update-index', '-z', '--index-info'], records.join(''));
  const tree = git(['write-tree']);
  return git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'Fixture']);
}

before(() => {
  gitDir = mkdtempSync(join(tmpdir(), 'guard-test-'));
  git(['init', '--bare', '--quiet', '--template=', '--object-format=sha1', '.']);
  original = git(['hash-object', '-w', '--stdin'], 'original\n');
  revised = git(['hash-object', '-w', '--stdin'], 'revised\n');
  link = git(['hash-object', '-w', '--stdin'], 'answer.ts');
  base = commit(null, [...protectedFiles, candidate].map(path => [path, original]));
});

after(() => {
  if (gitDir) rmSync(gitDir, { recursive: true, force: true });
});

function expectDecision(parent, edits, status) {
  const head = commit(parent, edits);
  assert.deepEqual(inspectChange(gitDir, parent, head), {
    status, base: parent, head, changes: edits.length,
    ...(status === 'candidate-only' ? { path: edits[0][0], blob: edits[0][1] } : {}),
  });
}

for (const ext of ['ts', 'js', 'py', 'rt']) {
  test(`one added .${ext} submission still requires the product check`, () => {
    expectDecision(base, [[`submissions/new.${ext}`, revised]], 'candidate-only');
  });
}

test('a modified regular submission is candidate-only', () => {
  expectDecision(base, [[candidate, revised]], 'candidate-only');
});

test('the product check binds the submission to the configured path and exact head', () => {
  const blob = git(['hash-object', '-w', '--stdin'], fixture.read('fit.ts'));
  const head = commit(base, [[candidate, blob]]);
  const env = { ...fixture.env, GUARANTEE_CANDIDATE_PATH: candidate };
  const result = checkPR(gitDir, base, head, env);
  assert.equal(result.verdict, 'match');
  assert.equal(result.change.head, head);
  delete env.GUARANTEE_CANDIDATE_PATH;
  assert.throws(() => checkPR(gitDir, base, head, env));
  const protectedHead = commit(base, [['v05/guard.js', revised]]);
  assert.equal(checkPR(gitDir, base, protectedHead, {}).verdict, 'block');
});

for (const path of protectedFiles) {
  test(`editing ${path} requires independent review`, () => {
    expectDecision(base, [[path, revised]], 'independent-review');
  });
}

for (const path of [
  'unknown.js', 'submissions/nested/answer.ts', 'submissions/Answer.ts',
  'submissions/café.js', 'submissions/two words.py', 'submissions/new.ts\n',
  'submissions/other.sh',
]) {
  test(`adding ${JSON.stringify(path)} requires independent review`, () => {
    expectDecision(base, [[path, revised]], 'independent-review');
  });
}

test('moving the guard into submissions still requires independent review', () => {
  const head = commit(base, [['v05/guard.js', null], ['submissions/moved.js', original]]);
  const result = inspectChange(gitDir, base, head);
  assert.equal(result.status, 'independent-review');
  assert.equal(result.base, base);
  assert.equal(result.head, head);
  assert.ok(Number.isInteger(result.changes) && result.changes > 0);
});

test('guard and submission changes across two commits require independent review', () => {
  const middle = commit(base, [['v05/guard.js', revised]]);
  const head = commit(middle, [[candidate, revised]]);
  assert.deepEqual(inspectChange(gitDir, base, head), {
    status: 'independent-review', base, head, changes: 2,
  });
});

test('two submission changes require independent review', () => {
  expectDecision(base, [[candidate, revised], ['submissions/new.rt', revised]], 'independent-review');
});

test('deleting a submission requires independent review', () => {
  expectDecision(base, [[candidate, null]], 'independent-review');
});

for (const [kind, mode] of [['link', '120000'], ['executable', '100755']]) {
  test(`a new ${kind} requires independent review`, () => {
    expectDecision(base, [['submissions/new.py', kind === 'link' ? link : revised, mode]], 'independent-review');
  });
  test(`switching between regular file and ${kind} requires review in either direction`, () => {
    const edits = [[candidate, kind === 'link' ? link : original, mode]];
    const changed = commit(base, edits);
    assert.equal(inspectChange(gitDir, base, changed).status, 'independent-review');
    expectDecision(changed, [[candidate, revised]], 'independent-review');
  });
}

test('rejects a base on a different branch even when the trees differ by just one submission', () => {
  const left = commit(base, [[candidate, revised]]);
  const right = commit(base, [[candidate, link]]);
  assert.throws(() => inspectChange(gitDir, left, right));
});

test('rejects identical commits and distinct commits with an empty diff', () => {
  const empty = commit(base, []);
  assert.throws(() => inspectChange(gitDir, base, base));
  assert.throws(() => inspectChange(gitDir, base, empty));
});

test('requires two full lowercase IDs of existing commits', () => {
  const head = commit(base, [[candidate, revised]]);
  for (const invalid of ['HEAD', 'f'.repeat(40), original, '', base.slice(0, 12), base.toUpperCase()]) {
    assert.throws(() => inspectChange(gitDir, invalid, head), `base = ${invalid}`);
  }
  for (const invalid of ['HEAD', 'f'.repeat(40), revised, '', head.slice(0, 12), head.toUpperCase()]) {
    assert.throws(() => inspectChange(gitDir, base, invalid), `head = ${invalid}`);
  }
});
