import { t, tr } from '../lib/lang';
import { useContext } from 'react';
import type { Ledger } from '../types';
import { SelectionContext } from '../lib/selection-context';
import { resolveDetail, TAB_OF } from '../lib/detail';
import { StatusBadge } from './Badges';
import CopyToAI from './CopyToAI';
import DirectRelations from './DirectRelations';

// tab key 显示成可读的页名
const TAB_NAME: Record<string, string> = {
  timeline: t('Timeline'), features: t('Features'), flows: t('Flows'), cards: t('Decision cards'), suggestions: t('Suggestions'),
};

// 检查器：跟着全局选中态走，选中对象的好处始终在右侧，不跳页。
// 内容按「人关心什么」组织：它是什么、走到哪、跟谁有关、怎么问 AI。
// 详情解析复用 detail.ts，地图浮层旁的小卡用同一份，避免两处显示不一致。

export default function Inspector({
  ledger,
  onNavigate,
  onClose,
}: {
  ledger: Ledger;
  onNavigate: (tab: string, id?: string) => void;
  onClose: () => void;
}) {
  const { selection } = useContext(SelectionContext);
  const resolved = resolveDetail(ledger, selection);

  return (
    <aside className="drawer-pane" aria-label={t("Inspector")}>
      <div className="drawer-head">
        <span>{t("Inspector")}</span>
        <button type="button" className="drawer-close" onClick={onClose} title={t("Collapse inspector")} aria-label={t("Collapse inspector")}>
          ×
        </button>
      </div>
      {resolved ? (
        <div className="inspector-body">
          <div className="inspector-kind">{resolved.kindLabel}</div>
          <h3 className="inspector-title">{resolved.title}</h3>
          {resolved.status ? <StatusBadge status={resolved.status} /> : null}
          {/* 关系前置：用户来检查器First想知道「它跟谁有关」，证据 / 时间 / 文件收进下方折叠区。 */}
          {selection ? <DirectRelations ledger={ledger} target={selection} /> : null}
          {resolved.fields.some((field) => !field.fold) ? (
            <dl className="inspector-fields">
              {resolved.fields.filter((field) => !field.fold).map((field) => (
                <div key={field.label} className="inspector-field">
                  <dt>{field.label}</dt>
                  <dd>{field.value}</dd>
                </div>
              ))}
            </dl>
          ) : null}
          {resolved.fields.some((field) => field.fold) ? (
            <details className="inspector-fold">
              <summary className="muted">{t("Raw record · time and evidence (click to expand)")}</summary>
              <dl className="inspector-fields">
                {resolved.fields.filter((field) => field.fold).map((field) => (
                  <div key={field.label} className="inspector-field">
                    <dt>{field.label}</dt>
                    <dd>{field.value}</dd>
                  </div>
                ))}
              </dl>
            </details>
          ) : null}
          {selection ? (
            <button
              type="button"
              className="inspector-goto"
              onClick={() => onNavigate(TAB_OF[selection.kind], String(selection.id))}
            >
              {tr`View it all on the ${TAB_NAME[TAB_OF[selection.kind]] ?? TAB_OF[selection.kind]} page →`}
            </button>
          ) : null}
          {resolved.copy ? (
            <div className="inspector-copy">
              <CopyToAI target={resolved.copy} />
              <span className="muted small">{t("Copy for AI")}</span>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="inspector-empty">
          <p className="muted small">{t("Click an item on the left or an ID on a page to see its details and relations here.")}</p>
        </div>
      )}
    </aside>
  );
}
