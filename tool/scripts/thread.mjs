#!/usr/bin/env node
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { loadLedger, validateLedger, ensureThreadDirs, threadDir } from './lib/ledger.mjs';
import { buildBrief } from './lib/brief.mjs';
import {
  buildRefIndex,
  resolveKey,
  refsOf,
  impactOf,
  formatEdge,
  collectFiles,
} from './lib/refs.mjs';

function parseArgs(argv) {
  const args = { command: argv[0], root: process.cwd(), stdout: false };
  for (let i = 1; i < argv.length; i += 1) {
    if (argv[i] === '--root') {
      args.root = path.resolve(argv[i + 1] ?? '.');
      i += 1;
    } else if (argv[i] === '--stdout') {
      args.stdout = true;
    }
  }
  return args;
}

function runGit(args, options = {}) {
  return spawnSync('git', args, { encoding: 'utf8', ...options });
}

function printErrors(errors) {
  console.error(`账本校验：${errors.length} 处问题`);
  errors.forEach((error, index) => {
    const field = error.field ? ` · 字段 "${error.field}"` : '';
    console.error(`  ${index + 1}. ${error.file}${field}：${error.message}`);
  });
}

function countSummary(ledger) {
  return `${ledger.nodes.length} 个节点、${ledger.decisions.length} 张决定卡、${ledger.suggestions.length} 张建议卡、${ledger.flows.length} 条流程、${ledger.features.length} 个功能`;
}

function validateOrExit(root) {
  const ledger = loadLedger(root);
  const errors = validateLedger(ledger);
  if (errors.length) {
    printErrors(errors);
    process.exitCode = 1;
    return null;
  }
  return ledger;
}

function appendExcludeLine(root, absoluteDir, label, isDir = true) {
  const top = runGit(['-C', root, 'rev-parse', '--show-toplevel']);
  if (top.status !== 0) {
    console.log('· 外层不是 git 仓库，跳过 .git/info/exclude');
    return;
  }
  const topLevel = top.stdout.trim();
  const gitDirResult = runGit(['-C', root, 'rev-parse', '--absolute-git-dir']);
  if (gitDirResult.status !== 0) {
    console.log('· 读不到外层 git 目录，跳过 exclude');
    return;
  }
  const excludeFile = path.join(gitDirResult.stdout.trim(), 'info', 'exclude');
  const rel = path.relative(topLevel, absoluteDir).split(path.sep).join('/');
  if (!rel || rel.startsWith('..')) {
    console.log(`· ${label} 不在外层仓库内，跳过 exclude`);
    return;
  }
  // 目录才带结尾斜杠；快照是文件，带斜杠 git 不会忽略。
  const line = isDir ? `${rel}/` : rel;
  fs.mkdirSync(path.dirname(excludeFile), { recursive: true });
  const current = fs.existsSync(excludeFile) ? fs.readFileSync(excludeFile, 'utf8') : '';
  const exists = current.split(/\r?\n/).some((item) => item.trim() === line);
  if (exists) {
    console.log(`· 外层 exclude 已包含 ${line}`);
    return;
  }
  const prefix = current.length > 0 && !current.endsWith('\n') ? '\n' : '';
  fs.appendFileSync(excludeFile, `${prefix}${line}\n`, 'utf8');
  console.log(`· 已往外层 .git/info/exclude 追加 ${line}`);
}

function appendExclude(root) {
  appendExcludeLine(root, threadDir(root), '.thread');
}

function cmdInit(root) {
  const dir = threadDir(root);
  const configFile = path.join(dir, 'config.json');
  const hadConfig = fs.existsSync(configFile);
  ensureThreadDirs(dir);

  if (!hadConfig) {
    fs.writeFileSync(
      configFile,
      `${JSON.stringify({ schemaVersion: 1, sceneMap: 'text', focusNode: null, checkpoints: 0 }, null, 2)}\n`,
      'utf8',
    );
    console.log('· 已写入 config.json（sceneMap: text）');
  } else {
    console.log('· config.json 已存在，保留已有字段');
  }

  const ignoreFile = path.join(dir, '.gitignore');
  if (!fs.existsSync(ignoreFile)) {
    fs.writeFileSync(ignoreFile, '.hook-state.json\n', 'utf8');
  }

  // 账本不建内置 git：对用户没用、占体积，AI 的记忆另有其所，账本只做当前状态的可读记录。
  // 外层仓库的忽略仍然要加——这是防止账本被项目提交/推送带走的关键。
  let config = null;
  try {
    config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  } catch {
    config = null;
  }
  if (config && typeof config === 'object') {
    if (config.history !== 'none') {
      config.history = 'none';
      fs.writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
      console.log('· config.json 记录 history: none（账本不存本机历史）');
    }
  }

  appendExclude(root);

  const ledger = validateOrExit(root);
  if (ledger) {
    console.log(`✓ 初始化完成：${countSummary(ledger)}，校验通过`);
    console.log(`  账本位置：${dir}`);
    try {
      const registry = registerProject(root);
      console.log(`· 已记入项目列表（${path.basename(path.resolve(root))}）：${registry}`);
    } catch (error) {
      console.log(`· 项目列表写入失败（不影响使用）：${error.message}`);
    }
  }
}

function cmdValidate(root) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  console.log(`✓ 校验通过：${countSummary(ledger)}`);
}

function cmdBrief(root) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  const { content, lines } = buildBrief(ledger);
  const file = path.join(threadDir(root), 'brief.md');
  fs.writeFileSync(file, content, 'utf8');
  if (lines.length > 30) {
    console.error(`brief 超过 30 行（${lines.length}），已截断`);
    process.exitCode = 1;
  }
  if (process.argv.includes('--stdout')) {
    process.stdout.write(content);
  } else {
    console.log(`✓ brief.md 已重算（${lines.length} 行）：${file}`);
  }
}

