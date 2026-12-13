import { t, tr } from './lang';
import type { Ledger } from '../types';
import type { Selection, SelectionKind } from './selection-context';
import { en } from './i18n';

// 跨页全局搜索：把五类对象摊平成一条条可检索记录，顶栏一个框搜全部。
// 每类给「编号 + 标题 + 正文」，命中哪一类就跳到对应页并选中。
export interface SearchHit {
  selection: Selection;
  kind: SelectionKind;
  id: string;
  title: string;
  detail: string;
}

const KIND_LABEL: Record<SelectionKind, string> = {
  node: t('Event'),
  feature: t('Feature'),
  flow: t('Flow'),
  decision: t('Decision'),
  suggestion: t('Suggestion'),
};
export const kindLabel = (kind: SelectionKind) => KIND_LABEL[kind];

export const SEARCH_KINDS: SelectionKind[] = ['node', 'feature', 'flow', 'decision', 'suggestion'];

export function buildSearchIndex(ledger: Ledger): SearchHit[] {
  const hits: SearchHit[] = [];
  ledger.nodes.forEach((node) => {
    hits.push({
      selection: { kind: 'node', id: String(node.id) },
      kind: 'node',
      id: `#${node.id}`,
      title: node.title,
      detail: `${en(node.type)} · ${en(node.status)} · ${en(node.granularity)}`,
    });
  });
  ledger.features.forEach((feature) => {
    hits.push({
      selection: { kind: 'feature', id: feature.id },
      kind: 'feature',
      id: feature.id,
      title: feature.name,
      detail: feature.note ?? t('Feature'),
    });
  });
  ledger.flows.forEach((flow) => {
    hits.push({
      selection: { kind: 'flow', id: flow.id },
      kind: 'flow',
      id: flow.id,
      title: flow.name,
      detail: tr`${flow.steps.length} steps · ${flow.steps.map((step) => step.text).join(' / ')}`,
    });
  });
  ledger.decisions.forEach((decision) => {
    hits.push({
      selection: { kind: 'decision', id: decision.id },
      kind: 'decision',
      id: decision.id,
      title: decision.chose || decision.want,
      detail: [decision.want, decision.rejected, decision.restartCondition].filter(Boolean).join(' · '),
    });
  });
  ledger.suggestions.forEach((suggestion) => {
    hits.push({
      selection: { kind: 'suggestion', id: suggestion.id },
      kind: 'suggestion',
      id: suggestion.id,
      title: suggestion.claim,
      detail: [en(suggestion.status), suggestion.rejectionReason].filter(Boolean).join(' · '),
    });
  });
  return hits;
}

export function runSearch(index: SearchHit[], query: string): SearchHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return index.filter((hit) =>
    `${hit.id} ${hit.title} ${hit.detail} ${kindLabel(hit.kind)}`.toLowerCase().includes(q),
  );
}
