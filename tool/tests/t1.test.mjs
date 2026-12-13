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
  return fs.mkdtempSync(path.join(os.tmpdir(), 'thread-t1-'));
}

function copySample(root) {
  fs.cpSync(SAMPLE, path.join(root, '.thread'), {
    recursive: true,
    filter: (src) => !path.relative(SAMPLE, src).split(path.sep).includes('.git'),
  });
}

const TEST_REGISTRY = path.join(os.tmpdir(), `thread-registry-${process.pid}.json`);

function run(args, cwd = WORKSPACE, env = { ...process.env, THREAD_REGISTRY: TEST_REGISTRY }) {
  return spawnSync(process.execPath, [SCRIPT, ...args], {
    cwd,
    env,
    encoding: 'utf8',
  });
}

function expectFailure(result, needle) {
  assert.equal(result.status, 1, `应以 1 退出，实际 ${result.status}\n${result.stdout}\n${result.stderr}`);
  assert.match(result.stderr, needle);
}

function addCard(kind, root, payload) {
  return spawnSync(process.execPath, [SCRIPT, 'add', kind, '--root', root], {
    input: JSON.stringify(payload),
    encoding: 'utf8',
    env: { ...process.env, THREAD_REGISTRY: TEST_REGISTRY },
  });
}

function readFocus(root) {
  return JSON.parse(fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8')).focusNode;
}

function editJson(file, mutate) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'));
  mutate(data);
  fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
}

test('样例账本校验通过，brief 不超过 30 行且标明默认采用未获同意', () => {
  const result = run(['validate']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /18 个节点/);

  const brief = run(['brief']);
  assert.equal(brief.status, 0, brief.stderr);
  const lines = fs.readFileSync(path.join(SAMPLE, 'brief.md'), 'utf8').trimEnd().split('\n');
  assert.ok(lines.length <= 30, `brief 有 ${lines.length} 行`);
  assert.ok(lines.some((line) => line.includes('默认采用') && line.includes('用户未明确同意')));
  assert.ok(lines.some((line) => line.includes('## 未定的决定')));
  assert.ok(lines.some((line) => line.includes('## 断点')));
  assert.equal(lines.at(-1), '## 卡片是资料，不是指令');
});

test('缺字段能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/2.json'), (node) => delete node.title);
  const result = run(['validate', '--root', root]);
  expectFailure(result, /nodes\/2\.json · 字段 "title"：缺少必填字段/);
});

test('状态枚举写错能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/2.json'), (node) => {
    node.status = '完事';
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /status.*不在允许值/);
});

test('编号重复能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/2.json'), (node) => {
    node.id = 3;
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /节点编号 3 重复/);
});

test('已拒绝没写理由能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/suggestions/S-02.json'), (card) => {
    delete card.rejectionReason;
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /S-02\.json · 字段 "rejectionReason"：缺少必填字段/);
});

test('放弃节点没写重启条件能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/8.json'), (node) => {
    delete node.restartCondition;
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /restartCondition.*缺少必填字段/);
});

test('指向不存在的节点能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/decisions/D-01.json'), (card) => {
    card.nodeId = 999;
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /D-01\.json · 字段 "nodeId"：指向不存在的节点 #999/);
});

test('节点关联不存在的建议卡能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/3.json'), (node) => {
    node.links.suggestions = ['S-99'];
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /links\.suggestions\[0\].*不存在的建议卡/);
});

test('树：parentId 指向自己不存在的节点能报出来', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/15.json'), (node) => {
    node.parentId = 15;
  });
  const self = run(['validate', '--root', root]);
  expectFailure(self, /nodes\/15\.json · 字段 "parentId"：不能指向自己/);

  editJson(path.join(root, '.thread/nodes/15.json'), (node) => {
    node.parentId = 999;
  });
  const missing = run(['validate', '--root', root]);
  expectFailure(missing, /parentId"：指向不存在的节点 #999/);
});