// 账本不存本机历史。命令保留是为了兼容旧调用路径，只做校验并明确告知，不再建 git 仓库。
function cmdCommit(root) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  console.log('· 账本不存本机历史（已去掉内置 git），无需提交；当前状态已写在 .thread/，快照已刷新。');
  try {
    registerProject(root);
  } catch {
    // 项目列表写不了不影响账本本身
  }
}

function cmdCheckpoint(root, argv = []) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  cmdBrief(root);
  if (process.exitCode === 1) return;

  const configFile = path.join(threadDir(root), 'config.json');
  const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
  config.checkpoints = (config.checkpoints ?? 0) + 1;
  writeJsonAtomic(configFile, config);
  console.log(`✓ 检查点 #${config.checkpoints}：校验通过，简报已重算`);

  // 账本不存历史，--no-commit 参数保留兼容但不再有存档动作。
  if (argv.includes('--no-commit')) {
    console.log('· --no-commit 已无实际作用（账本不存历史）');
  }
  // 每次检查点顺手把快照刷到项目根固定文件名，用户双击同一个文件永远是最新，不用跑服务。
  writeSnapshot(root, path.join(root, 'thread-snapshot.html'), { exclude: true });
}

// 账本不存本机历史，无法回退。命令保留是为了兼容旧调用路径，明确告知并给出手动改卡的办法。
function cmdUndo(root) {
  console.error('✗ 账本不存本机历史（已去掉内置 git），没有可退回的检查点。');
  console.error('  要改回某张卡，直接用 set 命令改状态/属性，或手动编辑 .thread/ 里对应的 JSON 文件。');
  process.exitCode = 1;
}

const TOOL_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REGISTRY_FILE =
  process.env.THREAD_REGISTRY ?? path.join(os.homedir(), '.xiantou', 'projects.json');

function readRegistryFile() {
  try {
    const data = JSON.parse(fs.readFileSync(REGISTRY_FILE, 'utf8'));
    return {
      schemaVersion: 1,
      projects: Array.isArray(data.projects) ? data.projects : [],
    };
  } catch {
    return { schemaVersion: 1, projects: [] };
  }
}

function cmdProjects(root, argv) {
  const exportTo = flagValue(argv, '--export');
  const importFrom = flagValue(argv, '--import');

  if (importFrom) {
    const file = path.resolve(root, importFrom);
    let incoming = null;
    try {
      incoming = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch (error) {
      console.error(`✗ 读不懂 ${file}：${error.message}`);
      process.exitCode = 1;
      return;
    }
    const list = Array.isArray(incoming?.projects) ? incoming.projects : [];
    const current = readRegistryFile();
    let added = 0;
    let updated = 0;
    list.forEach((entry) => {
      if (!entry || typeof entry.root !== 'string' || !entry.root.trim()) return;
      const absolute = path.resolve(entry.root);
      const name = typeof entry.name === 'string' && entry.name.trim() ? entry.name : path.basename(absolute);
      const existing = current.projects.find((item) => path.resolve(item.root) === absolute);
      if (existing) {
        existing.name = name;
        updated += 1;
      } else {
        current.projects.push({ root: absolute, name, updatedAt: entry.updatedAt ?? null });
        added += 1;
      }
    });
    fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
    writeJsonAtomic(REGISTRY_FILE, current);
    console.log(`✓ 已导入项目列表：新增 ${added} 个，更新 ${updated} 个（${REGISTRY_FILE}）`);
    return;
  }

  if (exportTo) {
    const file = path.resolve(root, exportTo);
    const data = readRegistryFile();
    fs.mkdirSync(path.dirname(file), { recursive: true });
    writeJsonAtomic(file, data);
    console.log(`✓ 已导出 ${data.projects.length} 个项目：${file}`);
    console.log('  换机器时用 projects --import 导回去（路径按原样保存）。');
    return;
  }

  const data = readRegistryFile();
  if (data.projects.length === 0) {
    console.log('· 项目列表是空的。在项目里跑一次 init 就会登记。');
    return;
  }
  data.projects.forEach((entry) => {
    const exists = fs.existsSync(path.join(entry.root, '.thread'));
    console.log(`${exists ? '✓' : '×'} ${entry.name}\t${entry.root}\t${entry.updatedAt ?? '未记录'}`);
  });
}

function registerProject(root) {
  const data = readRegistryFile();
  const absolute = path.resolve(root);
  const name = path.basename(absolute) || absolute;
  const existing = data.projects.find((entry) => path.resolve(entry.root) === absolute);
  if (existing) {
    existing.name = name;
    existing.updatedAt = nowIso();
  } else {
    data.projects.push({ root: absolute, name, updatedAt: nowIso() });
  }
  fs.mkdirSync(path.dirname(REGISTRY_FILE), { recursive: true });
  writeJsonAtomic(REGISTRY_FILE, data);
  return REGISTRY_FILE;
}

// AI 画的图：.thread/figures/*.svg，一张一个文件，按文件名排序，图名即去掉 .svg 的文件名。
// 与查看器 server.mjs 的 loadFigures 保持一致；坏文件跳过，不让图拖垮整份快照。
function loadFigures(root) {
  const dir = path.join(threadDir(root), 'figures');
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith('.svg'))
    .sort()
    .flatMap((name) => {
      try {
        return [{ name: name.replace(/\.svg$/i, ''), svg: fs.readFileSync(path.join(dir, name), 'utf8') }];
      } catch {
        return [];
      }
    });
}

// 英文内容包：.thread/i18n.en.json 可选。存在则把账本自由文本翻成英文，
// 用 buildBrief(...,'en') 重算英文简报；不存在时英文版退回中文内容（不会凭空机翻）。
// 枚举字段（type/status/granularity 等）是数据契约，不在这里改，交给查看器按语言显示。
function loadEnglishPack(root) {
  try {
    const data = JSON.parse(fs.readFileSync(path.join(threadDir(root), 'i18n.en.json'), 'utf8'));
    return data && typeof data === 'object' ? data : null;
  } catch {
    return null;
  }
}

