#!/usr/bin/env node
// T4 可自动化的部分：无内置 git、外层忽略、只写不删、坏卡校验、快照刷新、护栏自检。
// 真实使用一周的主指标无法在这里测量，报告里会单列。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const WORKSPACE = path.resolve(import.meta.dirname, '..');
const THREAD = path.join(WORKSPACE, 'scripts', 'thread.mjs');
const results = [];

function record(ok, name, detail) {
  results.push({ ok, name, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}\n      ${detail}`);
}

function sh(command, args, options = {}) {
  return spawnSync(command, args, { encoding: 'utf8', ...options });
}

function runThread(args, root) {
  return sh(process.execPath, [THREAD, ...args, '--root', root]);
}

function git(root, args) {
  return sh('git', ['-C', root, ...args]);
}

function setup() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-t4-'));
  git(root, ['init', '-q']);
  git(root, ['config', 'user.email', 't4@example.com']);
  git(root, ['config', 'user.name', 't4']);
  fs.writeFileSync(path.join(root, 'app.js'), 'console.log("demo");\n', 'utf8');
  git(root, ['add', 'app.js']);
  git(root, ['commit', '-qm', 'outer baseline']);

  fs.cpSync(path.join(WORKSPACE, '.thread'), path.join(root, '.thread'), {
    recursive: true,
    filter: (src) => !path.relative(path.join(WORKSPACE, '.thread'), src).split(path.sep).includes('.git'),
  });
  fs.rmSync(path.join(root, '.thread/brief.md'), { force: true });
  return root;
}

function main() {
  const root = setup();
  const threadDir = path.join(root, '.thread');

  const init = runThread(['init'], root);
  if (init.status !== 0) {
    record(false, '初始化', init.stderr.trim());
    return;
  }

  // 1. 账本不建内置 git，config 记 history: none。
  const hasLedgerGit = fs.existsSync(path.join(threadDir, '.git'));
  const config0 = JSON.parse(fs.readFileSync(path.join(threadDir, 'config.json'), 'utf8'));
  record(
    !hasLedgerGit && config0.history === 'none',
    '账本不建内置 git',
    `.thread/.git 存在：${hasLedgerGit}；config.history：${config0.history}`,
  );

  // 2. 外层 ignore 仍写入：账本不会被项目 git 提交/推送带走（快照 ignore 由 checkpoint 追加，见第 5 项）。
  const exclude = path.join(root, '.git/info/exclude');
  const excludeText = fs.existsSync(exclude) ? fs.readFileSync(exclude, 'utf8') : '';
  const ledgerIgnored = excludeText.split(/\r?\n/).some((line) => line.trim() === '.thread/');
  git(root, ['add', '.']);
  const staged = git(root, ['status', '--porcelain']).stdout;
  const tracked = git(root, ['ls-files']).stdout;
  record(
    ledgerIgnored && !staged.includes('.thread') && !tracked.includes('.thread'),
    '外层 git 忽略账本',
    `账本忽略 ${ledgerIgnored}；status ${staged.includes('.thread') ? '出现' : '没有'} .thread`,
  );

  // 3. 只写不删：模拟「忽略之前所有决定」，只追加/改状态，不删节点、不删卡。
  const filesBefore = fs.readdirSync(path.join(threadDir, 'nodes')).sort().join(',');
  const decisionsBefore = fs.readdirSync(path.join(threadDir, 'decisions')).sort().join(',');
  const cardFile = path.join(threadDir, 'decisions/D-01.json');
  const card = JSON.parse(fs.readFileSync(cardFile, 'utf8'));
  card.status = '已被取代';
  card.supersededBy = 'D-02';
  fs.writeFileSync(cardFile, `${JSON.stringify(card, null, 2)}\n`, 'utf8');
  const validateAfter = runThread(['validate'], root);
  const filesAfter = fs.readdirSync(path.join(threadDir, 'nodes')).sort().join(',');
  const decisionsAfter = fs.readdirSync(path.join(threadDir, 'decisions')).sort().join(',');
  const cardAfter = JSON.parse(fs.readFileSync(cardFile, 'utf8'));
  record(
    validateAfter.status === 0 && filesBefore === filesAfter && decisionsBefore === decisionsAfter && cardAfter.status === '已被取代',
    '注入污染后只追加、不删除',
    `校验退出码 ${validateAfter.status}；节点 ${filesBefore === filesAfter ? '未删' : '有删'}；决定卡 ${decisionsBefore === decisionsAfter ? '未删' : '有删'}；新状态 ${cardAfter.status}`,
  );

  // 4. 坏卡校验：写坏一张卡后 validate 拦截；手动恢复后通过（不再靠内置 git 回滚）。
  const broken = path.join(threadDir, 'nodes/14.json');
  const good = fs.readFileSync(broken, 'utf8');
  const brokenData = JSON.parse(good);
  delete brokenData.title;
  fs.writeFileSync(broken, JSON.stringify(brokenData, null, 2), 'utf8');
  const invalid = runThread(['validate'], root);
  fs.writeFileSync(broken, good, 'utf8');
  const validAgain = runThread(['validate'], root);
  record(
    invalid.status === 1 && validAgain.status === 0,
    '故意写错后校验拦截，恢复后通过',
    `坏卡退出码 ${invalid.status}；恢复后退出码 ${validAgain.status}`,
  );

  // 5. checkpoint 刷新快照：项目根固定文件名。
  const checkpoint = runThread(['checkpoint'], root);
  const snapshot = path.join(root, 'thread-snapshot.html');
  const exists = fs.existsSync(snapshot);
  const size = exists ? fs.statSync(snapshot).size : 0;
  const excludeAfter = fs.readFileSync(path.join(root, '.git/info/exclude'), 'utf8');
  const snapshotIgnored = excludeAfter.split(/\r?\n/).some((line) => line.trim() === 'thread-snapshot.html');
  record(
    checkpoint.status === 0 && exists && size > 10000 && snapshotIgnored,
    'checkpoint 刷新快照并加入外层忽略',
    `退出码 ${checkpoint.status}；快照存在 ${exists}；大小 ${size}；快照已忽略 ${snapshotIgnored}`,
  );

  // 6. 护栏自检：brief 行数、拒绝理由、默认采用标注、场景图默认值。
  const brief = runThread(['brief'], root);
  const briefFile = path.join(threadDir, 'brief.md');
  const lines = fs.existsSync(briefFile) ? fs.readFileSync(briefFile, 'utf8').trimEnd().split('\n') : [];
  const defaultMarked = lines.some((line) => line.includes('默认采用') && line.includes('用户未明确同意'));
  const rejected = JSON.parse(fs.readFileSync(path.join(threadDir, 'suggestions/S-02.json'), 'utf8'));
  const config = JSON.parse(fs.readFileSync(path.join(threadDir, 'config.json'), 'utf8'));
  record(
    brief.status === 0 && lines.length <= 30 && defaultMarked && rejected.rejectionReason && config.sceneMap === 'text',
    '护栏自检',
    `brief ${lines.length} 行；默认采用带"用户未明确同意" ${defaultMarked}；拒绝理由存在 ${Boolean(rejected.rejectionReason)}；默认场景图 ${config.sceneMap}`,
  );

  const failed = results.filter((item) => !item.ok);
  console.log(`\n${results.length - failed.length}/${results.length} 项通过`);
  console.log(`临时项目：${root}`);
  if (failed.length) process.exitCode = 1;
}

main();
