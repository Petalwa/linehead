#!/usr/bin/env node
// 线头兜底检查（Claude Code Stop hook）。
// 只做检查：会话里改过项目文件、但之后没写账本卡片时，提醒一次。
// 不生成总结内容，不写卡片；同一会话提醒次数有上限。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_REMINDERS_PER_SESSION = 2;
const LEDGER_WRITE_DIRS = ['nodes', 'decisions', 'suggestions', 'flows'];
const EDIT_TOOLS = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit']);

function exitOk() {
  process.exit(0);
}

function readStdin() {
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function readState(file) {
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function writeState(file, state) {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`, 'utf8');
  } catch {
    // 状态写不了就退化为每次都可能提醒，仍然受 stop_hook_active 保护
  }
}

function findProjectRoot(start) {
  let dir = path.resolve(start);
  for (;;) {
    if (fs.existsSync(path.join(dir, '.thread'))) return dir;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function expandHome(value) {
  if (typeof value !== 'string') return '';
  if (value === '~') return os.homedir();
  if (value.startsWith('~/')) return path.join(os.homedir(), value.slice(2));
  return value;
}

function toolUses(transcriptPath) {
  const file = expandHome(transcriptPath);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch {
    return [];
  }
  const uses = [];
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const content = entry?.message?.content;
    if (!Array.isArray(content)) continue;
    for (const block of content) {
      if (block?.type !== 'tool_use' || !EDIT_TOOLS.has(block.name)) continue;
      const input = block.input ?? {};
      const filePath = input.file_path ?? input.notebook_path ?? input.path;
      if (typeof filePath !== 'string' || !filePath) continue;
      uses.push({ tool: block.name, filePath });
    }
  }
  return uses;
}

function classify(use, projectRoot) {
  const absolute = path.resolve(projectRoot, expandHome(use.filePath));
  const rel = path.relative(projectRoot, absolute);
  if (!rel || rel.startsWith('..')) return 'outside';
  const parts = rel.split(path.sep);
  if (parts[0] !== '.thread') return 'project';
  if (parts[1] === 'brief.md') return 'ledgerBrief';
  if (parts.length > 2 && LEDGER_WRITE_DIRS.includes(parts[1])) return 'ledgerCard';
  return 'ledgerOther';
}

function main() {
  let input = {};
  try {
    input = JSON.parse(readStdin() || '{}');
  } catch {
    exitOk();
  }
  if (input.stop_hook_active) exitOk();

  const projectRoot = findProjectRoot(input.cwd || process.cwd());
  if (!projectRoot) exitOk();

  const sessionId = String(input.session_id || 'unknown');
  const stateFile = path.join(projectRoot, '.thread', '.hook-state.json');
  const state = readState(stateFile);
  const sessions = state.sessions && typeof state.sessions === 'object' ? state.sessions : {};
  const session = sessions[sessionId] ?? { reminders: 0 };

  if ((session.reminders ?? 0) >= MAX_REMINDERS_PER_SESSION) exitOk();

  // 从 transcript 还原：最近一次改项目文件 vs 最近一次写账本卡片。
  const uses = toolUses(input.transcript_path);
  let lastProjectEdit = -1;
  let lastCardEdit = -1;
  uses.forEach((use, index) => {
    const kind = classify(use, projectRoot);
    if (kind === 'project') lastProjectEdit = index;
    if (kind === 'ledgerCard') lastCardEdit = index;
  });

  if (lastProjectEdit === -1 || lastProjectEdit < lastCardEdit) exitOk();

  session.reminders = (session.reminders ?? 0) + 1;
  sessions[sessionId] = session;
  const ids = Object.keys(sessions);
  if (ids.length > 50) {
    for (const key of ids.slice(0, ids.length - 50)) delete sessions[key];
  }
  writeState(stateFile, { ...state, sessions });

  const reason = [
    '线头检查：这一轮改过项目文件，但之后没有往 .thread/ 写节点卡。',
    '如果这次改动让项目现状变了，请按 thread-ledger 规则用一句话补一个节点（必要时附决定卡/建议卡），再跑 validate、brief 和 commit。',
    '如果只是文件改动、调试过程或没结论的试探，忽略这条提醒，不要写卡。',
  ].join('');

  process.stdout.write(`${JSON.stringify({ decision: 'block', reason })}\n`);
  exitOk();
}

main();