function localizeLedger(ledger, pack) {
  if (!pack) return null;
  const clone = (value) => JSON.parse(JSON.stringify(value));
  const pick = (group, id, field) => pack[group]?.[String(id)]?.[field];
  const out = {
    config: clone(ledger.config),
    nodes: ledger.nodes.map((entry) => {
      const data = clone(entry.data);
      const t = pick('nodes', data.id, 'title');
      if (t) data.title = t;
      if (data.provenance?.sessionExcerpt) {
        const s = pick('nodes', data.id, 'sessionExcerpt');
        if (s) data.provenance.sessionExcerpt.text = s;
      }
      const rc = pick('nodes', data.id, 'restartCondition');
      if (rc) data.restartCondition = rc;
      return { ...entry, data };
    }),
    decisions: ledger.decisions.map((entry) => {
      const data = clone(entry.data);
      for (const field of ['want', 'chose', 'rejected', 'restartCondition']) {
        const v = pick('decisions', data.id, field);
        if (v) data[field] = v;
      }
      return { ...entry, data };
    }),
    suggestions: ledger.suggestions.map((entry) => {
      const data = clone(entry.data);
      for (const field of ['claim', 'rejectionReason']) {
        const v = pick('suggestions', data.id, field);
        if (v) data[field] = v;
      }
      for (const field of ['relevance', 'maintenanceCost', 'smallerTest', 'previouslyRejected']) {
        const v = pack.suggestions?.[String(data.id)]?.fourQuestions?.[field];
        if (v) data.fourQuestions = { ...(data.fourQuestions ?? {}), [field]: v };
      }
      return { ...entry, data };
    }),
    flows: ledger.flows.map((entry) => {
      const data = clone(entry.data);
      const n = pick('flows', data.id, 'name');
      if (n) data.name = n;
      data.steps = (data.steps ?? []).map((step) => {
        const v = pack.flows?.[String(data.id)]?.steps?.[String(step.id)];
        return v ? { ...step, text: v } : step;
      });
      return { ...entry, data };
    }),
    features: ledger.features.map((entry) => {
      const data = clone(entry.data);
      const n = pick('features', data.id, 'name');
      if (n) data.name = n;
      return { ...entry, data };
    }),
  };
  if (pack.config?.pitch && out.config) out.config.pitch = pack.config.pitch;
  return out;
}

function payloadFromLedger(ledger, brief, figures) {
  return {
    config: ledger.config,
    nodes: [...ledger.nodes].map((entry) => entry.data).sort((a, b) => a.id - b.id),
    decisions: ledger.decisions.map((entry) => entry.data),
    suggestions: ledger.suggestions.map((entry) => entry.data),
    flows: ledger.flows.map((entry) => entry.data),
    features: ledger.features.map((entry) => entry.data),
    figures,
    brief,
    loadErrors: [],
  };
}

// 把账本写成单文件快照。一份账本导出两版：
//   thread-snapshot.html     中文版——界面锁中文，内容中文（含英文包时视角也固定为中文）
//   thread-snapshot-en.html  英文版——界面锁英文，内容按 i18n.en.json 翻成英文；没有英文包则不生成
// 快照锁语言：URL ?lang= 和本地存储都改不动，双击哪份就是哪一版，不会再出现英文界面配中文内容。
function writeSnapshot(root, out, options = {}) {
  const ledger = validateOrExit(root);
  if (!ledger) return false;

  const templateFile = path.join(TOOL_ROOT, 'viewer', 'dist-snapshot', 'index.html');
  if (!fs.existsSync(templateFile)) {
    console.error('✗ 找不到快照模板 viewer/dist-snapshot/index.html');
    console.error('  在 viewer/ 里跑一次 npm install && npm run build:snapshot');
    process.exitCode = 1;
    return false;
  }

  let brief = '';
  try {
    brief = fs.readFileSync(path.join(threadDir(root), 'brief.md'), 'utf8');
  } catch {
    brief = '';
  }
  const figures = loadFigures(root);
  const template = fs.readFileSync(templateFile, 'utf8');

  const emit = (target, payload) => {
    // 防止数据里出现 </script> 把脚本截断。
    const json = JSON.stringify(payload).replace(/</g, '\\u003c');
    const html = template.replace('</body>', `<script>window.__THREAD_LEDGER__=${json};</script></body>`);
    fs.writeFileSync(target, html, 'utf8');
    if (options.exclude) appendExcludeLine(root, target, '快照', false);
    console.log(`✓ 已导出快照：${target}（${(Buffer.byteLength(html) / 1024).toFixed(0)} KB，单文件，直接双击打开）`);
  };

  // 中文版：写到调用方指定的路径（默认 thread-snapshot.html）。
  const zhPayload = payloadFromLedger(ledger, brief, figures);
  zhPayload.uiLang = 'zh';
  emit(out, zhPayload);

  // 英文版：与中文版同目录，文件名加 -en 后缀（--out 指定时同样加后缀）。
  const pack = loadEnglishPack(root);
  const enLedger = localizeLedger(ledger, pack);
  if (enLedger) {
    const enBrief = buildBrief(enLedger, 'en').content;
    const enFigures = figures.map((f) => ({
      ...f,
      name: pack?.figures?.[f.name] ?? f.name,
      svg: pack?.figuresSvg?.[`${f.name}.svg`] ?? f.svg,
    }));
    const enPayload = payloadFromLedger(enLedger, enBrief, enFigures);
    enPayload.uiLang = 'en';
    const ext = path.extname(out);
    const enOut = `${out.slice(0, ext.length ? -ext.length : undefined)}-en${ext}`;
    emit(enOut, enPayload);
  }
  return true;
}

function cmdExport(root, argv) {
  const out = path.resolve(root, flagValue(argv, '--out') ?? 'thread-snapshot.html');
  writeSnapshot(root, out, { exclude: true });
}

