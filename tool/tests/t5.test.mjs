import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const WORKSPACE = path.resolve(import.meta.dirname, '..');
const SCRIPT = path.join(WORKSPACE, 'scripts', 'thread.mjs');
const SAMPLE = path.join(WORKSPACE, '.thread');

function tempProject() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'thread-t5-'));
}

function copySample(root) {
  fs.cpSync(SAMPLE, path.join(root, '.thread'), {
    recursive: true,
    filter: (src) => !path.relative(SAMPLE, src).split(path.sep).includes('.git'),
  });
}

function run(args, cwd = WORKSPACE) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { cwd, encoding: 'utf8' });
}

function editJson(file, mutate) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(data);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

test('refs 列出直接引用它的卡片', () => {
  const result = run(['refs', 'FT-02']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /F-01/);
  assert.match(result.stdout, /属于/);
  assert.match(result.stdout, /#2/);
});

test('impact 返回一跳关系和涉及文件', () => {
  const result = run(['impact', '#18', '--depth', '1']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /FT-05/);
  assert.match(result.stdout, /接在/);
  assert.match(result.stdout, /import-wechat\.js/);
});

test('refs 找不到编号时报错', () => {
  const result = run(['refs', 'FT-99']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /找不到这个编号/);
});

test('流程指向不存在的功能能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/flows/F-01.json'), (flow) => {
    flow.featureId = 'FT-99';
  });
  const result = run(['validate', '--root', root]);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /featureId.*指向不存在的功能/);
});
