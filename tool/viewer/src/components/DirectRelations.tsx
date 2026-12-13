import { t } from '../lib/lang';
// 直接关系列表：地图详情浮层与右侧检查器共用同一份呈现。
// 按类型分组；组内超过 LIMIT 条才折起来；每条的中文解释默认隐藏，用开关统一打开。
import { useContext, useState } from 'react';
import type { Ledger } from '../types';
import { SelectionContext, sameSelection, type Selection } from '../lib/selection-context';
import { relationsOf, groupRelations, type RelationGroup } from '../lib/relations';
import { groupEn } from '../lib/i18n';

const LIMIT = 8;

export default function DirectRelations({
  ledger,
  target,
  onPick,
  title = t('Direct relations'),
}: {
  ledger: Ledger;
  target: Selection | null;
  onPick?: (next: Selection) => void;
  title?: string;
}) {
  const { selection, select } = useContext(SelectionContext);
  const [showDetail, setShowDetail] = useState(false);
  const [expanded, setExpanded] = useState<Set<RelationGroup>>(() => new Set());
  const items = relationsOf(ledger, target);
  const groups = groupRelations(items);

  if (groups.length === 0) {
    return <p className="muted small relations-empty">{t("No direct relations are recorded in the ledger.")}</p>;
  }

  const toggleGroup = (group: RelationGroup) => {
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  const pick = (next: Selection) => {
    select(next);
    onPick?.(next);
  };

  return (
    <div className="direct-relations">
      <div className="relations-head">
        <strong className="small">{title} · {items.length}</strong>
        <button
          type="button"
          className={`relations-detail-toggle ${showDetail ? 'is-active' : ''}`}
          onClick={() => setShowDetail((value) => !value)}
          title={t("Show a one-line explanation for each relation")}
        >
          {showDetail ? t('Hide details') : t('Show details')}
        </button>
      </div>
      {groups.map(({ group, items: groupItems }) => {
        const isOpen = expanded.has(group);
        const visible = isOpen ? groupItems : groupItems.slice(0, LIMIT);
        const rest = groupItems.length - visible.length;
        return (
          <div className="relations-group" key={group}>
            <div className="relations-group-label muted">{groupEn(group)} · {groupItems.length}</div>
            <div className="relations-list">
              {visible.map((item) => (
                <button
                  type="button"
                  key={item.key}
                  className={`relation-item ${sameSelection(selection, item.selection) ? 'is-current' : ''}`}
                  onClick={() => pick(item.selection)}
                >
                  <span className="relation-label">{item.label}</span>
                  {showDetail ? <span className="relation-detail muted">{item.detail}</span> : null}
                </button>
              ))}
              {rest > 0 ? (
                <button type="button" className="relations-more" onClick={() => toggleGroup(group)}>
                  {rest} more, expand
                </button>
              ) : null}
              {isOpen && groupItems.length > LIMIT ? (
                <button type="button" className="relations-more" onClick={() => toggleGroup(group)}>
                  {t("Collapse")}
                </button>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
