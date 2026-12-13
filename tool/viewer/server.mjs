#!/usr/bin/env node
// 线头查看器的本地只读服务：只读 .thread/，没有任何写接口。
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

function parseArgs(argv) {
  const args = { root: path.resolve(HERE, '..'), port: 0 };
  for (let i = 2; i < argv.length; i += 1) {
    if (argv[i] === '--root') {
      args.root = path.resolve(argv[i + 1] ?? '.');
      i += 1;
    } else if (argv[i] === '--port') {
      args.port = Number(argv[i + 1] ?? 0);
      i += 1;
    }
  }
  return args;
}

const args = parseArgs(process.argv);
const distDir = path.join(HERE, 'dist');
// 项目登记表路径：跟 CLI 一样用 os.homedir()，Windows 上没有 HOME 环境变量，
// 用 HOME ?? '/' 会拼到盘符根（\.xiantou\projects.json），永远读不到真实登记表。
// THREAD_REGISTRY 仍可覆盖，方便测试与多机部署。
const registryFile =
  process.env.THREAD_REGISTRY ?? path.join(os.homedir(), '.xiantou', 'projects.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function readJson(file, rel, errors) {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    errors.push({ file: rel, message: error.message });
    return null;
  }
}

function listJson(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((name) => name.endsWith('.json'))
    .sort()
    .map((name) => path.join(dir, name));
}

function loadCollection(threadDir, sub, errors) {
  return listJson(path.join(threadDir, sub))
    .map((file) => readJson(file, path.relative(threadDir, file), errors))
    .filter(Boolean);
}

// AI 画的图：.thread/figures/*.svg，一张一个文件。按文件名排序，图名即去掉 .svg 的文件名。
// 坏文件跳过、不当成账本错误——图是给人看的附件，不该让整个账本读不出来。
function loadFigures(threadDir) {
  const dir = path.join(threadDir, 'figures');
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

function ledgerPayload(rootDir) {
  const threadDir = path.join(rootDir, '.thread');
  const errors = [];
  const config = fs.existsSync(path.join(threadDir, 'config.json'))
    ? readJson(path.join(threadDir, 'config.json'), 'config.json', errors)
    : null;
  let brief = '';
  try {
    brief = fs.readFileSync(path.join(threadDir, 'brief.md'), 'utf8');
  } catch {
    brief = '';
  }

  const nodes = loadCollection(threadDir, 'nodes', errors).sort((a, b) => a.id - b.id);
  return {
    config,
    nodes,
    decisions: loadCollection(threadDir, 'decisions', errors),
    suggestions: loadCollection(threadDir, 'suggestions', errors),
    flows: loadCollection(threadDir, 'flows', errors),
    features: loadCollection(threadDir, 'features', errors),
    figures: loadFigures(threadDir),
    brief,
    loadErrors: errors,
  };
}

function readRegistry() {
  try {
    const data = JSON.parse(fs.readFileSync(registryFile, 'utf8'));
    return Array.isArray(data.projects) ? data.projects : [];
  } catch {
    return [];
  }
}

function projectsPayload() {
  const entries = readRegistry();
  const projects = entries.map((entry) => summarizeProject(entry.root, entry));
  if (!projects.some((item) => item.root === args.root)) {
    projects.unshift(summarizeProject(args.root, null));
  }
  return { defaultRoot: args.root, registryFile, projects };
}

function summarizeProject(root, entry) {
  const threadDir = path.join(root, '.thread');
  const exists = fs.existsSync(threadDir);
  let nodeCount = 0;
  let focusTitle = '';
  let failed = false;
  if (exists) {
    const errors = [];
    const nodes = loadCollection(threadDir, 'nodes', errors);
    failed = errors.length > 0;
    nodeCount = nodes.length;
    try {
      const config = JSON.parse(fs.readFileSync(path.join(threadDir, 'config.json'), 'utf8'));
      const focus = nodes.find((node) => node.id === config.focusNode);
      focusTitle = focus?.title ?? '';
    } catch {
      focusTitle = '';
    }
  }
  return {
    root,
    name: entry?.name || path.basename(root) || root,
    exists,
    nodeCount,
    focusTitle,
    failed,
    updatedAt: entry?.updatedAt ?? null,
  };
}

function resolveRoot(requested) {
  if (!requested) return args.root;
  const resolved = path.resolve(requested);
  if (resolved === args.root) return resolved;
  const allowed = readRegistry().some((entry) => path.resolve(entry.root) === resolved);
  return allowed ? resolved : null;
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function serveStatic(res, pathname) {
  let relative = decodeURIComponent(pathname);
  if (relative === '/' || relative === '') relative = '/index.html';
  const target = path.resolve(distDir, `.${relative}`);
  if (!target.startsWith(distDir)) {
    res.writeHead(403);
    res.end('forbidden');
    return;
  }
  let file = target;
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    const fallback = path.join(distDir, 'index.html');
    if (!fs.existsSync(fallback)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Viewer not built yet: run npm install && npm run build in viewer/\n');
      return;
    }
    file = fallback;
  }
  const type = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url ?? '/', 'http://127.0.0.1');
  const method = req.method ?? 'GET';

  if (url.pathname.startsWith('/api/')) {
    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' });
      res.end('Read-only service');
      return;
    }
    if (url.pathname === '/api/projects') {
      sendJson(res, 200, projectsPayload());
      return;
    }
    if (url.pathname === '/api/ledger') {
      const target = resolveRoot(url.searchParams.get('project'));
      if (!target) {
        sendJson(res, 403, { error: 'This project is not in the local project list' });
        return;
      }
      sendJson(res, 200, ledgerPayload(target));
      return;
    }
    sendJson(res, 404, { error: 'No such endpoint' });
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end('Read-only service');
    return;
  }
  serveStatic(res, url.pathname);
});

server.listen(args.port, '127.0.0.1', () => {
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : args.port;
  console.log(`Linehead viewer: http://127.0.0.1:${port} (read-only, Ctrl+C to exit)`);
  console.log(`Project root: ${args.root}`);
  if (!fs.existsSync(distDir)) {
    console.log('Note: dist/ does not exist; run npm install && npm run build first');
  }
});
