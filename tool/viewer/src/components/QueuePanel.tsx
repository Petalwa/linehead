import { t, tr } from '../lib/lang';
import { useContext, useMemo, useState } from 'react';
import type { Ledger } from '../types';
import { SelectionContext, sameSelection, type Selection } from '../lib/selection-context';
import { StatusBadge } from './Badges';
import SearchBox from './SearchBox';
import { en } from '../lib/i18n';

// 队列抽屉：当前视图的条目列表。点条目更新选中态、主视图跳到对应视图并定位、检查器显示详情。

type QueueItem = {
  key: string;
  label: string;
  title: string;
  detail?: string;
  status?: string;
  selection: Selection;
};

const QUEUE_TITLE: Record<string, string> = {
  overview: t('Recent activity'),
  features: t('Features'),
  timeline: t('Events'),
  branches: t('Events'),
  map: t('Events'),
  cards: t('Decision cards'),
  suggestions: t('Suggestions'),
  flows: t('Flows'),
  manual: t('Contents'),
};

const QUEUE_HINT: Record<string, string> = {
  overview: t('Recently recorded events — click one to see where it sits on the timeline'),
  features: t('Click one to see its story on the Features page'),
};

function buildItems(ledger: Ledger, tab: string): QueueItem[] {
  // 首页列最近节点（和功能页的「功能」、主视图的「项目功能」区分开）。
  if (tab === 'overview') {
    return (ledger.nodes ?? [])
      .slice()
      .sort((a, b) => b.id - a.id)
      .slice(0, 12)
      .map((node) => ({
        key: `node-${node.id}`,
        label: `#${node.id}`,
        title: node.title,
        detail: node.time.slice(0, 10),
        status: node.status,
        selection: { kind: 'node' as const, id: String(node.id) },
      }));
  }
  if (tab === 'features') {
    return (ledger.features ?? [])
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((feature) => ({
        key: `feature-${feature.id}`,
        label: feature.id,
        title: feature.name,
        detail: tr`since #${feature.sinceNode}`,
        selection: { kind: 'feature' as const, id: feature.id },
      }));
  }
  if (tab === 'timeline' || tab === 'branches' || tab === 'map') {
    return (ledger.nodes ?? [])
      .slice()
      .sort((a, b) => a.id - b.id)
      .map((node) => ({
        key: `node-${node.id}`,
        label: `#${node.id}`,
        title: node.title,
        detail: `${en(node.granularity)} · ${en(node.type)}`,
        status: node.status,
        selection: { kind: 'node' as const, id: String(node.id) },
      }));
  }
  if (tab === 'cards') {
    // 卡片页只管决定卡；建议卡归建议库页，避免两页重复。
    return (ledger.decisions ?? [])
      .map((card) => ({
        key: `decision-${card.id}`,
        label: card.id,
        title: card.chose || card.want,
        detail: t('Decision card'),
        status: card.status,
        selection: { kind: 'decision' as const, id: card.id },
      }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }
  if (tab === 'suggestions') {
    return (ledger.suggestions ?? [])
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((card) => ({
        key: `suggestion-${card.id}`,
        label: card.id,
        title: card.claim,
        detail: tr`recorded on #${card.nodeId}`,
        status: card.status,
        selection: { kind: 'suggestion' as const, id: card.id },
      }));
  }
  if (tab === 'flows') {
    return (ledger.flows ?? [])
      .slice()
      .sort((a, b) => a.id.localeCompare(b.id))
      .map((flow) => ({
        key: `flow-${flow.id}`,
        label: flow.id,
        title: flow.name,
        detail: tr`${flow.steps.length} steps`,
        selection: { kind: 'flow' as const, id: flow.id },
      }));
  }
  return [];
}

export default function QueuePanel({
  ledger,
  tab,
  onOpen,
  onClose,
}: {
  ledger: Ledger;
  tab: string;
  onOpen: (selection: Selection) => void;
  onClose: () => void;
}) {
  const { selection } = useContext(SelectionContext);
  const [query, setQuery] = useState('');
  const items = useMemo(() => buildItems(ledger, tab), [ledger, tab]);
  const needle = query.trim().toLowerCase();
  const filtered = needle
    ? items.filter((item) => `${item.label} ${item.title} ${item.detail ?? ''} ${item.status ?? ''}`.toLowerCase().includes(needle))
    : items;

  return (
    <aside className="drawer-pane" aria-label={t("Item queue")}>
      <div className="drawer-head">
        <strong>{QUEUE_TITLE[tab] ?? t('Items')}</strong>
        <span className="muted small">{filtered.length}</span>
        <button type="button" className="drawer-close" onClick={onClose} title={t("Collapse queue")} aria-label={t("Collapse queue")}>×</button>
      </div>
      {QUEUE_HINT[tab] ? <p className="drawer-hint muted small">{QUEUE_HINT[tab]}</p> : null}
      <SearchBox value={query} onChange={setQuery} placeholder={t("Search ID or keyword")} />
      <div className="queue-list">
        {filtered.length ? (
          filtered.map((item) => (
            <button
              type="button"
              key={item.key}
              className={`queue-item ${sameSelection(selection, item.selection) ? 'is-current' : ''}`}
              onClick={() => onOpen(item.selection)}
              title={tr`${item.label} ${item.title} (click to open its view)`}
            >
              <span className="queue-item-label">{item.label}</span>
              <span className="queue-item-main">
                <span className="queue-item-title">{item.title}</span>
                {item.detail ? <span className="queue-item-detail">{item.detail}</span> : null}
              </span>
              {item.status ? <StatusBadge status={item.status} /> : null}
            </button>
          ))
        ) : (
          <p className="muted small queue-empty">
            {items.length ? t('No matching items.') : t('No items to list on this page.')}
          </p>
        )}
      </div>
    </aside>
  );
}