// WorkBuddy 技能默认装「项目级」：只在当前项目生效、随项目走，别的项目不挂。
// 桌面技能没有可靠的会话结束钩子，所以只装技能 + 详细规则，不写 settings、不装 hook。
// --scope user 才装用户级（所有项目共用），给确实想全局用的人；THREAD_WORKBUDDY_HOME 只给测试隔离用。
function cmdInstallWorkbuddy(root, argv) {
  const scope = flagValue(argv, '--scope') ?? 'project';
  if (!['project', 'user'].includes(scope)) {
    console.error('✗ --scope 只能是 project 或 user');
    process.exitCode = 1;
    return;
  }
  const lang = flagValue(argv, '--lang') ?? 'zh';
  if (!['zh', 'en'].includes(lang)) {
    console.error('✗ --lang 只能是 zh 或 en');
    process.exitCode = 1;
    return;
  }
  const home =
    scope === 'user'
      ? process.env.THREAD_WORKBUDDY_HOME ?? path.join(os.homedir(), '.workbuddy')
      : path.join(root, '.workbuddy');
  const skillDir = path.join(home, 'skills', 'thread-ledger');
  const refsDir = path.join(skillDir, 'references');
  const en = lang === 'en';
  const template = path.join(TOOL_ROOT, 'skill', en ? 'SKILL.workbuddy.en.md' : 'SKILL.workbuddy.md');
  const fullRules = path.join(TOOL_ROOT, 'skill', en ? 'SKILL.en.md' : 'SKILL.md');
  if (!fs.existsSync(template) || !fs.existsSync(fullRules)) {
    console.error('✗ 找不到技能模板，确认安装包完整');
    process.exitCode = 1;
    return;
  }
  fs.mkdirSync(refsDir, { recursive: true });
  const replaceHome = (text) => text.split('<THREAD_HOME>').join(TOOL_ROOT);
  const skillTarget = path.join(skillDir, 'SKILL.md');
  const refsTarget = path.join(refsDir, 'thread-rules.md');
  fs.writeFileSync(skillTarget, replaceHome(fs.readFileSync(template, 'utf8')), 'utf8');
  fs.writeFileSync(refsTarget, replaceHome(fs.readFileSync(fullRules, 'utf8')), 'utf8');

  console.log(`✓ WorkBuddy 技能已装到 ${skillTarget}（${en ? '英文' : '中文'}）`);
  console.log(`✓ 详细规则已装到 ${refsTarget}（${en ? '英文' : '中文'}）`);
  console.log(scope === 'project' ? '· 项目级：只在这个项目生效，别的项目不挂' : '· 用户级：所有项目共用');
  console.log('· 不装 Stop hook：WorkBuddy 桌面技能没有可靠的会话结束事件，收尾写卡由技能内硬规则保证');
  // 项目级技能写进项目目录，加进外层 git 忽略，避免被项目提交带走（不改项目文件本身）。
  if (scope === 'project') appendExcludeLine(root, skillDir, '项目级技能');
  console.log('下一步：在 WorkBuddy 里对 AI 说「用线头记着这个项目」');
}

function cmdInstall(root, argv) {
  const ai = flagValue(argv, '--ai') ?? 'claude';
  if (!['claude', 'workbuddy'].includes(ai)) {
    console.error('✗ --ai 只能是 claude 或 workbuddy');
    process.exitCode = 1;
    return;
  }
  if (ai === 'workbuddy') {
    cmdInstallWorkbuddy(root, argv);
    return;
  }
  const scope = flagValue(argv, '--scope') ?? 'project';
  if (!['project', 'user'].includes(scope)) {
    console.error('✗ --scope 只能是 project 或 user');
    process.exitCode = 1;
    return;
  }
  const lang = flagValue(argv, '--lang') ?? 'zh';
  if (!['zh', 'en'].includes(lang)) {
    console.error('✗ --lang 只能是 zh 或 en');
    process.exitCode = 1;
    return;
  }

  const base = scope === 'user' ? path.join(os.homedir(), '.claude') : path.join(root, '.claude');
  const skillSource = path.join(TOOL_ROOT, 'skill', lang === 'en' ? 'SKILL.en.md' : 'SKILL.md');
  const hookSource = path.join(TOOL_ROOT, 'skill', 'hooks', 'thread-check.mjs');
  if (!fs.existsSync(skillSource) || !fs.existsSync(hookSource)) {
    console.error(`✗ 找不到 skill 文件，确认安装包完整：${skillSource}`);
    process.exitCode = 1;
    return;
  }

  const skillDir = path.join(base, 'skills', 'thread-ledger');
  const hookDir = path.join(base, 'hooks');
  fs.mkdirSync(skillDir, { recursive: true });
  fs.mkdirSync(hookDir, { recursive: true });

  // 把占位符换成真实安装路径，用户和 AI 都不用再手改。
  const skillText = fs.readFileSync(skillSource, 'utf8').split('<THREAD_HOME>').join(TOOL_ROOT);
  const skillTarget = path.join(skillDir, 'SKILL.md');
  fs.writeFileSync(skillTarget, skillText, 'utf8');

  const hookTarget = path.join(hookDir, 'thread-check.mjs');
  fs.copyFileSync(hookSource, hookTarget);

  const settingsFile = path.join(base, 'settings.json');
  let settings = {};
  if (fs.existsSync(settingsFile)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
    } catch (error) {
      console.error(`✗ ${settingsFile} 不是合法 JSON，没有改动它：${error.message}`);
      process.exitCode = 1;
      return;
    }
  }

  settings.hooks = settings.hooks && typeof settings.hooks === 'object' ? settings.hooks : {};
  const stop = Array.isArray(settings.hooks.Stop) ? settings.hooks.Stop : [];
  const installed = JSON.stringify(stop).includes('thread-check.mjs');
  if (!installed) {
    const command =
      scope === 'user'
        ? `node "${hookTarget}"`
        : 'node "$CLAUDE_PROJECT_DIR"/.claude/hooks/thread-check.mjs';
    stop.push({ hooks: [{ type: 'command', command, timeout: 10 }] });
    settings.hooks.Stop = stop;
    writeJsonAtomic(settingsFile, settings);
  }

  console.log(`✓ skill 已装到 ${skillTarget}（${lang === 'en' ? '英文' : '中文'}）`);
  console.log(`✓ hook 已装到 ${hookTarget}`);
  console.log(installed ? '· settings.json 里已有线头 hook，跳过' : `✓ settings.json 已合并 Stop hook：${settingsFile}`);
  console.log('下一步：对 AI 说「用线头记着这个项目」');
}

