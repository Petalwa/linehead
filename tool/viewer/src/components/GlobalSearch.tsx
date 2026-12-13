import { t } from '../lib/lang';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Ledger } from '../types';
import {
  buildSearchIndex,
  kindLabel,
  runSearch,
  SEARCH_KINDS,
  type SearchHit,
} from '../lib/global-search';
import type { Selection } from '../lib/selection-context';

// 顶栏统一搜索：一个框搜五类对象，结果按类型分组，点一条跳到对应视图并选中。
// 命中词在结果里标亮，方便一眼看出搜到了哪一段。
function Highlight({ text, query }: { text: string; query: string }) {
  const q = query.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  let found = lower.indexOf(needle);
  while (found >= 0) {
    if (found > cursor) parts.push(text.slice(cursor, found));
    parts.push(<mark key={found} className="search-hit">{text.slice(found, found + q.length)}</mark>);
    cursor = found + q.length;
    found = lower.indexOf(needle, cursor);
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

export default function GlobalSearch({
  ledger,
  onPick,
}: {
  ledger: Ledger | null;
  onPick: (selection: Selection) => void;
}) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const index = useMemo(() => (ledger ? buildSearchIndex(ledger) : []), [ledger]);
  const hits = useMemo(() => runSearch(index, query), [index, query]);

  // 点面板外面收起结果，避免一直挂着遮挡视图。
  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const pick = (selection: Selection) => {
    onPick(selection);
    setOpen(false);
    setQuery('');
  };

  const grouped = SEARCH_KINDS.map((kind) => ({
    kind,
    rows: hits.filter((hit) => hit.kind === kind).slice(0, 8),
  })).filter((group) => group.rows.length > 0);

  return (
    <div className="global-search" ref={boxRef}>
      <div className="global-search-box">
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M10.5 10.5 L14 14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <input
          type="search"
          value={query}
          onChange={(event) => { setQuery(event.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') { setOpen(false); (event.target as HTMLInputElement).blur(); }
            if (event.key === 'Enter' && hits.length) pick(hits[0].selection);
          }}
          placeholder={t("Search all projects: ID, title, or content")}
          aria-label={t("Search all projects")}
        />
        {query ? (
          <button type="button" className="search-clear" onClick={() => { setQuery(''); setOpen(false); }} aria-label={t("Clear search")}>×</button>
        ) : null}
      </div>
      {open && query.trim() ? (
        <div className="global-search-pop" role="listbox">
          {grouped.length === 0 ? (
            <div className="global-search-empty">No matches for "{query.trim()}"</div>
          ) : (
            grouped.map((group) => (
              <div key={group.kind} className="global-search-group">
                <div className="global-search-group-label">
                  {kindLabel(group.kind)} <span className="chip-count">{group.rows.length}</span>
                </div>
                {group.rows.map((hit: SearchHit) => (
                  <button
                    key={`${hit.kind}:${hit.id}`}
                    type="button"
                    className="global-search-row"
                    onClick={() => pick(hit.selection)}
                  >
                    <span className="global-search-id"><Highlight text={hit.id} query={query} /></span>
                    <span className="global-search-title"><Highlight text={hit.title} query={query} /></span>
                    <span className="global-search-detail"><Highlight text={hit.detail} query={query} /></span>
                  </button>
                ))}
                {hits.filter((hit) => hit.kind === group.kind).length > 8 ? (
                  <div className="global-search-more">{hits.filter((hit) => hit.kind === group.kind).length - 8} more of this type — keep typing to narrow down</div>
                ) : null}
              </div>
            ))
          )}
          <div className="global-search-foot">{t("Enter to jump to the first result · Esc to close")}</div>
        </div>
      ) : null}
    </div>
  );
}
