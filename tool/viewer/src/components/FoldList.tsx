import { Fragment, useState, type ReactNode } from 'react';

// 通用「折叠后半截」：列表超过阈值时先显示前 N 条，其余收起，点「展开全部」再看。
// 不分页、不翻页，一次看全，避免长列表把人淹没；条数少时折叠按钮完全不出现。
export default function FoldList<T>({
  items,
  keyOf,
  renderItem,
  threshold = 12,
  className,
}: {
  items: T[];
  keyOf: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  threshold?: number;
  className?: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const folded = items.length > threshold && !expanded;
  const shown = folded ? items.slice(0, threshold) : items;
  const rest = items.length - threshold;
  return (
    <div className={className}>
      {shown.map((item) => <Fragment key={keyOf(item)}>{renderItem(item)}</Fragment>)}
      {folded && rest > 0 ? (
        <button type="button" className="fold-more" onClick={() => setExpanded(true)}>
          Show all · {rest} more
        </button>
      ) : null}
      {!folded && items.length > threshold ? (
        <button type="button" className="fold-more" onClick={() => setExpanded(false)}>
          Collapse · show first {threshold} only
        </button>
      ) : null}
    </div>
  );
}
