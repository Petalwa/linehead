import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate, showValue } from './json-schema.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const SCHEMA_DIR = path.resolve(HERE, '../../schema');

const SCHEMA_FILES = {
  node: 'node.schema.json',
  decision: 'decision.schema.json',
  suggestion: 'suggestion.schema.json',
  flow: 'flow.schema.json',
  feature: 'feature.schema.json',
  config: 'config.schema.json',
};

// 截图档已砍（D-07），不再创建 shots 目录。
const SUBDIRS = ['nodes', 'decisions', 'suggestions', 'flows', 'features'];

function loadSchema(kind) {
  const file = path.join(SCHEMA_DIR, SCHEMA_FILES[kind]);
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    throw new Error(`读不到 schema 文件 ${file}：${error.message}`);
  }
}

function readJson(file) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (error) {
    return { error: `读不了文件：${error.message}` };
  }
  try {
    return { data: JSON.parse(text) };
  } catch (error) {
    return { error: `JSON 解析失败：${error.message}` };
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

export function threadDir(root) {
  return path.join(root, '.thread');
}

export function loadLedger(root) {
  const dir = threadDir(root);
  const ledger = {
    root,
    dir,
    config: null,
    nodes: [],
    decisions: [],
    suggestions: [],
    flows: [],
    features: [],
    loadErrors: [],
  };

  if (!fs.existsSync(dir)) {
    ledger.loadErrors.push({ file: '.thread', field: '', message: '账本目录不存在，先跑 init' });
    return ledger;
  }

  const configFile = path.join(dir, 'config.json');
  if (!fs.existsSync(configFile)) {
    ledger.loadErrors.push({ file: 'config.json', field: '', message: '缺少配置文件' });
  } else {
    const result = readJson(configFile);
    if (result.error) {
      ledger.loadErrors.push({ file: 'config.json', field: '', message: result.error });
    } else {
      ledger.config = result.data;
      // 截图档已砍：旧账本里残留的 sceneMap:"shots" 只在内存里当成 text，
      // 不改写用户文件，这样旧账本照常校验、查看，也不报错。
      if (ledger.config && ledger.config.sceneMap === 'shots') {
        ledger.config = { ...ledger.config, sceneMap: 'text' };
      }
    }
  }

  for (const [kind, sub] of [
    ['node', 'nodes'],
    ['decision', 'decisions'],
    ['suggestion', 'suggestions'],
    ['flow', 'flows'],
    ['feature', 'features'],
  ]) {
    for (const file of listJson(path.join(dir, sub))) {
      // 报错里显示的路径统一用正斜杠：Windows 上 path.relative 会返回反斜杠，
      // 会让校验信息在不同系统上长得不一样（测试断言也因此写死了正斜杠）。只影响显示，不碰真实文件路径。
      const rel = path.relative(dir, file).split(path.sep).join('/');
      const result = readJson(file);
      const entry = { file, rel, data: result.data };
      // 截图档已砍：旧流程卡里残留的 screenshot 字段只在内存里去掉，
      // 不改写用户文件，旧账本照常校验、查看。
      if (kind === 'flow' && entry.data && typeof entry.data === 'object' && 'screenshot' in entry.data) {
        const { screenshot: _removed, ...rest } = entry.data;
        entry.data = rest;
      }
      if (result.error) {
        entry.error = result.error;
        ledger.loadErrors.push({ file: rel, field: '', message: result.error });
      }
      ledger[kind === 'node' ? 'nodes' : `${kind}s`].push(entry);
    }
  }

  ledger.nodes.sort((a, b) => {
    const ai = a.data && typeof a.data.id === 'number' ? a.data.id : Number.MAX_SAFE_INTEGER;
    const bi = b.data && typeof b.data.id === 'number' ? b.data.id : Number.MAX_SAFE_INTEGER;
    return ai - bi;
  });

  return ledger;
}

function schemaErrors(kind, entry, schema, checkFileName) {
  if (entry.error) return [];
  const errors = validate(entry.data, schema);
  const out = errors.map((item) => ({
    file: entry.rel,
    field: item.path,
    message: item.message,
  }));

  if (checkFileName && entry.data && typeof entry.data === 'object') {
    const stem = path.basename(entry.file, '.json');
    const expected = String(entry.data.id ?? '');
    if (stem !== expected) {
      out.push({
        file: entry.rel,
        field: 'id',
        message: `文件名的编号 "${stem}" 与 id "${expected}" 不一致`,
      });
    }
  }
  return out;
}

function duplicates(entries, idOf, label, errors) {
  const seen = new Map();
  for (const entry of entries) {
    if (!entry.data || typeof entry.data !== 'object') continue;
    const id = idOf(entry.data);
    if (id === undefined) continue;
    if (seen.has(id)) {
      errors.push({
        file: entry.rel,
        field: 'id',
        message: `${label}编号 ${showValue(id)} 重复（已在 ${seen.get(id)} 出现）`,
      });
    } else {
      seen.set(id, entry.rel);
    }
  }
  return seen;
}

export function validateLedger(ledger) {
  const errors = [...ledger.loadErrors];
  const schemas = {
    node: loadSchema('node'),
    decision: loadSchema('decision'),
    suggestion: loadSchema('suggestion'),
    flow: loadSchema('flow'),
    feature: loadSchema('feature'),
    config: loadSchema('config'),
  };

  if (ledger.config !== null) {
    for (const item of validate(ledger.config, schemas.config)) {
      errors.push({ file: 'config.json', field: item.path, message: item.message });
    }
  }

  for (const entry of ledger.nodes) {
    errors.push(...schemaErrors('node', entry, schemas.node, true));
  }
  for (const entry of ledger.decisions) {
    errors.push(...schemaErrors('decision', entry, schemas.decision, true));
  }
  for (const entry of ledger.suggestions) {
    errors.push(...schemaErrors('suggestion', entry, schemas.suggestion, true));
  }
  for (const entry of ledger.flows) {
    errors.push(...schemaErrors('flow', entry, schemas.flow, true));
  }
  for (const entry of ledger.features) {
    errors.push(...schemaErrors('feature', entry, schemas.feature, true));
  }

  const nodeIds = duplicates(ledger.nodes, (data) => data.id, '节点', errors);
  const decisionIds = duplicates(ledger.decisions, (data) => data.id, '决定卡', errors);
  const suggestionIds = duplicates(ledger.suggestions, (data) => data.id, '建议卡', errors);
  const flowIds = duplicates(ledger.flows, (data) => data.id, '流程', errors);
  const featureIds = duplicates(ledger.features, (data) => data.id, '功能', errors);
  const featureById = new Map();
  for (const entry of ledger.features) {
    if (entry.data && typeof entry.data === 'object' && typeof entry.data.id === 'string') {
      featureById.set(entry.data.id, entry.data);
    }
  }

  for (const entry of ledger.features) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;

    checkNodeRef(entry, 'sinceNode', data.sinceNode, nodeIds, errors);

    if (data.parentId != null) {
      if (data.parentId === data.id) {
        errors.push({ file: entry.rel, field: 'parentId', message: '不能指向自己' });
      } else if (!featureIds.has(data.parentId)) {
        errors.push({
          file: entry.rel,
          field: 'parentId',
          message: `指向不存在的功能 ${showValue(data.parentId)}`,
        });
      } else {
        // 沿 parentId 往上走：功能最多三层（自己算一层），并拦住成环。
        const seen = new Set([data.id]);
        let cursor = featureById.get(data.parentId);
        let depth = 2;
        while (cursor && typeof cursor.id === 'string') {
          if (seen.has(cursor.id)) {
            errors.push({
              file: entry.rel,
              field: 'parentId',
              message: '功能父子关系成环',
            });
            break;
          }
          seen.add(cursor.id);
          if (cursor.parentId != null) {
            depth += 1;
            if (depth > 3) {
              errors.push({
                file: entry.rel,
                field: 'parentId',
                message: '功能最多三层，不能再往下挂',
              });
              break;
            }
            cursor = featureById.get(cursor.parentId);
          } else {
            cursor = null;
          }
        }
      }
    }
  }

  for (const entry of ledger.flows) {
    const data = entry.data;
    if (data && typeof data === 'object' && data.featureId != null) {
      if (!featureIds.has(data.featureId)) {
        errors.push({
          file: entry.rel,
          field: 'featureId',
          message: `指向不存在的功能 ${showValue(data.featureId)}`,
        });
      }
    }
  }

  for (const entry of ledger.decisions) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;

    checkNodeRef(entry, 'nodeId', data.nodeId, nodeIds, errors);

    if (typeof data.supersededBy === 'string' && !decisionIds.has(data.supersededBy)) {
      errors.push({
        file: entry.rel,
        field: 'supersededBy',
        message: `指向不存在的决定卡 ${showValue(data.supersededBy)}`,
      });
    }
  }

  for (const entry of ledger.suggestions) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    checkNodeRef(entry, 'nodeId', data.nodeId, nodeIds, errors);
  }

  for (const entry of ledger.flows) {
    const data = entry.data;
    if (!data || typeof data !== 'object' || !Array.isArray(data.steps)) continue;
    data.steps.forEach((step, index) => {
      if (!step || typeof step !== 'object') return;
      checkNodeRef(entry, `steps[${index}].asOfNode`, step.asOfNode, nodeIds, errors);
      if (typeof step.id === 'number') {
        const before = data.steps.slice(0, index).find((item) => item && item.id === step.id);
        if (before) {
          errors.push({
            file: entry.rel,
            field: `steps[${index}].id`,
            message: `步骤编号 ${step.id} 重复`,
          });
        }
      }
    });
  }

  if (ledger.config && typeof ledger.config === 'object' && ledger.config.focusNode != null) {
    if (!nodeIds.has(ledger.config.focusNode)) {
      errors.push({
        file: 'config.json',
        field: 'focusNode',
        message: `指向不存在的节点 #${ledger.config.focusNode}`,
      });
    }
  }

  const nodeById = new Map();
  for (const entry of ledger.nodes) {
    if (entry.data && typeof entry.data === 'object' && typeof entry.data.id === 'number') {
      nodeById.set(entry.data.id, entry.data);
    }
  }

  for (const entry of ledger.nodes) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;

    if (data.parentId != null) {
      if (data.parentId === data.id) {
        errors.push({
          file: entry.rel,
          field: 'parentId',
          message: '不能指向自己',
        });
      } else if (!nodeIds.has(data.parentId)) {
        errors.push({
          file: entry.rel,
          field: 'parentId',
          message: `指向不存在的节点 #${data.parentId}`,
        });
      }
    }

    if (Array.isArray(data.mergedFrom)) {
      data.mergedFrom.forEach((id, index) => {
        const target = nodeById.get(id);
        if (!nodeIds.has(id)) {
          errors.push({
            file: entry.rel,
            field: `mergedFrom[${index}]`,
            message: `指向不存在的节点 #${id}`,
          });
        } else if (target && target.lane !== 'branch') {
          errors.push({
            file: entry.rel,
            field: `mergedFrom[${index}]`,
            message: `#${id} 不是分支节点（lane 应为 branch），不能合并回主线`,
          });
        }
      });
    }
  }

  for (const entry of ledger.nodes) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;

    if (Array.isArray(data.featureIds)) {
      data.featureIds.forEach((id, index) => {
        if (!featureIds.has(id)) {
          errors.push({
            file: entry.rel,
            field: `featureIds[${index}]`,
            message: `指向不存在的功能 ${showValue(id)}`,
          });
        }
      });
    }
  }

  for (const entry of ledger.nodes) {
    const data = entry.data;
    if (!data || typeof data !== 'object' || !data.links || typeof data.links !== 'object') {
      continue;
    }
    const checks = [
      ['decisions', decisionIds, '决定卡'],
      ['suggestions', suggestionIds, '建议卡'],
      ['flows', flowIds, '流程'],
    ];
    for (const [key, ids, label] of checks) {
      if (!Array.isArray(data.links[key])) continue;
      data.links[key].forEach((id, index) => {
        if (!ids.has(id)) {
          errors.push({
            file: entry.rel,
            field: `links.${key}[${index}]`,
            message: `指向不存在的${label} ${showValue(id)}`,
          });
        }
      });
    }
  }

  return errors;
}

function checkNodeRef(entry, field, nodeId, nodeIds, errors) {
  if (typeof nodeId !== 'number') return;
  if (!nodeIds.has(nodeId)) {
    errors.push({
      file: entry.rel,
      field,
      message: `指向不存在的节点 #${nodeId}`,
    });
  }
}

export function ensureThreadDirs(dir) {
  fs.mkdirSync(dir, { recursive: true });
  for (const sub of SUBDIRS) {
    fs.mkdirSync(path.join(dir, sub), { recursive: true });
  }
}