function flagValue(argv, name) {
  const index = argv.indexOf(name);
  return index >= 0 ? argv[index + 1] : undefined;
}

function nowIso() {
  const date = new Date();
  const offset = -date.getTimezoneOffset();
  const pad = (value) => String(Math.floor(Math.abs(value))).padStart(2, '0');
  const sign = offset >= 0 ? '+' : '-';
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}${sign}${pad(offset / 60)}:${pad(offset % 60)}`;
}

function writeJsonAtomic(file, data) {
  const temp = `${file}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  fs.renameSync(temp, file);
}

function readInput(argv) {
  const inline = flagValue(argv, '--json');
  const raw = inline ?? fs.readFileSync(0, 'utf8');
  if (!raw || !raw.trim()) {
    throw new Error('没有输入：用 --json 传，或把 JSON 从标准输入喂进来');
  }
  return JSON.parse(raw);
}

function nextId(kind, ledger) {
  if (kind === 'node') {
    return Math.max(0, ...ledger.nodes.map((entry) => entry.data?.id ?? 0)) + 1;
  }
  const lists = {
    decision: ledger.decisions,
    suggestion: ledger.suggestions,
    flow: ledger.flows,
    feature: ledger.features,
  };
  const list = lists[kind];
  const prefix = { decision: 'D-', suggestion: 'S-', flow: 'F-', feature: 'FT-' }[kind];
  const numbers = list
    .map((entry) => Number(String(entry.data?.id ?? '').slice(prefix.length)))
    .filter((value) => Number.isFinite(value));
  return `${prefix}${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}`;
}

function writeAndValidate(root, file, data) {
  const previous = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  writeJsonAtomic(file, data);
  const ledger = loadLedger(root);
  const errors = validateLedger(ledger);
  if (errors.length) {
    if (previous == null) fs.rmSync(file, { force: true });
    else fs.writeFileSync(file, previous, 'utf8');
    printErrors(errors);
    // 明确告知写入已被撤销，避免 AI 误以为文件还在、继续往下走。
    console.error('本次写入已回滚，账本未变。');
    process.exitCode = 1;
    return null;
  }
  return ledger;
}

function cmdAdd(root, argv) {
  const kind = argv[1];
  if (!['node', 'decision', 'suggestion', 'flow', 'feature'].includes(kind)) {
    console.error('用法：add node|decision|suggestion|flow|feature（JSON 从 --json 或标准输入读）');
    process.exitCode = 1;
    return;
  }

  const dir = threadDir(root);
  const ledger = loadLedger(root);
  let input;
  try {
    input = readInput(argv);
  } catch (error) {
    console.error(`✗ 读不懂输入：${error.message}`);
    process.exitCode = 1;
    return;
  }

  if (kind === 'node') {
    const node = {
      schemaVersion: 1,
      id: nextId('node', ledger),
      title: input.title,
      type: input.type,
      granularity: input.granularity ?? '事项',
      status: input.status ?? '进行中',
      time: input.time ?? nowIso(),
      provenance: { files: input.files ?? [] },
      links: {
        decisions: input.decisions ?? [],
        suggestions: input.suggestions ?? [],
        flows: input.flows ?? [],
      },
    };
    if (input.lane) node.lane = input.lane;
    if (input.parentId != null) node.parentId = input.parentId;
    if (input.mergedFrom) node.mergedFrom = input.mergedFrom;
    if (input.restartCondition) node.restartCondition = input.restartCondition;
    if (Array.isArray(input.featureIds) && input.featureIds.length) node.featureIds = input.featureIds;
    if (input.gitSha) node.provenance.gitSha = input.gitSha;
    if (input.excerpt) node.provenance.sessionExcerpt = { text: input.excerpt, aiParaphrased: true };

    const written = writeAndValidate(root, path.join(dir, 'nodes', `${node.id}.json`), node);
    if (!written) return;
    // 焦点只由里程碑、显式 focus、或"还没有焦点"这三种情况移动，细节节点不抢焦点。
    const configFile = path.join(dir, 'config.json');
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (input.focus === true || node.granularity === '里程碑' || config.focusNode == null) {
      config.focusNode = node.id;
      writeJsonAtomic(configFile, config);
    }
    console.log(`✓ 已写节点 #${node.id} ${node.status}·${node.granularity} ${node.title}`);
    return;
  }

  if (kind === 'decision') {
    const card = {
      schemaVersion: 1,
      id: nextId('decision', ledger),
      nodeId: input.nodeId,
      want: input.want,
      chose: input.chose,
      rejected: input.rejected,
      restartCondition: input.restartCondition,
      // 缺 status 时落「待定」：不触发「已定」才要求的 rejected / restartCondition 必填，
      // 也不会把没表态的决定默认成已定；如实补一句提示让 AI 知道可以再改。
      status: input.status ?? '待定',
    };
    if (input.supersededBy) card.supersededBy = input.supersededBy;
    if (!writeAndValidate(root, path.join(dir, 'decisions', `${card.id}.json`), card)) return;
    linkToNode(root, card.nodeId, 'decisions', card.id);
    console.log(`✓ 已写决定卡 ${card.id}（挂在 #${card.nodeId}）`);
    return;
  }

  if (kind === 'suggestion') {
    if (input.status === '默认采用') {
      console.error('✗ 刚提出的建议不能直接写「默认采用」：先挂「待表态」，过了下一个检查点再判断。');
      process.exitCode = 1;
      return;
    }
    const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
    const card = {
      schemaVersion: 1,
      id: nextId('suggestion', ledger),
      nodeId: input.nodeId,
      claim: input.claim,
      status: input.status ?? '待表态',
      proposedAt: config.checkpoints ?? 0,
    };
    if (input.fourQuestions) card.fourQuestions = input.fourQuestions;
    if (input.rejectionReason) card.rejectionReason = input.rejectionReason;
    if (!writeAndValidate(root, path.join(dir, 'suggestions', `${card.id}.json`), card)) return;
    linkToNode(root, card.nodeId, 'suggestions', card.id);
    console.log(`✓ 已写建议卡 ${card.id} ${card.status}（挂在 #${card.nodeId}）`);
    return;
  }

  if (kind === 'feature') {
    const feature = {
      schemaVersion: 1,
      id: nextId('feature', ledger),
      name: input.name,
      sinceNode: input.sinceNode,
    };
    if (input.parentId) feature.parentId = input.parentId;
    if (input.note) feature.note = input.note;
    if (!writeAndValidate(root, path.join(dir, 'features', `${feature.id}.json`), feature)) return;
    console.log(`✓ 已写功能 ${feature.id} ${feature.name}（从 #${feature.sinceNode} 开始有）`);
    return;
  }

  const stepsInput = input.steps ?? [];
  const flow = {
    schemaVersion: 1,
    id: nextId('flow', ledger),
    name: input.name,
    steps: stepsInput.map((step, index) => {
      const built = {
        id: step.id ?? index + 1,
        text: step.text,
        status: step.status ?? '未验证',
        asOfNode: step.asOfNode,
      };
      if (step.evidence) {
        const files = step.evidence.files ?? [];
        built.evidence = makeEvidence(
          root,
          step.evidence.command,
          step.evidence.expect,
          files,
          step.evidence.result ?? 'pass',
        );
      }
      return built;
    }),
  };
  if (input.featureId) flow.featureId = input.featureId;
  if (!writeAndValidate(root, path.join(dir, 'flows', `${flow.id}.json`), flow)) return;
  console.log(`✓ 已写流程 ${flow.id} ${flow.name}（${flow.steps.length} 步）`);
}

