import { t, tr } from '../lib/lang';
// 浮层旁的详情小卡：点地图关系里的建议/决定/流程（地图上无卡片）时弹出。
// 复用检查器的详情解析，显示字段、状态、复制给 AI；节点/功能字段里的原始记录默认折起。
import type { Ledger } from '../types';
import type { Selection } from '../lib/selection-context';
import { resolveDetail } from '../lib/detail';
import { StatusBadge } from './Badges';
import CopyToAI from './CopyToAI';

export default function ObjectPopup({
  ledger,
  target,
  onClose,
}: {
  ledger: Ledger;
  target: Selection;
  onClose: () => void;
}) {
  const resolved = resolveDetail(ledger, target);
  if (!resolved) return null;
  const plain = resolved.fields.filter((field) => !field.fold);
  const folded = resolved.fields.filter((field) => field.fold);

  return (
    <div className="map-object-popup" role="dialog" aria-label={tr`${resolved.kindLabel} details`}>
      <div className="map-object-popup-head">
        <span className="muted small">{resolved.kindLabel}</span>
        <button type="button" onClick={onClose} title={t("Close details")} aria-label={t("Close details")}>×</button>
      </div>
      <h4 className="map-object-popup-title">{resolved.title}</h4>
      {resolved.status ? <StatusBadge status={resolved.status} /> : null}
      {plain.length ? (
        <dl className="inspector-fields">
          {plain.map((field) => (
            <div key={field.label} className="inspector-field">
              <dt>{field.label}</dt>
              <dd>{field.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {folded.length ? (
        <details className="inspector-fold">
          <summary className="muted">{t("Raw record · time and evidence (click to expand)")}</summary>
          <dl className="inspector-fields">
            {folded.map((field) => (
              <div key={field.label} className="inspector-field">
                <dt>{field.label}</dt>
                <dd>{field.value}</dd>
              </div>
            ))}
          </dl>
        </details>
      ) : null}
      {resolved.copy ? (
        <div className="inspector-copy">
          <CopyToAI target={resolved.copy} />
          <span className="muted small">{t("Copy for AI")}</span>
        </div>
      ) : null}
    </div>
  );
}
