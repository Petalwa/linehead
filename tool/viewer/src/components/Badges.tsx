import { tr } from '../lib/lang';
import { useContext, type ReactNode } from 'react';
import { LedgerContext } from '../lib/ledger-context';
import { SelectionContext, sameSelection } from '../lib/selection-context';
import { en } from '../lib/i18n';

const STATUS_CLASS: Record<string, string> = {
  完成: 'badge-done',
  进行中: 'badge-doing',
  放弃: 'badge-dropped',
  待定: 'badge-open',
  已定: 'badge-done',
  已被取代: 'badge-muted',
  待表态: 'badge-open',
  已采纳: 'badge-done',
  默认采用: 'badge-default',
  搁置: 'badge-parked',
  已拒绝: 'badge-rejected',
  能走通: 'badge-done',
  断了: 'badge-rejected',
  半成品: 'badge-doing',
  未验证: 'badge-muted',
};

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${STATUS_CLASS[status] ?? 'badge-muted'}`}>{en(status)}</span>;
}

// 编号 = 编号 + 标题 + 可点选中（D-17 的新口径）。标题从账本查，点一下在右侧检查器看详情，不跳页。
// 用 span + 键盘事件，避免嵌在 button 里出现「按钮套按钮」的非法结构。
// showTitle=false 用于旁边已经单独显示标题的地方，避免同一句话重复两遍；
// 不管显不显示，悬停提示里都带标题，裸编号不会看不懂。
export function NodeId({
  id,
  size = 'normal',
  showTitle = true,
}: {
  id: number | string;
  size?: 'normal' | 'large';
  showTitle?: boolean;
}) {
  const ledger = useContext(LedgerContext);
  const { selection, select } = useContext(SelectionContext);
  const node = ledger?.nodes.find((item) => item.id === Number(id));
  const title = node?.title;
  const target = { kind: 'node' as const, id: String(id) };
  const isCurrent = sameSelection(selection, target);
  const pick = () => select(target);
  return (
    <span
      className={`node-id node-id-${size} node-id-link ${isCurrent ? 'is-selected' : ''}`}
      role="button"
      tabIndex={0}
      title={title ? tr`#${id} ${title} · click to view details on the right` : tr`#${id} · click to view details on the right`}
      onClick={(event) => {
        event.stopPropagation();
        pick();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          pick();
        }
      }}
    >
      #{id}
      {showTitle && title ? <span className="node-id-title"> {title}</span> : null}
    </span>
  );
}

export function Section({
  title,
  hint,
  className,
  children,
}: {
  title: string;
  hint?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={`section ${className ?? ''}`.trim()}>
      <div className="section-head">
        <h2>{title}</h2>
        {hint ? <span className="section-hint">{hint}</span> : null}
      </div>
      {children}
    </section>
  );
}