function linkToNode(root, nodeId, key, id) {
  const file = path.join(threadDir(root), 'nodes', `${nodeId}.json`);
  if (!fs.existsSync(file)) return;
  const node = JSON.parse(fs.readFileSync(file, 'utf8'));
  node.links = node.links ?? {};
  const list = Array.isArray(node.links[key]) ? node.links[key] : [];
  if (!list.includes(id)) {
    node.links[key] = [...list, id];
    writeAndValidate(root, file, node);
  }
}

// 证据的指纹：命令 + 涉及文件的内容。文件内容变了，指纹就变，旧证据作废。
function evidenceHash(root, command, files) {
  const digest = crypto.createHash('sha1').update(command);
  for (const rel of [...files].sort()) {
    digest.update(`\0${rel}\0`);
    try {
      digest.update(fs.readFileSync(path.join(root, rel)));
    } catch {
      digest.update('<missing>');
    }
  }
  return digest.digest('hex').slice(0, 16);
}

function makeEvidence(root, command, expect, files, result) {
  return {
    command,
    expect,
    files,
    at: nowIso(),
    result,
    hash: evidenceHash(root, command, files),
  };
}

function cmdFlow(root, argv) {  const id = argv[1];
  const file = id ? path.join(threadDir(root), 'flows', `${id}.json`) : '';
  if (!id || !fs.existsSync(file)) {
    console.error('用法：flow <F-01> --step 2 --status 能走通 --as-of 16  |  --add-step "文案" --as-of 16  |  --name "新名字"');
    process.exitCode = 1;
    return;
  }

  const flow = JSON.parse(fs.readFileSync(file, 'utf8'));
  flow.steps = Array.isArray(flow.steps) ? flow.steps : [];
  let summary = '';

  const name = flagValue(argv, '--name');
  if (name) {
    flow.name = name;
    summary = `名字改为「${name}」`;
  }

  const featureId = flagValue(argv, '--feature');
  if (featureId) {
    flow.featureId = featureId;
    summary = `挂到功能 ${featureId}`;
  }

  const addText = flagValue(argv, '--add-step');
  const status = flagValue(argv, '--status');
  const asOfRaw = flagValue(argv, '--as-of');

  const evCommand = flagValue(argv, '--evidence-command');
  const evExpect = flagValue(argv, '--evidence-expect');
  const evFilesRaw = flagValue(argv, '--evidence-files');
  const evResult = flagValue(argv, '--evidence-result') ?? 'pass';
  let freshEvidence = null;
  if (evCommand || evExpect || evFilesRaw) {
    if (!evCommand || !evExpect || !evFilesRaw) {
      console.error('✗ 证据要写全：--evidence-command / --evidence-expect / --evidence-files 三个都要');
      process.exitCode = 1;
      return;
    }
    if (!asOfRaw) {
      console.error('✗ 记录证据必须给 --as-of <节点编号>');
      process.exitCode = 1;
      return;
    }
    if (!['pass', 'fail'].includes(evResult)) {
      console.error('✗ --evidence-result 只能是 pass 或 fail');
      process.exitCode = 1;
      return;
    }
    const files = evFilesRaw.split(',').map((item) => item.trim()).filter(Boolean);
    freshEvidence = makeEvidence(root, evCommand, evExpect, files, evResult);
  }

  if (addText) {
    if (!asOfRaw) {
      console.error('✗ 新增步骤必须给 --as-of <节点编号>');
      process.exitCode = 1;
      return;
    }
    const nextStatus = status ?? '未验证';
    const nextId = Math.max(0, ...flow.steps.map((step) => step.id ?? 0)) + 1;
    const step = {
      id: nextId,
      text: addText,
      status: nextStatus,
      asOfNode: Number(asOfRaw),
    };
    if (freshEvidence) {
      step.evidence = freshEvidence;
    }
    flow.steps.push(step);
    summary = `新增第 ${nextId} 步`;
  } else if (flagValue(argv, '--step')) {
    const wanted = Number(flagValue(argv, '--step'));
    const step = flow.steps.find((item) => item.id === wanted) ?? flow.steps[wanted - 1];
    if (!step) {
      console.error(`✗ ${id} 里没有第 ${wanted} 步`);
      process.exitCode = 1;
      return;
    }
    const text = flagValue(argv, '--text');
    if (!status && !asOfRaw && !text && !freshEvidence) {
      console.error('✗ 没给要改的内容：--status / --as-of / --text / 证据 至少一个');
      process.exitCode = 1;
      return;
    }
    if (status) step.status = status;
    if (asOfRaw) step.asOfNode = Number(asOfRaw);
    if (text) step.text = text;
    if (freshEvidence) {
      step.evidence = freshEvidence;
    }
    if (step.status === '能走通' && step.evidence?.result === 'fail') {
      console.error('✗ 证据写的是失败，不能标「能走通」；先修好再来');
      process.exitCode = 1;
      return;
    }
    summary = `第 ${step.id} 步改为 ${step.status}`;
  }

  if (!summary) {
    console.error('✗ 没有要做的改动：用 --name / --feature / --step / --add-step');
    process.exitCode = 1;
    return;
  }

  if (!writeAndValidate(root, file, flow)) return;
  console.log(`✓ 已更新流程 ${id}：${summary}（共 ${flow.steps.length} 步）`);
}

