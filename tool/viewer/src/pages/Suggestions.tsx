import { t, tr } from '../lib/lang';
import type { Ledger, Suggestion, SuggestionStatus } from '../types';
import { en } from '../lib/i18n';
import { NodeId, Section, StatusBadge } from '../components/Badges';
import SearchBox from '../components/SearchBox';
import SortControl, { sortBy, type SortOption } from '../components/SortControl';
import FoldList from '../components/FoldList';
import { useAnchorScroll } from '../lib/use-anchor';
import { useListPrefs } from '../lib/list-prefs';
import SuggestionNote from '../components/SuggestionNote';

const STATUSES: SuggestionStatus[] = ['待表态', '已采纳', '默认采用', '搁置', '已拒绝'];
const FOLD_AT = 12;
type SuggestionPrefs = {
  query: string;
  status: '全部' | SuggestionStatus;
  sortField: string;
  sortDir: 'asc' | 'desc';
};
const SUGGESTION_PREFS: SuggestionPrefs = { query: '', status: '全部', sortField: 'id', sortDir: 'asc' };
const byId = (a: Suggestion, b: Suggestion) => a.id.localeCompare(b.id);
const SUGGESTION_SORTS: SortOption<Suggestion>[] = [
  { key: 'id', label: t('ID'), compare: byId },
  { key: 'status', label: t('Status'), compare: (a, b) => a.status.localeCompare(b.status, 'zh-CN') || byId(a, b) },
  { key: 'node', label: t('Evidence event'), compare: (a, b) => a.nodeId - b.nodeId || byId(a, b) },
];

export default function Suggestions({
  ledger,
  highlightId,
  projectKey,
}: {
  ledger: Ledger;
  highlightId?: string | null;
  projectKey?: string | null;
}) {
  useAnchorScroll(highlightId);
  const [prefs, setPrefs] = useListPrefs(projectKey, 'suggestions', SUGGESTION_PREFS);
  const { status, sortField, sortDir } = prefs;
  const query = prefs.query;
  const q = query.trim().toLowerCase();
  const items = sortBy(
    ledger.suggestions
      .filter((item) => status === '全部' || item.status === status)
      .filter((item) => !q || [item.id, item.claim, item.status, item.rejectionReason ?? '', ...Object.values(item.fourQuestions ?? {})].join(' ').toLowerCase().includes(q)),
    SUGGESTION_SORTS, sortField, sortDir,
  );
  const setSort = (field: string, dir: 'asc' | 'desc') => setPrefs({ sortField: field, sortDir: dir });

  const count = (value: SuggestionStatus) => ledger.suggestions.filter((item) => item.status === value).length;

  return (
    <Section title={t("Suggestions")} hint={tr`${ledger.suggestions.length} suggestions`}>
      <div className="filter-bar">
        <SearchBox
          value={query}
          onChange={(value) => setPrefs({ query: value })}
          placeholder={t("Search suggestion ID or content")}
          result={q ? tr`${items.length} match(es)` : undefined}
        />
        <SortControl options={SUGGESTION_SORTS} field={sortField} dir={sortDir} onChange={setSort} />
      </div>
      <div className="status-chips">
        <button className={status === '全部' ? 'chip-active' : ''} onClick={() => setPrefs({ status: '全部' })}>
          {t("All")} <span className="chip-count">{ledger.suggestions.length}</span>
        </button>
        {STATUSES.map((item) => (
          <button
            key={item}
            className={`${status === item ? 'chip-active' : ''} ${item === '默认采用' ? 'chip-default' : ''}`}
            onClick={() => setPrefs({ status: item })}
          >
            {en(item)} <span className="chip-count">{count(item)}</span>
          </button>
        ))}
      </div>

      <SuggestionNote projectKey={projectKey} />

      {items.length === 0 ? <p className="muted">{t("No suggestions with this status.")}</p> : null}

      <FoldList
        className="card-grid"
        items={items}
        keyOf={(item) => item.id}
        threshold={FOLD_AT}
        renderItem={(item) => (
          <article
            data-anchor={item.id}
            className={`card ${item.status === '默认采用' ? 'card-default' : ''} ${
              item.status === '已采纳' ? 'card-adopted' : ''
            } ${highlightId === item.id ? 'card-anchor' : ''}`}
          >
            <header className="card-head">
              <span className="card-id">{item.id}</span>
              <StatusBadge status={item.status} />
              <span className="muted small">{t("on")} <NodeId id={item.nodeId} /></span>
            </header>
            <p className="card-claim">{item.claim}</p>
            {item.status === '默认采用' ? (
              <div className="warn-note">{t("Not explicitly approved by user")}</div>
            ) : null}
            {item.status === '已拒绝' ? (
              <div className="reject-note">{t('Rejection reason')}: {item.rejectionReason}</div>
            ) : null}
          </article>
        )}
      />
    </Section>
  );
}