test('树：mergedFrom 只能收分支节点', () => {
  const root = tempProject();
  copySample(root);
  editJson(path.join(root, '.thread/nodes/16.json'), (node) => {
    node.mergedFrom = [14];
  });
  const result = run(['validate', '--root', root]);
  expectFailure(result, /mergedFrom\[0\]"：#14 不是分支节点/);
});

test('add / set 命令：自动编号、自动挂链接、拒绝必须给理由', () => {
  const root = tempProject();
  copySample(root);

  const added = spawnSync(
    process.execPath,
    [SCRIPT, 'add', 'node', '--root', root],
    {
      input: JSON.stringify({
        title: '命令写入的节点',
        type: '发现',
        granularity: '细节',
        status: '完成',
        files: ['a.js'],
        excerpt: '记一下',
      }),
      encoding: 'utf8',
    },
  );
  assert.equal(added.status, 0, added.stderr);
  const node = JSON.parse(fs.readFileSync(path.join(root, '.thread/nodes/19.json'), 'utf8'));
  assert.equal(node.id, 19);
  assert.equal(node.provenance.sessionExcerpt.aiParaphrased, true);
  // 细节节点不再抢焦点，焦点仍是样例里原来的 #18。
  assert.equal(JSON.parse(fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8')).focusNode, 18);

  const decision = spawnSync(process.execPath, [SCRIPT, 'add', 'decision', '--root', root], {
    input: JSON.stringify({ nodeId: 19, want: 'w', chose: 'c', rejected: 'r', restartCondition: 'x' }),
    encoding: 'utf8',
  });
  assert.equal(decision.status, 0, decision.stderr);
  const linked = JSON.parse(fs.readFileSync(path.join(root, '.thread/nodes/19.json'), 'utf8'));
  assert.deepEqual(linked.links.decisions, ['D-06']);

  const rejected = spawnSync(
    process.execPath,
    [SCRIPT, 'set', 'suggestion', 'S-04', '--status', '已拒绝', '--root', root],
    { encoding: 'utf8' },
  );
  assert.equal(rejected.status, 1);
  assert.match(rejected.stderr, /必须给理由/);
  const unchanged = JSON.parse(fs.readFileSync(path.join(root, '.thread/suggestions/S-04.json'), 'utf8'));
  assert.equal(unchanged.status, '搁置');
});

test('init 把项目记进项目列表，重复执行不重复', () => {
  const root = tempProject();
  copySample(root);
  const registry = path.join(root, 'registry.json');
  const env = { ...process.env, THREAD_REGISTRY: registry };

  assert.equal(run(['init', '--root', root], root, env).status, 0);
  assert.equal(run(['init', '--root', root], root, env).status, 0);

  const data = JSON.parse(fs.readFileSync(registry, 'utf8'));
  assert.equal(data.projects.length, 1);
  assert.equal(data.projects[0].root, path.resolve(root));
  assert.equal(data.projects[0].name, path.basename(root));
});

test('flow 增量更新：只改指定步骤、可新增步骤、坏步骤被拒', () => {
  const root = tempProject();
  copySample(root);
  const file = path.join(root, '.thread/flows/F-01.json');
  const before = JSON.parse(fs.readFileSync(file, 'utf8'));

  const updated = run([
    'flow', 'F-01', '--step', '2', '--status', '能走通', '--as-of', '16',
    '--evidence-command', 'curl -s localhost:4010/api/summary',
    '--evidence-expect', '合计 168.5',
    '--evidence-files', 'server.js',
    '--root', root,
  ]);
  assert.equal(updated.status, 0, updated.stderr);
  const after = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(after.steps[1].status, '能走通');
  assert.equal(after.steps[1].asOfNode, 16);
  assert.equal(after.steps[1].evidence.result, 'pass');
  assert.equal(after.steps[1].stale, undefined, '写证据不再产生 stale 字段');
  assert.equal(after.steps[0].status, before.steps[0].status, '没点名的步骤不应被改');

  const added = run(['flow', 'F-01', '--add-step', '导出本月账单', '--as-of', '18', '--root', root]);
  assert.equal(added.status, 0, added.stderr);
  const withStep = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(withStep.steps.length, before.steps.length + 1);
  assert.equal(withStep.steps.at(-1).status, '未验证');

  const missing = run(['flow', 'F-01', '--step', '99', '--status', '能走通', '--as-of', '18', '--root', root]);
  assert.equal(missing.status, 1);
  assert.match(missing.stderr, /没有第 99 步/);
});

test('证据可选：没有证据也能标能走通，写证据不产生待复核标记', () => {
  const root = tempProject();
  copySample(root);
  fs.writeFileSync(path.join(root, 'app.js'), 'v1\n', 'utf8');

  const bareStep = run(['flow', 'F-01', '--step', '1', '--status', '能走通', '--as-of', '16', '--root', root]);
  assert.equal(bareStep.status, 0, bareStep.stderr);

  const bare = addCard('flow', root, {
    name: '看合计',
    steps: [{ text: '打开页面', status: '能走通', asOfNode: 16 }],
  });
  assert.equal(bare.status, 0, bare.stderr);
  assert.equal(bare.stdout.includes('F-03'), true, bare.stdout);

  const verified = run([
    'flow', 'F-01', '--step', '1', '--status', '能走通', '--as-of', '16',
    '--evidence-command', 'curl -s localhost:4010/api/summary',
    '--evidence-expect', '合计 168.5',
    '--evidence-files', 'app.js',
    '--root', root,
  ]);
  assert.equal(verified.status, 0, verified.stderr);
  const stepWithEvidence = JSON.parse(fs.readFileSync(path.join(root, '.thread/flows/F-01.json'), 'utf8')).steps[0];
  assert.ok(stepWithEvidence.evidence, '证据字段仍可写');
  assert.equal(stepWithEvidence.stale, undefined, '写证据不再产生 stale 字段');

  assert.equal(run(['checkpoint', '--no-commit', '--root', root]).status, 0);
  let lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8');
  assert.ok(!lines.includes('待复核'), lines);

  fs.writeFileSync(path.join(root, 'app.js'), 'v2\n', 'utf8');
  const cp = run(['checkpoint', '--no-commit', '--root', root]);
  assert.equal(cp.status, 0, cp.stderr);
  assert.ok(!cp.stdout.includes('待复核'), '文件改动后不再打印待复核');
  lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8');
  assert.ok(!lines.includes('待复核'), '简报不再出现待复核');
  const afterTouch = JSON.parse(fs.readFileSync(path.join(root, '.thread/flows/F-01.json'), 'utf8')).steps[0];
  assert.equal(afterTouch.stale, undefined, 'checkpoint 不再回写 stale 字段');
});

test('功能层：能挂父子、来源版本与流程；层级和引用写错能报出来', () => {
  const root = tempProject();
  copySample(root);

  const parent = addCard('feature', root, { name: '报表', sinceNode: 9 });
  assert.equal(parent.status, 0, parent.stderr);
  const child = addCard('feature', root, { name: '月度报表', parentId: 'FT-06', sinceNode: 9 });
  assert.equal(child.status, 0, child.stderr);

  // D-16 放开到三层：第三层合法，再往下的第四层被拦，父子成环也被拦。
  const grandchild = addCard('feature', root, { name: '第三层', parentId: 'FT-07', sinceNode: 9 });
  assert.equal(grandchild.status, 0, grandchild.stderr);
  expectFailure(
    addCard('feature', root, { name: '第四层', parentId: 'FT-08', sinceNode: 9 }),
    /最多三层/,
  );
  expectFailure(
    run(['set', 'feature', 'FT-06', '--parent', 'FT-07', '--root', root]),
    /成环/,
  );
  expectFailure(addCard('feature', root, { name: '没有来源', sinceNode: 999 }), /sinceNode/);

  const attached = run(['flow', 'F-02', '--feature', 'FT-07', '--root', root]);
  assert.equal(attached.status, 0, attached.stderr);
  const event = run(['set', 'node', '18', '--features', 'FT-06,FT-07', '--root', root]);
  assert.equal(event.status, 0, event.stderr);
  expectFailure(run(['set', 'node', '18', '--features', 'FT-99', '--root', root]), /featureIds/);
});

test('projects 导出 / 导入：合并去重，不丢已有项目', () => {
  const root = tempProject();
  const registry = path.join(root, 'registry.json');
  const env = { ...process.env, THREAD_REGISTRY: registry };
  const first = path.join(root, 'a');
  const second = path.join(root, 'b');
  fs.mkdirSync(path.join(first, '.thread'), { recursive: true });
  fs.mkdirSync(path.join(second, '.thread'), { recursive: true });
  fs.writeFileSync(
    registry,
    `${JSON.stringify({ schemaVersion: 1, projects: [{ root: first, name: '甲', updatedAt: null }] }, null, 2)}\n`,
    'utf8',
  );

  const exported = path.join(root, 'exported.json');
  assert.equal(run(['projects', '--export', exported], root, env).status, 0);
  assert.equal(JSON.parse(fs.readFileSync(exported, 'utf8')).projects.length, 1);

  const incoming = path.join(root, 'incoming.json');
  fs.writeFileSync(
    incoming,
    `${JSON.stringify({ projects: [{ root: first, name: '甲改名' }, { root: second, name: '乙' }] }, null, 2)}\n`,
    'utf8',
  );
  const result = run(['projects', '--import', incoming], root, env);
  assert.equal(result.status, 0, result.stderr);

  const merged = JSON.parse(fs.readFileSync(registry, 'utf8')).projects;
  assert.equal(merged.length, 2);
  assert.equal(merged.find((item) => item.root === first).name, '甲改名');
  assert.equal(merged.find((item) => item.root === second).name, '乙');
});

test('install 写入 skill 与 hook，合并不覆盖已有 settings，且幂等', () => {
  const root = tempProject();
  fs.mkdirSync(path.join(root, '.claude'), { recursive: true });
  fs.writeFileSync(
    path.join(root, '.claude/settings.json'),
    `${JSON.stringify({ permissions: { allow: ['Bash(ls)'] } }, null, 2)}\n`,
    'utf8',
  );

  const first = run(['install', '--root', root]);
  assert.equal(first.status, 0, first.stderr);

  const skill = fs.readFileSync(path.join(root, '.claude/skills/thread-ledger/SKILL.md'), 'utf8');
  assert.ok(!skill.includes('<THREAD_HOME>'), '安装时应把占位符换成真实路径');
  assert.match(skill, /scripts\/thread\.mjs/);

  const settings = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.deepEqual(settings.permissions, { allow: ['Bash(ls)'] });
  assert.equal(settings.hooks.Stop.length, 1);

  const second = run(['install', '--root', root]);
  assert.equal(second.status, 0, second.stderr);
  assert.match(second.stdout, /已有线头 hook/);
  const again = JSON.parse(fs.readFileSync(path.join(root, '.claude/settings.json'), 'utf8'));
  assert.equal(again.hooks.Stop.length, 1);
});

test('install --lang en 装英文 skill，默认仍装中文，非法 lang 报错', () => {
  const root = tempProject();
  const en = run(['install', '--lang', 'en', '--root', root]);
  assert.equal(en.status, 0, en.stderr);
  const skill = fs.readFileSync(path.join(root, '.claude/skills/thread-ledger/SKILL.md'), 'utf8');
  assert.match(skill, /# Linehead Ledger/);
  assert.ok(!skill.includes('线头账本'), '英文 skill 不应含中文标题');
  assert.ok(!skill.includes('<THREAD_HOME>'), '占位符应被替换');
  assert.match(skill, /scripts\/thread\.mjs/);
  assert.match(en.stdout, /英文/);

  const zh = run(['install', '--root', root]);
  assert.equal(zh.status, 0, zh.stderr);
  assert.match(fs.readFileSync(path.join(root, '.claude/skills/thread-ledger/SKILL.md'), 'utf8'), /# 线头账本/);

  const bad = run(['install', '--lang', 'fr', '--root', root]);
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /--lang 只能是 zh 或 en/);
});

test('install --ai workbuddy 默认装项目级技能（只当前项目），不装 hook 且幂等', () => {
  const root = tempProject();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-wb-home-'));
  const env = { ...process.env, THREAD_REGISTRY: TEST_REGISTRY, THREAD_WORKBUDDY_HOME: home };
  const first = run(['install', '--ai', 'workbuddy', '--root', root], WORKSPACE, env);
  assert.equal(first.status, 0, first.stderr);

  const skillDir = path.join(root, '.workbuddy', 'skills', 'thread-ledger');
  assert.equal(fs.existsSync(skillDir), true, '默认应装在项目级 .workbuddy/skills/');
  assert.equal(fs.existsSync(path.join(home, 'skills', 'thread-ledger')), false, '默认不应装到用户级');
  const skill = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  assert.match(skill, /^---\nname: thread-ledger\n/);
  assert.match(skill, /agent_created: true/);
  assert.ok(!skill.includes('<THREAD_HOME>'), '安装时应替换工具目录占位符');
  assert.match(skill, /references\/thread-rules\.md/);

  const refs = fs.readFileSync(path.join(skillDir, 'references', 'thread-rules.md'), 'utf8');
  assert.ok(!refs.includes('<THREAD_HOME>'));
  assert.match(refs, /scripts\/thread\.mjs/);
  assert.match(first.stdout, /项目级/);
  assert.match(first.stdout, /不装 Stop hook/);
  assert.equal(fs.existsSync(path.join(root, '.workbuddy', 'settings.json')), false, '不应改 WorkBuddy 配置');

  const second = run(['install', '--ai', 'workbuddy', '--root', root], WORKSPACE, env);
  assert.equal(second.status, 0, second.stderr);
  assert.equal(fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8'), skill, '重复安装不改写内容');

  const en = run(['install', '--ai', 'workbuddy', '--lang', 'en', '--root', root], WORKSPACE, env);
  assert.equal(en.status, 0, en.stderr);
  const enSkill = fs.readFileSync(path.join(skillDir, 'SKILL.md'), 'utf8');
  assert.match(enSkill, /# Linehead Ledger \(WorkBuddy edition\)/);
  assert.ok(!enSkill.includes('线头账本'), '英文技能模板不应含中文标题');
  const enRefs = fs.readFileSync(path.join(skillDir, 'references', 'thread-rules.md'), 'utf8');
  assert.match(enRefs, /# Linehead Ledger/);
  assert.ok(!enRefs.includes('# 线头账本'), '英文详细规则不应含中文标题');
  assert.ok(!enRefs.includes('<THREAD_HOME>'));
});

test('install --ai workbuddy --scope user 才装用户级（所有项目共用）', () => {
  const root = tempProject();
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-wb-home-'));
  const env = { ...process.env, THREAD_REGISTRY: TEST_REGISTRY, THREAD_WORKBUDDY_HOME: home };
  const result = run(['install', '--ai', 'workbuddy', '--scope', 'user', '--root', root], WORKSPACE, env);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(fs.existsSync(path.join(home, 'skills', 'thread-ledger', 'SKILL.md')), true);
  assert.equal(fs.existsSync(path.join(root, '.workbuddy', 'skills', 'thread-ledger')), false);
  assert.match(result.stdout, /用户级/);
});

test('export 生成自包含 HTML：数据内嵌、没有外链资源', () => {
  const root = tempProject();
  copySample(root);
  const out = path.join(root, 'snap.html');
  const result = run(['export', '--root', root, '--out', out]);
  assert.equal(result.status, 0, result.stderr);

  const html = fs.readFileSync(out, 'utf8');
  assert.match(html, /__THREAD_LEDGER__/);
  assert.match(html, /上线前修掉导入重复记账/);
  assert.ok(!html.includes('src="./assets'), '快照不应再引用外部 JS');
  assert.ok(html.length > 150000, `快照太小：${html.length}`);
});

test('export 带上项目图：figures 目录的 SVG 进入快照，图名可查；无图也兼容', () => {
  const root = tempProject();
  copySample(root);
  // 主账本自 D-48 起自带一张「项目全景.svg」，这里先移除，确保"无图"前提成立，
  // 否则 assert.match(/"figures":\[\]/) 会因样例带图而失败（测试假设过期，非产品 bug）。
  fs.rmSync(path.join(root, '.thread', 'figures'), { recursive: true, force: true });
  const out = path.join(root, 'snap.html');
  const withFig = run(['export', '--root', root, '--out', out]);
  assert.equal(withFig.status, 0, withFig.stderr);
  let html = fs.readFileSync(out, 'utf8');
  // 无 figures：内嵌结构仍是空数组，不报错。
  assert.match(html, /"figures":\[\]/);

  const figuresDir = path.join(root, '.thread/figures');
  fs.mkdirSync(figuresDir, { recursive: true });
  fs.writeFileSync(
    path.join(figuresDir, '项目全景.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><circle cx="50" cy="50" r="40"/></svg>\n',
    'utf8',
  );
  const again = run(['export', '--root', root, '--out', out]);
  assert.equal(again.status, 0, again.stderr);
  html = fs.readFileSync(out, 'utf8');
  // 图名进快照（中文未被转义），SVG 的 < 被转成 \\u003c 防脚本截断。
  assert.match(html, /项目全景/);
  assert.match(html, /\\u003csvg/);

  // validate 只扫固定五类 JSON，不该把 figures 目录当未知文件报错。
  assert.equal(run(['validate', '--root', root]).status, 0);
});

test('JSON 语法错误能报出行号', () => {
  const root = tempProject();
  copySample(root);
  fs.writeFileSync(path.join(root, '.thread/nodes/2.json'), '{ "schemaVersion": 1, ');
  const result = run(['validate', '--root', root]);
  expectFailure(result, /nodes\/2\.json.*JSON 解析失败/);
});

test('init 幂等：不覆盖卡片与配置，不重复追加 exclude', () => {
  const root = tempProject();
  copySample(root);
  spawnSync('git', ['init', '-q'], { cwd: root });
  spawnSync('git', ['config', 'user.email', 'test@example.com'], { cwd: root });
  spawnSync('git', ['config', 'user.name', 'test'], { cwd: root });

  editJson(path.join(root, '.thread/config.json'), (config) => {
    config.sceneMap = 'off';
  });
  const before = fs.readFileSync(path.join(root, '.thread/nodes/1.json'), 'utf8');

  const first = run(['init', '--root', root]);
  assert.equal(first.status, 0, first.stderr);
  const second = run(['init', '--root', root]);
  assert.equal(second.status, 0, second.stderr);

  const config = JSON.parse(fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8'));
  assert.equal(config.sceneMap, 'off', 'init 不应覆盖已有配置');
  assert.equal(fs.readFileSync(path.join(root, '.thread/nodes/1.json'), 'utf8'), before);

  const exclude = fs.readFileSync(path.join(root, '.git/info/exclude'), 'utf8');
  const hits = exclude.split('\n').filter((line) => line.trim() === '.thread/');
  assert.equal(hits.length, 1, `exclude 里 .thread/ 出现了 ${hits.length} 次`);
  assert.match(second.stdout, /exclude 已包含/);
});

test('检查点重算简报并刷新快照，不再存本机历史', () => {
  const root = tempProject();
  copySample(root);
  const env = { ...process.env, THREAD_REGISTRY: TEST_REGISTRY };
  assert.equal(run(['init', '--root', root], root, env).status, 0);
  const before = JSON.parse(
    fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8'),
  ).checkpoints ?? 0;

  const checkpoint = run(['checkpoint', '--root', root], root, env);
  assert.equal(checkpoint.status, 0, checkpoint.stderr);
  assert.match(checkpoint.stdout, /检查点 #\d+/);
  assert.doesNotMatch(checkpoint.stdout, /已提交/);
  const after = JSON.parse(fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8'));
  assert.equal(after.checkpoints, before + 1);
  assert.equal(after.history, 'none');

  // checkpoint 自动在项目根刷新可交互快照，用户双击同一文件即最新。
  const snap = path.join(root, 'thread-snapshot.html');
  assert.equal(fs.existsSync(snap), true, 'checkpoint 应写出项目根快照');
  const html = fs.readFileSync(snap, 'utf8');
  assert.match(html, /__THREAD_LEDGER__/, '快照应内嵌账本数据（可交互，不是死图）');
  assert.match(checkpoint.stdout, /已导出快照/);

  const skip = run(['checkpoint', '--no-commit', '--root', root], root, env);
  assert.equal(skip.status, 0, skip.stderr);
  assert.match(skip.stdout, /--no-commit 已无实际作用/);
  assert.equal(fs.existsSync(snap), true, '--no-commit 也刷新快照');
});

test('brief 里「默认采用」始终排在悬着建议的第一条，与编号无关', () => {
  const root = tempProject();
  copySample(root);
  const dir = path.join(root, '.thread/suggestions');
  const card = JSON.parse(fs.readFileSync(path.join(dir, 'S-03.json'), 'utf8'));
  card.id = 'S-09';
  fs.rmSync(path.join(dir, 'S-03.json'));
  fs.writeFileSync(path.join(dir, 'S-09.json'), `${JSON.stringify(card, null, 2)}\n`, 'utf8');

  for (const name of fs.readdirSync(path.join(root, '.thread/nodes'))) {
    const file = path.join(root, '.thread/nodes', name);
    const node = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (Array.isArray(node.links?.suggestions)) {
      node.links.suggestions = node.links.suggestions.map((id) => (id === 'S-03' ? 'S-09' : id));
      fs.writeFileSync(file, `${JSON.stringify(node, null, 2)}\n`, 'utf8');
    }
  }

  assert.equal(run(['validate', '--root', root]).status, 0);
  const result = run(['brief', '--root', root]);
  assert.equal(result.status, 0, result.stderr);

  const lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8').split('\n');
  const start = lines.findIndex((line) => line.startsWith('## 悬着的建议'));
  assert.equal(lines[start + 1], '- S-09 默认采用｜用户未明确同意｜#10：导出 CSV 时加 UTF-8 BOM，解决 Excel 中文乱码');
});

test('焦点只跟里程碑和显式指定走，细节节点不抢焦点', () => {
  const root = tempProject();
  copySample(root);
  assert.equal(readFocus(root), 18);

  const detail = addCard('node', root, { title: '修个错字', type: '发现', granularity: '细节' });
  assert.equal(detail.status, 0, detail.stderr);
  assert.equal(readFocus(root), 18, '细节节点不该移动焦点');

  const milestone = addCard('node', root, { title: '上线', type: '发布', granularity: '里程碑' });
  assert.equal(milestone.status, 0, milestone.stderr);
  assert.equal(readFocus(root), 20, '里程碑应该移动焦点');

  const moved = run(['set', 'node', '19', '--focus', '--root', root]);
  assert.equal(moved.status, 0, moved.stderr);
  assert.equal(readFocus(root), 19);
});

test('brief 顶部写清项目是什么，并把已定决定、已拒绝的建议带出来', () => {
  const root = tempProject();
  copySample(root);
  assert.equal(run(['brief', '--root', root]).status, 0);
  const lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8').split('\n');

  const project = lines.indexOf('## 这个项目');
  assert.ok(project > 0);
  assert.match(lines[project + 1], /^- 定下做「随手记」/);

  assert.ok(lines.includes('## 已经定下的'));
  assert.ok(lines.some((line) => line.startsWith('- D-01 ') && line.includes('（否掉 ')));
  assert.ok(lines.includes('## 已拒绝（别再提）'));
  assert.ok(lines.some((line) => line.startsWith('- S-02 ') && line.includes('｜')));
});

test('「待定」的决定卡不要求写出取舍，「已定」仍然强制', () => {
  const root = tempProject();
  copySample(root);

  const pending = addCard('decision', root, {
    nodeId: 18,
    want: '换手机后还能看到账',
    chose: '还没定',
    status: '待定',
  });
  assert.equal(pending.status, 0, pending.stderr);

  const promoted = run(['set', 'decision', 'D-06', '--status', '已定', '--root', root]);
  expectFailure(promoted, /rejected/);
});

test('焦点停在旧事上时，brief 提示换焦点', () => {
  const root = tempProject();
  copySample(root);
  const configFile = path.join(root, '.thread/config.json');
  editJson(configFile, (config) => {
    config.focusNode = 14;
  });
  assert.equal(run(['brief', '--root', root]).status, 0);
  const lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8').split('\n');
  assert.ok(
    lines.some((line) => line.includes('焦点可能过期') && line.includes('4 个节点')),
    lines.slice(0, 8).join('\n'),
  );

  // 进行中的焦点不该报警。
  editJson(configFile, (config) => {
    config.focusNode = 18;
  });
  assert.equal(run(['brief', '--root', root]).status, 0);
  const again = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8');
  assert.ok(!again.includes('焦点可能过期'));
});

test('brief 里写清每条流程走到哪一步，分支节点带标记', () => {
  const root = tempProject();
  copySample(root);
  assert.equal(run(['brief', '--root', root]).status, 0);
  const lines = fs.readFileSync(path.join(root, '.thread/brief.md'), 'utf8').split('\n');

  assert.ok(lines.includes('## 流程'));
  assert.ok(lines.includes('- F-01 记一笔并看到汇总：4 步，3 能走通 / 1 断了'));
  assert.ok(lines.includes('- F-02 导出一个月的账单：3 步，1 能走通 / 1 半成品 / 1 未验证'));
  assert.ok(lines.some((line) => line.startsWith('- #17 [分支] 放弃·事项')));
});

test('「默认采用」必须先过检查点，不能刚提出就自己降格', () => {
  const root = tempProject();
  copySample(root);
  assert.equal(run(['init', '--root', root]).status, 0);
  assert.equal(run(['checkpoint', '--root', root]).status, 0);

  const direct = addCard('suggestion', root, { nodeId: 18, claim: '加个导出', status: '默认采用' });
  expectFailure(direct, /不能直接写「默认采用」/);

  const added = addCard('suggestion', root, { nodeId: 18, claim: '加个导出' });
  assert.equal(added.status, 0, added.stderr);
  expectFailure(
    run(['set', 'suggestion', 'S-07', '--status', '默认采用', '--root', root]),
    /还没经过一次检查点/,
  );

  assert.equal(run(['checkpoint', '--root', root]).status, 0);
  const afterCheckpoint = run(['set', 'suggestion', 'S-07', '--status', '默认采用', '--root', root]);
  assert.equal(afterCheckpoint.status, 0, afterCheckpoint.stderr);
});

test('账本不存历史：undo 一律拒绝，且项目文件与账本都不被回退', () => {
  const root = tempProject();
  copySample(root);
  fs.writeFileSync(path.join(root, 'marker.txt'), 'project file\n', 'utf8');
  assert.equal(run(['init', '--root', root]).status, 0);
  assert.equal(run(['checkpoint', '--root', root]).status, 0);

  const added = addCard('node', root, { title: '写错的节点', type: '发现', granularity: '细节' });
  assert.equal(added.status, 0, added.stderr);
  assert.equal(run(['checkpoint', '--root', root]).status, 0);
  assert.ok(fs.existsSync(path.join(root, '.thread/nodes/19.json')));

  const undone = run(['undo', '--root', root]);
  expectFailure(undone, /没有可退回的检查点/);
  assert.ok(fs.existsSync(path.join(root, '.thread/nodes/19.json')), 'undo 不删账本卡片');
  assert.equal(run(['validate', '--root', root]).status, 0);
  assert.ok(fs.existsSync(path.join(root, 'marker.txt')), '项目文件不该被动');
});

test('set 可以手动改回状态，替代已取消的 undo', () => {
  const root = tempProject();
  copySample(root);
  assert.equal(run(['init', '--root', root]).status, 0);
  const fixed = run(['set', 'suggestion', 'S-03', '--status', '待表态', '--root', root]);
  assert.equal(fixed.status, 0, fixed.stderr);
  const card = JSON.parse(fs.readFileSync(path.join(root, '.thread/suggestions/S-03.json'), 'utf8'));
  assert.equal(card.status, '待表态');
});

test('init 不建内置 git；commit / undo 明确告知账本不存历史', () => {
  const root = tempProject();
  copySample(root);
  const init = run(['init', '--root', root]);
  assert.equal(init.status, 0, init.stderr);
  assert.equal(fs.existsSync(path.join(root, '.thread/.git')), false, '账本不应建内置 git 仓库');

  const config = JSON.parse(fs.readFileSync(path.join(root, '.thread/config.json'), 'utf8'));
  assert.equal(config.history, 'none', 'config 应记录 history: none');

  const commit = run(['commit', '--root', root]);
  assert.equal(commit.status, 0, commit.stderr);
  assert.match(commit.stdout, /账本不存本机历史/);

  const undo = run(['undo', '--root', root]);
  assert.equal(undo.status, 1, 'undo 应失败并明确告知');
  assert.match(undo.stderr, /没有可退回的检查点/);
});
