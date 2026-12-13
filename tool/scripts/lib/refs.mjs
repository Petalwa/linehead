// 从账本派生「谁引用了谁」的反查索引。不落盘，不新增要维护的文件。
// 只收录卡片里已经写死的结构化字段；散文里的「牵连」不算。

function labelOf(type, data) {
  if (type === 'node') return `#${data.id} ${data.title ?? ''}`.trim();
  if (type === 'feature') return `${data.id} ${data.name ?? ''}`.trim();
  if (type === 'flow') return `${data.id} ${data.name ?? ''}`.trim();
  if (type === 'decision') return `${data.id} ${data.want ?? ''}`.trim();
  if (type === 'suggestion') return `${data.id} ${data.claim ?? ''}`.trim();
  return String(data.id ?? '');
}

export function buildRefIndex(ledger) {
  const entities = new Map();
  const addEntity = (type, data) => {
    if (!data || typeof data !== 'object' || data.id == null) return;
    const key = `${type}:${data.id}`;
    entities.set(key, { key, type, id: data.id, data, label: labelOf(type, data) });
  };

  ledger.nodes.forEach((entry) => addEntity('node', entry.data));
  ledger.features.forEach((entry) => addEntity('feature', entry.data));
  ledger.flows.forEach((entry) => addEntity('flow', entry.data));
  ledger.decisions.forEach((entry) => addEntity('decision', entry.data));
  ledger.suggestions.forEach((entry) => addEntity('suggestion', entry.data));

  const edges = [];
  const seen = new Set();
  const addEdge = (fromType, fromId, toType, toId, type) => {
    if (fromId == null || toId == null) return;
    const from = `${fromType}:${fromId}`;
    const to = `${toType}:${toId}`;
    if (from === to || !entities.has(from) || !entities.has(to)) return;
    const signature = `${from}|${to}|${type}`;
    if (seen.has(signature)) return;
    seen.add(signature);
    edges.push({ from, to, type });
  };

  for (const entry of ledger.features) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    addEdge('feature', data.id, 'feature', data.parentId, '上级');
    addEdge('feature', data.id, 'node', data.sinceNode, '起始于');
  }

  for (const entry of ledger.flows) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    addEdge('flow', data.id, 'feature', data.featureId, '属于');
    (data.steps ?? []).forEach((step, index) => {
      if (!step || typeof step !== 'object') return;
      addEdge('flow', data.id, 'node', step.asOfNode, `第${step.id ?? index + 1}步截至`);
    });
  }

  for (const entry of ledger.nodes) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    addEdge('node', data.id, 'node', data.parentId, '接在');
    (data.mergedFrom ?? []).forEach((id) => addEdge('node', data.id, 'node', id, '合并'));
    (data.featureIds ?? []).forEach((id) => addEdge('node', data.id, 'feature', id, '影响'));
    (data.links?.flows ?? []).forEach((id) => addEdge('node', data.id, 'flow', id, '挂流程'));
  }

  for (const entry of ledger.decisions) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    addEdge('decision', data.id, 'node', data.nodeId, '出自');
    addEdge('decision', data.id, 'decision', data.supersededBy, '被取代');
  }

  for (const entry of ledger.suggestions) {
    const data = entry.data;
    if (!data || typeof data !== 'object') continue;
    addEdge('suggestion', data.id, 'node', data.nodeId, '出自');
  }

  const adjacency = new Map();
  for (const edge of edges) {
    if (!adjacency.has(edge.from)) adjacency.set(edge.from, []);
    if (!adjacency.has(edge.to)) adjacency.set(edge.to, []);
    adjacency.get(edge.from).push({ edge, dir: 'out' });
    adjacency.get(edge.to).push({ edge, dir: 'in' });
  }

  return { entities, edges, adjacency };
}

export function resolveKey(index, raw) {
  const text = String(raw ?? '').trim();
  if (!text) return null;
  const clean = text.replace(/^#/, '');
  const candidates = [];
  if (/^\d+$/.test(clean)) candidates.push(`node:${Number(clean)}`);
  const upper = clean.toUpperCase();
  if (/^FT-\d+$/.test(upper)) candidates.push(`feature:${upper}`);
  if (/^F-\d+$/.test(upper)) candidates.push(`flow:${upper}`);
  if (/^D-\d+$/.test(upper)) candidates.push(`decision:${upper}`);
  if (/^S-\d+$/.test(upper)) candidates.push(`suggestion:${upper}`);
  candidates.push(text);
  return candidates.find((key) => index.entities.has(key)) ?? null;
}

// 谁直接引用了它。
export function refsOf(index, key) {
  return index.edges
    .filter((edge) => edge.to === key)
    .sort((a, b) => a.type.localeCompare(b.type, 'zh') || a.from.localeCompare(b.from));
}

// 无向 BFS：它牵涉到哪些卡片。只走账本里登记过的边。
export function impactOf(index, key, depth = 1) {
  const levels = [];
  const visited = new Set([key]);
  const printed = new Set();
  let frontier = [key];

  for (let hop = 1; hop <= depth && frontier.length > 0; hop += 1) {
    const edges = [];
    const next = [];
    for (const current of frontier) {
      for (const { edge, dir } of index.adjacency.get(current) ?? []) {
        const other = dir === 'out' ? edge.to : edge.from;
        const signature = `${edge.from}|${edge.to}|${edge.type}`;
        if (!printed.has(signature)) {
          printed.add(signature);
          edges.push(edge);
        }
        if (!visited.has(other)) {
          visited.add(other);
          next.push(other);
        }
      }
    }
    if (edges.length > 0) levels.push({ hop, edges });
    frontier = next;
  }

  return { levels, visited: [...visited] };
}

export function formatEdge(index, edge) {
  const from = index.entities.get(edge.from);
  const to = index.entities.get(edge.to);
  return `${from?.label ?? edge.from} → ${to?.label ?? edge.to}（${edge.type}）`;
}

export function collectFiles(index, visited) {
  const files = new Set();
  for (const key of visited) {
    const entity = index.entities.get(key);
    if (!entity) continue;
    if (entity.type === 'node') {
      (entity.data.provenance?.files ?? []).forEach((file) => files.add(file));
    } else if (entity.type === 'flow') {
      (entity.data.steps ?? []).forEach((step) => {
        (step?.evidence?.files ?? []).forEach((file) => files.add(file));
      });
    }
  }
  return [...files].sort();
}
