import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';

const WORKSPACE = path.resolve(import.meta.dirname, '..');
const SERVER = path.join(WORKSPACE, 'viewer', 'server.mjs');
const SAMPLE = path.join(WORKSPACE, '.thread');

function tempProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'thread-t3-'));
  fs.cpSync(SAMPLE, path.join(root, '.thread'), {
    recursive: true,
    filter: (src) => !path.relative(SAMPLE, src).split(path.sep).includes('.git'),
  });
  return root;
}

async function startServer(root, env = {}) {
  const child = spawn(process.execPath, [SERVER, '--root', root], {
    cwd: path.join(WORKSPACE, 'viewer'),
    encoding: 'utf8',
    env: {
      ...process.env,
      THREAD_REGISTRY: path.join(root, 'registry.json'),
      ...env,
    },
  });
  let output = '';
  child.stdout.on('data', (chunk) => {
    output += chunk.toString();
  });
  child.stderr.on('data', (chunk) => {
    output += chunk.toString();
  });
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const match = output.match(/http:\/\/127\.0\.0\.1:(\d+)/);
    if (match) return { child, port: Number(match[1]) };
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  child.kill();
  throw new Error(`服务没有启动：${output}`);
}

test('只读服务能读到样例账本，刷新能反映变化，写请求被拒绝', async () => {
  const root = tempProject();
  const { child, port } = await startServer(root);
  try {
    const first = await fetch(`http://127.0.0.1:${port}/api/ledger`);
    assert.equal(first.status, 200);
    const ledger = await first.json();
    assert.equal(ledger.nodes.length, 18);
    assert.equal(ledger.config.sceneMap, 'text');
    assert.equal(ledger.loadErrors.length, 0);

    const html = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(html.status, 200);
    assert.match(await html.text(), /<div id="root">/);

    const newNode = {
      schemaVersion: 1,
      id: 19,
      title: '新增节点用于验证刷新',
      type: '发现',
      granularity: '细节',
      status: '完成',
      time: '2026-12-09T10:00:00+08:00',
      provenance: { files: ['app.js'] },
      links: { decisions: [], suggestions: [], flows: [] },
    };
    fs.writeFileSync(
      path.join(root, '.thread/nodes/19.json'),
      `${JSON.stringify(newNode, null, 2)}\n`,
      'utf8',
    );

    const second = await fetch(`http://127.0.0.1:${port}/api/ledger`);
    const refreshed = await second.json();
    assert.equal(refreshed.nodes.length, 19);

    const post = await fetch(`http://127.0.0.1:${port}/api/ledger`, { method: 'POST' });
    assert.equal(post.status, 405);
  } finally {
    child.kill();
    await once(child, 'exit');
  }
});

test('多项目：列出项目和切换，未登记的项目拒绝访问', async () => {
  const first = tempProject();
  const second = tempProject();
  const registry = path.join(os.tmpdir(), `thread-t3-registry-${Date.now()}.json`);
  fs.writeFileSync(
    registry,
    `${JSON.stringify({
      schemaVersion: 1,
      projects: [
        { root: first, name: '项目甲', updatedAt: null },
        { root: second, name: '项目乙', updatedAt: null },
      ],
    }, null, 2)}\n`,
    'utf8',
  );

  const { child, port } = await startServer(first, { THREAD_REGISTRY: registry });
  try {
    const list = await (await fetch(`http://127.0.0.1:${port}/api/projects`)).json();
    assert.equal(list.defaultRoot, first);
    assert.equal(list.projects.length, 2);
    assert.ok(list.projects.every((item) => item.exists && item.nodeCount === 18));

    const other = await fetch(`http://127.0.0.1:${port}/api/ledger?project=${encodeURIComponent(second)}`);
    assert.equal(other.status, 200);
    assert.equal((await other.json()).nodes.length, 18);

    const denied = await fetch(`http://127.0.0.1:${port}/api/ledger?project=${encodeURIComponent('/etc')}`);
    assert.equal(denied.status, 403);
  } finally {
    child.kill();
    await once(child, 'exit');
  }
});

test('查看器代码里没有写文件或写接口', () => {
  const server = fs.readFileSync(SERVER, 'utf8');
  assert.doesNotMatch(server, /fs\.write|createWriteStream|appendFileSync/);
  assert.doesNotMatch(server, /method\s*===\s*['"]POST/);

  const files = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (/\.(ts|tsx)$/.test(entry.name)) files.push(full);
    }
  };
  walk(path.join(WORKSPACE, 'viewer', 'src'));
  for (const file of files) {
    const code = fs.readFileSync(file, 'utf8');
    assert.doesNotMatch(code, /method:\s*['"]POST|method:\s*['"]PUT/, file);
    assert.doesNotMatch(code, /fetch\([^)]*method:/, file);
  }
});

test('shots/ 为空时服务不报错', async () => {
  const root = tempProject();
  const shots = path.join(root, '.thread/shots');
  fs.mkdirSync(shots, { recursive: true });
  assert.deepEqual(fs.readdirSync(shots), []);

  const { child, port } = await startServer(root);
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/ledger`);
    assert.equal(response.status, 200);
    const ledger = await response.json();
    assert.equal(ledger.loadErrors.length, 0);
  } finally {
    child.kill();
    await once(child, 'exit');
  }
});