function cmdSet(root, argv) {
  const kind = argv[1];
  const id = argv[2];
  const dir = threadDir(root);

  if (kind === 'project') {
    const pitch = flagValue(argv, '--pitch');
    const sceneMap = flagValue(argv, '--scene-map');
    if (!pitch && !sceneMap) {
      console.error('✗ 没给要改的内容：--pitch "一句话说明项目是什么"，或 --scene-map off|text');
      process.exitCode = 1;
      return;
    }
    const configFile = path.join(dir, 'config.json');
    if (!fs.existsSync(configFile)) {
      console.error('✗ 找不到 config.json，先跑 init');
      process.exitCode = 1;
      return;
    }
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (pitch) config.pitch = pitch;
    if (sceneMap) config.sceneMap = sceneMap;
    if (!writeAndValidate(root, configFile, config)) return;
    console.log(`✓ 已更新项目说明${sceneMap ? `（场景图：${sceneMap}）` : ''}`);
    return;
  }

  const folder = { node: 'nodes', suggestion: 'suggestions', decision: 'decisions', feature: 'features' }[kind];
  if (!folder || !id) {
    console.error('用法：set node|suggestion|decision|feature <编号> …');
    console.error('      set project --pitch "一句话说明项目是什么"');
    process.exitCode = 1;
    return;
  }
  const file = path.join(dir, folder, `${id}.json`);
  if (!fs.existsSync(file)) {
    console.error(`✗ 找不到 ${folder}/${id}.json`);
    process.exitCode = 1;
    return;
  }
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));

  if (kind === 'feature') {
    const name = flagValue(argv, '--name');
    const parent = flagValue(argv, '--parent');
    const sinceRaw = flagValue(argv, '--since');
    const note = flagValue(argv, '--note');
    if (!name && !parent && !sinceRaw && !note) {
      console.error('✗ 没给要改的内容：--name / --parent / --since / --note');
      process.exitCode = 1;
      return;
    }
    if (name) data.name = name;
    if (parent) data.parentId = parent;
    if (sinceRaw) data.sinceNode = Number(sinceRaw);
    if (note) data.note = note;
    if (!writeAndValidate(root, file, data)) return;
    console.log(`✓ 已更新功能 ${id}`);
    return;
  }

  const status = flagValue(argv, '--status');
  const reason = flagValue(argv, '--reason');
  const focus = argv.includes('--focus');
  const featuresRaw = flagValue(argv, '--features');
  if (!status && !(kind === 'node' && (focus || featuresRaw))) {
    console.error('✗ 没给要改的内容：--status，或 node 用 --focus / --features');
    process.exitCode = 1;
    return;
  }
  if (status) data.status = status;
  if (kind === 'node' && featuresRaw) {
    data.featureIds = featuresRaw.split(',').map((item) => item.trim()).filter(Boolean);
  }

  if (kind === 'suggestion') {
    if (data.status === '默认采用') {
      const config = JSON.parse(fs.readFileSync(path.join(dir, 'config.json'), 'utf8'));
      const done = config.checkpoints ?? 0;
      if (data.proposedAt != null && done <= data.proposedAt) {
        console.error(
          `✗ ${id} 还没经过一次检查点，不能自己降格为「默认采用」。先 checkpoint，下次会话再判断。`,
        );
        process.exitCode = 1;
        return;
      }
    }
    if (data.status === '已拒绝') {
      if (!reason && !data.rejectionReason) {
        console.error('✗ 已拒绝必须给理由：--reason "……"');
        process.exitCode = 1;
        return;
      }
      if (reason) data.rejectionReason = reason;
    }
  }
  if (kind === 'node' && data.status === '放弃' && !data.restartCondition) {
    const restart = flagValue(argv, '--restart');
    if (!restart) {
      console.error('✗ 放弃必须写重启条件：--restart "……"');
      process.exitCode = 1;
      return;
    }
    data.restartCondition = restart;
  }
  if (kind === 'decision' && data.status === '已被取代') {
    const by = flagValue(argv, '--by');
    if (!by) {
      console.error('✗ 已被取代必须指向新的决定卡：--by D-06');
      process.exitCode = 1;
      return;
    }
    data.supersededBy = by;
  }

  if (!writeAndValidate(root, file, data)) return;
  if (kind === 'node' && focus) {
    const configFile = path.join(dir, 'config.json');
    const config = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    config.focusNode = data.id;
    writeJsonAtomic(configFile, config);
  }
  console.log(
    focus
      ? `✓ ${id} 成为当前焦点`
      : featuresRaw
        ? `✓ ${id} 已挂到功能 ${featuresRaw}`
        : `✓ ${id} 状态改为 ${data.status}`,
  );
}

