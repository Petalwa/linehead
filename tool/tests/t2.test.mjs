import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const HOOK = path.resolve(import.meta.dirname, '../skill/hooks/thread-check.mjs');

function setup(toolUses) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-t2-'));
  fs.mkdirSync(path.join(root, '.thread/nodes'), { recursive: true });
  const transcript = path.join(root, 'transcript.jsonl');
  const lines = toolUses.map((filePath, index) =>
    JSON.stringify({
      type: 'assistant',
      message: {
        content: [
          {
            type: 'tool_use',
            id: `tool-${index}`,
            name: 'Write',
            input: { file_path: filePath, content: 'x' },
          },
        ],
      },
    }),
  );
  fs.writeFileSync(transcript, `${lines.join('\n')}\n`, 'utf8');
  return { root, transcript };
}

function runHook(root, transcript, extra = {}) {
  const input = {
    session_id: 'session-1',
    transcript_path: transcript,
    cwd: root,
    hook_event_name: 'Stop',
    stop_hook_active: false,
    ...extra,
  };
  return spawnSync(process.execPath, [HOOK], {
    input: JSON.stringify(input),
    encoding: 'utf8',
  });
}

test('改完项目文件后没写卡：提醒一次', () => {
  const { root, transcript } = setup(['src/a.js']);
  const result = runHook(root, transcript);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.equal(output.decision, 'block');
  assert.match(output.reason, /没有往 \.thread\/ 写节点卡/);
});

test('先改项目、后写节点：不提醒', () => {
  const { root, transcript } = setup([
    'src/a.js',
    '.thread/nodes/1.json',
  ]);
  const result = runHook(root, transcript);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), '');
});

test('只写账本、没改项目：不提醒', () => {
  const { root, transcript } = setup(['.thread/nodes/1.json']);
  const result = runHook(root, transcript);
  assert.equal(result.stdout.trim(), '');
});

test('stop_hook_active 时不再触发', () => {
  const { root, transcript } = setup(['src/a.js']);
  const result = runHook(root, transcript, { stop_hook_active: true });
  assert.equal(result.status, 0);
  assert.equal(result.stdout.trim(), '');
});

test('同一会话提醒次数有上限', () => {
  const { root, transcript } = setup(['src/a.js']);
  assert.notEqual(runHook(root, transcript).stdout.trim(), '');
  assert.notEqual(runHook(root, transcript).stdout.trim(), '');
  assert.equal(runHook(root, transcript).stdout.trim(), '');
  const state = JSON.parse(fs.readFileSync(path.join(root, '.thread/.hook-state.json'), 'utf8'));
  assert.equal(state.sessions['session-1'].reminders, 2);
});
