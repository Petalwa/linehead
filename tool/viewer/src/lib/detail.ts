import { t, tr } from './lang';
// 对象详情的解析：检查器与地图浮层旁的详情小卡共用同一份，避免两处显示不一致。
// 只从账本读字段，不改数据、不联网。
import type { Ledger } from '../types';
import type { CopyTarget } from './copy-ai';
import type { Selection } from './selection-context';
import { en } from './i18n';

export type DetailField = { label: string; value: string; fold?: boolean };
export type ResolvedDetail = {
  title: string;
  kindLabel: string;
  status?: string;
  fields: DetailField[];
  copy?: CopyTarget;
};

export const TAB_OF: Record<Selection['kind'], string> = {
  node: 'timeline',
  feature: 'features',
  flow: 'flows',
  decision: 'cards',
  suggestion: 'suggestions',
};

function countSteps(ledger: Ledger, flowIds: string[]) {
  const steps = ledger.flows
    .filter((flow) => flowIds.includes(flow.id))
    .flatMap((flow) => flow.steps);
  return {
    total: steps.length,
    ok: steps.filter((step) => step.status === '能走通').length,
    broken: steps.filter((step) => step.status === '断了').length,
    unverified: steps.filter((step) => step.status === '未验证').length,
  };
}

function nodeCopy(ledger: Ledger, nodeId: number | undefined): CopyTarget | undefined {
  const node = ledger.nodes.find((item) => item.id === Number(nodeId));
  if (!node) return undefined;
  return {
    kind: 'node',
    id: node.id,
    title: node.title,
    status: node.status,
    granularity: node.granularity,
    type: node.type,
    time: node.time,
  };
}

export function resolveDetail(ledger: Ledger, selection: Selection | null): ResolvedDetail | null {
  if (!selection) return null;
  const id = selection.id;

  if (selection.kind === 'node') {
    const node = ledger.nodes.find((item) => String(item.id) === id);
    if (!node) return null;
    // 当时的说法是回答「为什么做这件事」的第一手材料，放在不折叠区最前，默认就能看见。
    // 只有账本真存了才显示；数据是 AI 转述的近原话，标注清楚免得被当成逐字原文。
    const fields: DetailField[] = [];
    const excerpt = node.provenance.sessionExcerpt;
    if (excerpt?.text) {
      fields.push({ label: t('What was said at the time (AI paraphrase)'), value: excerpt.text });
    }
    fields.push(
      { label: t('Recorded at'), value: node.time, fold: true },
      { label: t('Evidence files'), value: node.provenance.files.slice(0, 3).join(', ') || t('None'), fold: true },
      { label: t('Restart condition'), value: node.restartCondition || t('None'), fold: true },
    );
    return {
      title: `#${node.id} ${node.title}`,
      kindLabel: tr`Event · ${en(node.granularity)} · ${en(node.type)}`,
      status: node.status,
      fields,
      copy: nodeCopy(ledger, node.id),
    };
  }

  if (selection.kind === 'feature') {
    const feature = ledger.features.find((item) => item.id === id);
    if (!feature) return null;
    const children = ledger.features.filter((item) => item.parentId === feature.id);
    const flowIds = [
      ...ledger.flows.filter((flow) => flow.featureId === feature.id).map((flow) => flow.id),
      ...children.flatMap((child) => ledger.flows.filter((flow) => flow.featureId === child.id).map((flow) => flow.id)),
    ];
    const tally = countSteps(ledger, [...new Set(flowIds)]);
    const state = tally.total === 0
      ? t('No flows yet')
      : tally.broken > 0
        ? tr`${tally.broken} step(s) broken`
        : tally.ok === tally.total
          ? t('All working')
          : tr`${tally.ok}/${tally.total} steps working`;
    return {
      title: feature.name,
      kindLabel: tr`Feature · ${feature.id}`,
      fields: [
        { label: t('Verification status'), value: state },
        { label: t('Flow steps'), value: tr`${tally.total} steps (${tally.ok} working · ${tally.unverified} unverified)` },
        { label: t('Note'), value: feature.note || t('None') },
      ],
      copy: { kind: 'feature', id: feature.id, name: feature.name, sinceNode: feature.sinceNode, state },
    };
  }

  if (selection.kind === 'flow') {
    const flow = ledger.flows.find((item) => item.id === id);
    if (!flow) return null;
    const tally = countSteps(ledger, [flow.id]);
    const firstGap = flow.steps.find((step) => step.status !== '能走通');
    return {
      title: flow.name,
      kindLabel: tr`Flow · ${flow.id}`,
      fields: [
        { label: t('Steps'), value: `${tally.total}` },
        { label: t('Working'), value: `${tally.ok}` },
        { label: t('Unverified / Broken'), value: `${tally.unverified} / ${tally.broken}` },
      ],
      copy: firstGap
        ? { kind: 'break', flowId: flow.id, flowName: flow.name, stepId: firstGap.id, stepText: firstGap.text, asOfNode: firstGap.asOfNode }
        : nodeCopy(ledger, flow.steps[0]?.asOfNode),
    };
  }

  if (selection.kind === 'decision') {
    const decision = ledger.decisions.find((item) => item.id === id);
    if (!decision) return null;
    return {
      title: decision.id,
      kindLabel: t('Decision card'),
      status: decision.status,
      fields: [
        { label: t('Wanted'), value: decision.want },
        { label: t('Chose'), value: decision.chose },
        { label: t('Rejected'), value: decision.rejected },
        { label: t('Restart condition'), value: decision.restartCondition },
      ],
      copy: nodeCopy(ledger, decision.nodeId),
    };
  }

  const suggestion = ledger.suggestions.find((item) => item.id === id);
  if (!suggestion) return null;
  return {
    title: suggestion.id,
    kindLabel: t('Suggestion card'),
    status: suggestion.status,
    fields: [
      { label: t('Claim'), value: suggestion.claim },
      { label: t('Rejection reason'), value: suggestion.rejectionReason || t('None') },
    ],
    copy: nodeCopy(ledger, suggestion.nodeId),
  };
}
