import { t, tr } from './lang';
// 生成「复制给 AI」的指令文本。只读账本、只拼字符串，不联网、不改账本。
import type { Ledger } from '../types';
import { en, relationEn } from './i18n';

// 复制目标：节点 / 功能 / 流程断点三类，覆盖方案里的四种放置位置（首屏变化复用节点）。
export type CopyTarget =
  | {
      kind: 'node';
      id: number;
      title: string;
      status?: string;
      granularity?: string;
      type?: string;
      featureName?: string;
      time?: string;
    }
  | {
      kind: 'feature';
      id: string;
      name: string;
      parentName?: string;
      sinceNode?: number;
      state?: string;
    }
  | {
      kind: 'break';
      flowId: string;
      flowName: string;
      stepId: number;
      stepText: string;
      asOfNode?: number;
    };

// 前端的用途二选一：找界面 / 解释看不懂。
export type CopyPurpose = 'interface' | 'explain';

type Edge = { from: string; to: string; type: string };

// 快照模式识别：内嵌账本的单文件快照里，window 上挂了 __THREAD_LEDGER__。
export function isSnapshotMode(): boolean {
  return Boolean((window as Window & { __THREAD_LEDGER__?: unknown }).__THREAD_LEDGER__);
}

// 项目名：优先用项目 pitch（一句话说明），没有就取最早里程碑标题。
function projectName(ledger: Ledger): string {
  const pitch = ledger.config?.pitch?.trim();
  if (pitch) return pitch.split(/[，。：:]/)[0].slice(0, 24);
  const milestones = ledger.nodes
    .filter((node) => node.granularity === '里程碑')
    .sort((a, b) => a.id - b.id);
  return milestones[0]?.title ?? t('this project');
}

// 编号 + 标题的短标签，和脚本反查输出的格式一致（D-17 不裸奔）。
function labelOf(type: string, data: Record<string, unknown>): string {
  const id = String(data.id ?? '');
  const name = String(data.title ?? data.name ?? data.want ?? data.claim ?? '');
  const prefix = type === 'node' ? `#${id}` : id;
  return name ? `${prefix} ${name}` : prefix;
}

// 复刻脚本反查的关系边：只收账本里写死的结构化字段，散文里的牵连不算。
// 地图视图复用这份关系画连线，保证「同一份账本、两种呈现」（A-14）。
export function buildEdges(ledger: Ledger): { edges: Edge[]; labels: Map<string, string> } {
  const edges: Edge[] = [];
  const labels = new Map<string, string>();
  const seen = new Set<string>();
  const put = (type: string, data: Record<string, unknown> | undefined) => {
    if (!data || data.id == null) return;
    labels.set(`${type}:${data.id}`, labelOf(type, data));
  };
  const add = (fromType: string, fromId: unknown, toType: string, toId: unknown, type: string) => {
    if (fromId == null || toId == null) return;
    const from = `${fromType}:${fromId}`;
    const to = `${toType}:${toId}`;
    if (from === to || !labels.has(from) || !labels.has(to)) return;
    const sig = `${from}|${to}|${type}`;
    if (seen.has(sig)) return;
    seen.add(sig);
    edges.push({ from, to, type });
  };

  ledger.nodes.forEach((node) => put('node', node as unknown as Record<string, unknown>));
  ledger.features.forEach((feature) => put('feature', feature as unknown as Record<string, unknown>));
  ledger.flows.forEach((flow) => put('flow', flow as unknown as Record<string, unknown>));
  ledger.decisions.forEach((item) => put('decision', item as unknown as Record<string, unknown>));
  ledger.suggestions.forEach((item) => put('suggestion', item as unknown as Record<string, unknown>));

  ledger.features.forEach((feature) => {
    add('feature', feature.id, 'feature', feature.parentId, '上级');
    add('feature', feature.id, 'node', feature.sinceNode, '起始于');
  });
  ledger.flows.forEach((flow) => {
    add('flow', flow.id, 'feature', flow.featureId, '属于');
    (flow.steps ?? []).forEach((step) => add('flow', flow.id, 'node', step.asOfNode, `第${step.id}步截至`));
  });
  ledger.nodes.forEach((node) => {
    add('node', node.id, 'node', node.parentId, '接在');
    (node.mergedFrom ?? []).forEach((id) => add('node', node.id, 'node', id, '合并'));
    (node.featureIds ?? []).forEach((id) => add('node', node.id, 'feature', id, '影响'));
  });
  ledger.decisions.forEach((item) => add('decision', item.id, 'node', item.nodeId, '出自'));
  ledger.suggestions.forEach((item) => add('suggestion', item.id, 'node', item.nodeId, '出自'));
  return { edges, labels };
}