function cmdRefs(root, argv) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  const index = buildRefIndex(ledger);
  const key = resolveKey(index, argv[1]);
  if (!key) {
    console.error('✗ 找不到这个编号。用法：refs #18 | FT-02 | F-01 | D-01 | S-01');
    process.exitCode = 1;
    return;
  }
  const origin = index.entities.get(key);
  const refs = refsOf(index, key);
  console.log(`引用 ${origin.label} 的有 ${refs.length} 条：`);
  if (refs.length === 0) {
    console.log('  （没有卡片直接引用它）');
    return;
  }
  refs.forEach((edge) => {
    const from = index.entities.get(edge.from);
    console.log(`  ← ${from?.label ?? edge.from}（${edge.type}）`);
  });
  console.log(`  · 编号带标题可辨认；打开查看器点编号跳详情（时间线 / 功能页）。`);
}

function cmdImpact(root, argv) {
  const ledger = validateOrExit(root);
  if (!ledger) return;
  const index = buildRefIndex(ledger);
  const key = resolveKey(index, argv[1]);
  if (!key) {
    console.error('✗ 找不到这个编号。用法：impact #18 | FT-02 | F-01 | D-01 | S-01 [--depth 2]');
    process.exitCode = 1;
    return;
  }
  const rawDepth = Number(flagValue(argv, '--depth') ?? 1);
  const depth = Number.isFinite(rawDepth) ? Math.min(3, Math.max(1, Math.trunc(rawDepth))) : 1;
  const origin = index.entities.get(key);
  const { levels, visited } = impactOf(index, key, depth);
  console.log(`${origin.label} 的牵连（${depth} 跳内，${Math.max(0, visited.length - 1)} 个）：`);
  if (levels.length === 0) {
    console.log('  （账本里没有登记与它相关的卡片）');
  } else {
    levels.forEach((level) => {
      console.log(`  ${level.hop} 跳：`);
      level.edges.forEach((edge) => console.log(`    ${formatEdge(index, edge)}`));
    });
  }
  const files = collectFiles(index, visited);
  if (files.length) console.log(`  涉及文件：${files.join('、')}`);
  console.log('  · 只表示账本登记过的关系，不等于代码依赖；改代码前仍以实际改动为准。');
  console.log('  · 编号带标题可辨认；打开查看器点编号跳详情（时间线 / 功能页）。');
}

const args = parseArgs(process.argv.slice(2));
const root = path.resolve(args.root);

switch (args.command) {
  case 'init':
    cmdInit(root);
    break;
  case 'validate':
    cmdValidate(root);
    break;
  case 'brief':
    cmdBrief(root);
    break;
  case 'commit':
    cmdCommit(root);
    break;
  case 'install':
    cmdInstall(root, process.argv.slice(2));
    break;
  case 'export':
    cmdExport(root, process.argv.slice(2));
    break;
  case 'projects':
    cmdProjects(root, process.argv.slice(2));
    break;
  case 'refs':
    cmdRefs(root, process.argv.slice(2));
    break;
  case 'impact':
    cmdImpact(root, process.argv.slice(2));
    break;
  case 'add':
    cmdAdd(root, process.argv.slice(2));
    break;
  case 'set':
    cmdSet(root, process.argv.slice(2));
    break;
  case 'flow':
    cmdFlow(root, process.argv.slice(2));
    break;
  case 'undo':
    cmdUndo(root);
    break;
  case 'checkpoint':
    cmdCheckpoint(root, process.argv.slice(2));
    break;
  default:
    console.log(`用法：
  node scripts/thread.mjs install [--scope project|user] [--lang zh|en]  给 Claude Code 装 skill 和兜底 hook（--lang en 装英文规则，默认中文）
  node scripts/thread.mjs install --ai workbuddy [--scope project|user] [--lang zh|en]  给 WorkBuddy 装技能（默认项目级，只当前项目生效；--scope user 才全局；不装 hook；--lang en 装英文规则）
  node scripts/thread.mjs export [--out 文件]  导出自包含 HTML 快照（默认写到项目根 thread-snapshot.html）
  node scripts/thread.mjs projects [--export 文件 | --import 文件]  查看/备份/恢复项目列表
  node scripts/thread.mjs refs <编号>    谁直接引用了它（#18 / FT-02 / F-01 / D-01 / S-01）
  node scripts/thread.mjs impact <编号> [--depth 2]   它牵涉到哪些卡片和文件（默认 1 跳，最多 3 跳）
  node scripts/thread.mjs init       初始化 .thread/（只是普通目录，不建 git、不随项目提交）
  node scripts/thread.mjs add node|decision|suggestion|flow|feature  （JSON 从 --json 或标准输入读）
  node scripts/thread.mjs set node|suggestion|decision|feature <编号> …  改状态/属性
  node scripts/thread.mjs set project --pitch "一句话说明项目是什么"
  node scripts/thread.mjs set feature <FT-01> --name "记一笔" --parent FT-02 --since 5
  node scripts/thread.mjs set node <编号> --features FT-01,FT-02   把事件挂到功能上
  node scripts/thread.mjs set node <编号> --focus      把「当前焦点」移到这个节点
  node scripts/thread.mjs flow <F-01> --feature FT-02   把流程挂到功能上
  node scripts/thread.mjs flow <F-01> --step 2 --status 能走通 --as-of 16  改步骤状态（证据可选）
  node scripts/thread.mjs flow <F-01> --step 2 --status 能走通 --as-of 16 --evidence-command "…" --evidence-expect "…" --evidence-files "…"  顺手记下怎么验的
  node scripts/thread.mjs flow <F-01> --add-step "新步骤" --status 未验证 --as-of 18
  node scripts/thread.mjs flow <F-01> --name "新名字"
  node scripts/thread.mjs checkpoint 校验 + 重算简报 + 刷新项目根快照
  node scripts/thread.mjs validate   校验整个账本
  node scripts/thread.mjs brief      按当前账本重算 brief.md
  （commit / undo 命令保留仅为兼容旧调用，账本已不存历史，会明确告知无法退回）

通用参数：--root <项目目录>（默认当前目录）
brief 额外参数：--stdout 直接打印内容`);
    if (!args.command) process.exitCode = 0;
    else process.exitCode = 1;
}
