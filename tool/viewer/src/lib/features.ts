import { t, tr } from './lang';
import type { Feature, Flow, FlowStep, ThreadNode } from '../types';

export function childFeatures(features: Feature[], parentId: string | null): Feature[] {
  return features
    .filter((feature) => (feature.parentId ?? null) === parentId)
    .sort((a, b) => a.id.localeCompare(b.id));
}

export function featureChain(features: Feature[], id: string): Feature[] {
  const byId = new Map(features.map((feature) => [feature.id, feature]));
  const chain: Feature[] = [];
  let current = byId.get(id);
  while (current) {
    chain.unshift(current);
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return chain;
}

// 父功能的状态算上所有后代的流程（最多三层），避免「记账」看起来什么都没接。
// 沿 parentId 逐层往下收，遇到环用 seen 拦住，最多三层。
export function descendantIds(feature: Feature, features: Feature[]): Set<string> {
  const ids = new Set<string>([feature.id]);
  let frontier = [feature.id];
  for (let depth = 1; depth < 3 && frontier.length > 0; depth += 1) {
    const next: string[] = [];
    for (const parentId of frontier) {
      for (const child of childFeatures(features, parentId)) {
        if (ids.has(child.id)) continue;
        ids.add(child.id);
        next.push(child.id);
      }
    }
    frontier = next;
  }
  return ids;
}

export function flowsForFeature(feature: Feature, features: Feature[], flows: Flow[]): Flow[] {
  const ids = descendantIds(feature, features);
  return flows.filter((flow) => flow.featureId && ids.has(flow.featureId));
}

export interface FlowTally {
  steps: number;
  ok: number;
  broken: number;
  partial: number;
  unverified: number;
  brokenSteps: { flow: Flow; step: FlowStep }[];
}

export function tallyFlows(flows: Flow[]): FlowTally {
  const result: FlowTally = {
    steps: 0,
    ok: 0,
    broken: 0,
    partial: 0,
    unverified: 0,
    brokenSteps: [],
  };
  for (const flow of flows) {
    for (const step of flow.steps) {
      result.steps += 1;
      if (step.status === '能走通') result.ok += 1;
      else if (step.status === '断了') {
        result.broken += 1;
        result.brokenSteps.push({ flow, step });
      } else if (step.status === '半成品') result.partial += 1;
      else result.unverified += 1;
    }
  }
  return result;
}

export function featureState(tally: FlowTally): { label: string; tone: string } {
  if (tally.steps === 0) return { label: t('No flows yet'), tone: 'muted' };
  if (tally.broken > 0) return { label: tr`${tally.broken} step(s) broken`, tone: 'danger' };
  if (tally.ok === tally.steps) return { label: t('All working'), tone: 'done' };
  return { label: tr`${tally.ok}/${tally.steps} steps working`, tone: 'doing' };
}

// 父功能会继承子功能的流程，同一条流程卡可能被算多次；这里按流程编号去重。
function uniqueFlows(related: Feature[], features: Feature[], flows: Flow[]): Flow[] {
  const seen = new Set<string>();
  const out: Flow[] = [];
  related.forEach((feature) => {
    flowsForFeature(feature, features, flows).forEach((flow) => {
      if (seen.has(flow.id)) return;
      seen.add(flow.id);
      out.push(flow);
    });
  });
  return out;
}

export interface VerifyHint {
  label: string;
  tone: 'warn' | 'done';
  detail: string;
}

// 节点上的「完成」说的是这件事记完了，不等于挂的功能验证过。
// 这里把该节点关联功能的流程状态翻出来，给分支图/时间线一个反向提醒。
export function nodeVerifyHint(node: ThreadNode, features: Feature[], flows: Flow[]): VerifyHint | null {
  const ids = node.featureIds ?? [];
  if (ids.length === 0) return null;
  const related = features.filter((feature) => ids.includes(feature.id));
  if (related.length === 0) return null;
  const tally = tallyFlows(uniqueFlows(related, features, flows));
  const { steps, broken, unverified } = tally;
  if (steps === 0) {
    return { label: t('No flows'), tone: 'warn', detail: t('The linked features have no flow cards yet, so there is nothing to verify') };
  }
  if (broken > 0) {
    return { label: tr`${broken} step(s) broken`, tone: 'warn', detail: tr`${broken} step(s) broken in the linked features` };
  }
  if (unverified > 0) {
    return { label: tr`${unverified} step(s) unverified`, tone: 'warn', detail: tr`${unverified} step(s) still unverified in the linked features` };
  }
  return { label: t('All working'), tone: 'done', detail: t('All flows in the linked features are verified') };
}

// 整个项目的验证缺口：给图顶部的提示条用，让人一眼看到「完成」之外还有多少没验证。
export function verifySummary(features: Feature[], flows: Flow[]) {
  let noFlow = 0;
  let unverified = 0;
  let broken = 0;
  features.forEach((feature) => {
    const tally = tallyFlows(flowsForFeature(feature, features, flows));
    if (tally.steps === 0) noFlow += 1;
  });
  const all = tallyFlows(uniqueFlows(features, features, flows));
  unverified = all.unverified;
  broken = all.broken;
  return { noFlow, unverified, broken };
}

// 把验证缺口拼成一句话：数值为 0 的那一段不出现，全是 0 时给一句正面结论。
export function verifyBannerText(summary: { noFlow: number; unverified: number; broken: number }) {
  const parts: string[] = [];
  if (summary.noFlow > 0) parts.push(tr`${summary.noFlow} feature(s) with no flow`);
  if (summary.unverified > 0) parts.push(tr`${summary.unverified} step(s) unverified`);
  if (summary.broken > 0) parts.push(tr`${summary.broken} step(s) broken`);
  if (parts.length === 0) return t('All verification gaps cleared');
  return parts.join(', ');
}
