import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

import { TOOL_DIR } from './helpers.mjs';

// The live runner makes paid calls to a real AI tool. It sits under the test folder, so a
// bare `node --test` starts it like any other file there. These tests pin what keeps it
// from calling anything unless it is asked to.
const RUNNER = path.join(TOOL_DIR, 'test', 'live', 'run-live.mjs');

function start(args, env = process.env) {
  return spawnSync(process.execPath, [RUNNER, ...args], { encoding: 'utf8', env, timeout: 30000 });
}

test('the live runner does nothing when it is started without --run', () => {
  const result = start([]);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, '');
});

test('the live runner refuses to run inside the everyday tests', () => {
  // This test is itself started by the test runner, whose mark the runner looks for.
  assert.ok(process.env.NODE_TEST_CONTEXT, 'the test runner did not set its mark');
  const result = start(['--run']);
  assert.equal(result.status, 0);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr, 'run-live.mjs makes live calls and does not run inside the everyday tests.\n');
});

test('the live runner lists its cases without calling anything', () => {
  const result = start(['--list']);
  assert.equal(result.status, 0);
  const names = result.stdout.trim().split('\n').map((line) => line.split(/\s+/)[0]);
  assert.deepEqual(names, [
    'ideation', 'ideation-stdout', 'absolute-paths',
    'cube-png', 'cube-3dm', 'cube-both',
    'progress-one', 'progress-shaded', 'progress-artistic', 'progress-views',
    'plate-svg', 'plate-pdf', 'plate-jpg', 'plate-gif', 'plate-views',
    'plate-stl', 'plate-obj',
    'assemble-model', 'assemble-assembly', 'assemble-both',
  ]);
});

test('a case that does not exist is a wrong call, before anything is run', () => {
  // The mark of the test runner is taken out, so the runner gets as far as reading its cases.
  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT;
  const result = start(['--run', '--case', 'no-such-case'], env);
  assert.equal(result.status, 2);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /^No such case: no-such-case\. The cases are: ideation, /);
});