// 目标对应的关系键，用来查它的直接关系。
function keyOf(target: CopyTarget): string {
  if (target.kind === 'node') return `node:${target.id}`;
  if (target.kind === 'feature') return `feature:${target.id}`;
  return `flow:${target.flowId}`;
}

// 用途②附的「前因后果」：只取直接相邻的一圈关系，最多 4 条，不塞全文。
function directRelations(ledger: Ledger, target: CopyTarget): string[] {
  const { edges, labels } = buildEdges(ledger);
  const key = keyOf(target);
  return edges
    .filter((edge) => edge.from === key || edge.to === key)
    .slice(0, 4)
    .map((edge) => `${labels.get(edge.from) ?? edge.from} → ${labels.get(edge.to) ?? edge.to} (${relationEn(edge.type)})`);
}

// 目标的「这是哪个东西 / 定位 / 要验证什么」三件套。
function describe(target: CopyTarget): { what: string; locate: string; verify: string } {
  if (target.kind === 'node') {
    const meta = [
      en(target.status),
      en(target.granularity),
      en(target.type),
      target.featureName ? tr`under ${target.featureName}` : null,
      target.time ? target.time.slice(0, 10) : null,
    ]
      .filter(Boolean)
      .join(', ');
    return {
      what: `#${target.id} ${target.title}`,
      locate: `Event #${target.id}${meta ? `; ${meta}` : ''}`,
      verify: t('What does this node describe, and why was it decided that way at the time?'),
    };
  }
  if (target.kind === 'feature') {
    const meta = [target.parentName ? tr`under ${target.parentName}` : null, en(target.state)]
      .filter(Boolean)
      .join('; ');
    return {
      what: `${target.id} ${target.name}`,
      locate: `Feature ${target.id}${meta ? `; ${meta}` : ''}${target.sinceNode ? `; available since #${target.sinceNode}` : ''}`,
      verify: t('Does this feature work end to end? Where does it break?'),
    };
  }
  return {
    what: tr`Flow ${target.flowId} "${target.flowName}", step ${target.stepId}`,
    locate: `Broken at this step: ${target.stepText}${target.asOfNode ? `; as of #${target.asOfNode}` : ''}`,
    verify: t('Reproduce this step: is it still broken? Where exactly?'),
  };
}

// 本地服务链接：正常模式给出可点的锚点地址；快照模式（file://）降级成文字说明。
function localLink(target: CopyTarget, snapshot: boolean): string {
  const hash =
    target.kind === 'feature'
      ? `#/features/${target.id}`
      : target.kind === 'node'
        ? `#/timeline/${target.id}`
        : '#/features';
  if (snapshot) return t('- Local link: snapshot mode has no server; open the viewer via a local server to locate it (') + hash + ')';
  const base = window.location.href.split('#')[0];
  return tr`- Local link: ${base}${hash} (make sure the local server is running)`;
}

// 生成完整的复制文本。两段式：线头给固定事实，用户补细节问题。
export function makeCopyText(ledger: Ledger, target: CopyTarget, purpose: CopyPurpose): string {
  const info = describe(target);
  const name = projectName(ledger);
  if (purpose === 'interface') {
    return [
      tr`I'm looking at project "${name}". Please open the local link below, look at the current UI yourself, and tell me whether it works and where it gets stuck:`,
      '',
      tr`- What is this: ${info.what}`,
      tr`- In one line: ${info.locate}`,
      localLink(target, isSnapshotMode()),
      tr`- What to verify: ${info.verify}`,
      t('- More context (I will fill in): ...'),
    ].join('\n');
  }
  const relations = directRelations(ledger, target);
  return [
    tr`Please explain one thing in project "${name}" to me. I'll tell you what it is and fill in the details myself:`,
    '',
    tr`- What is this: ${info.what}`,
    tr`- In one line: ${info.locate}`,
    tr`- Context (direct relations recorded in the ledger): ${relations.length ? relations.join('; ') : 'No direct relations recorded in the ledger'}`,
    t('- My question (I will fill in): ...'),
  ].join('\n');
}

// 写入系统剪贴板。失败时返回 false，让调用方提示用户手动复制。
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
