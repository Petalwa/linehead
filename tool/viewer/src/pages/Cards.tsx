import { t, tr } from '../lib/lang';
import type { Decision, Ledger } from '../types';
import { en } from '../lib/i18n';
import { NodeId, Section, StatusBadge } from '../components/Badges';
import SearchBox from '../components/SearchBox';
import SortControl, { sortBy, type SortOption } from '../components/SortControl';
import FoldList from '../components/FoldList';
import { useAnchorScroll } from '../lib/use-anchor';
import { useListPrefs } from '../lib/list-prefs';

// 卡片页只管决定卡；建议卡在「建议库」页单独管理（含四问与口径提示），两页不再重复。
const DECISION_STATUS = ['待定', '已定', '已被取代'];
const FOLD_AT = 12;

type CardPrefs = {
  query: string;
  status: string;
  sortField: string;
  sortDir: 'asc' | 'desc';
};
const CARD_PREFS: CardPrefs = { query: '', status: '全部', sortField: 'id', sortDir: 'asc' };
const byId = (a: Decision, b: Decision) => a.id.localeCompare(b.id);
const CARD_SORTS: SortOption<Decision>[] = [
  { key: 'id', label: t('ID'), compare: byId },
  { key: 'status', label: t('Status'), compare: (a, b) => a.status.localeCompare(b.status, 'zh-CN') || byId(a, b) },
  { key: 'node', label: t('Evidence event'), compare: (a, b) => a.nodeId - b.nodeId || byId(a, b) },
];

function DecisionCard({ card, highlight }: { card: Decision; highlight?: boolean }) {
  return (
    <article data-anchor={card.id} className={`card ${card.status === '已被取代' ? 'card-muted' : ''} ${highlight ? 'card-anchor' : ''}`}>
      <header className="card-head">
        <span className="card-id">{card.id}</span>
        <StatusBadge status={card.status} />
        <span className="muted small">{t("Evidence")} <NodeId id={card.nodeId} /></span>
      </header>
      <dl className="card-fields">
        <dt>{t("Wanted")}</dt>
        <dd>{card.want}</dd>
        <dt>{t("Chose")}</dt>
        <dd className="strong">{card.chose}</dd>
        <dt>{t("Rejected")}</dt>
        <dd>{card.rejected}</dd>
        <dt>{t("Restart condition")}</dt>
        <dd>{card.restartCondition}</dd>
      </dl>
      {card.supersededBy ? (
        <div className="card-foot muted small">{tr`Superseded by ${card.supersededBy}`}</div>
      ) : null}
    </article>
  );
}

export default function Cards({
  ledger,
  highlightId,
  projectKey,
}: {
  ledger: Ledger;
  highlightId?: string | null;
  projectKey?: string | null;
}) {
  useAnchorScroll(highlightId);
  const [prefs, setPrefs] = useListPrefs(projectKey, 'cards', CARD_PREFS);
  const { status, sortField, sortDir } = prefs;
  const query = prefs.query;
  const q = query.trim().toLowerCase();
  const hit = (text: string) => !q || text.toLowerCase().includes(q);
  const setSort = (field: string, dir: 'asc' | 'desc') => setPrefs({ sortField: field, sortDir: dir });

  const decisions = sortBy(
    ledger.decisions
      .filter((card) => status === '全部' || card.status === status)
      .filter((card) => hit([card.id, card.want, card.chose, card.rejected, card.restartCondition].join(' '))),
    CARD_SORTS, sortField, sortDir,
  );

  return (
    <Section title={t("Decision cards")} hint={tr`${decisions.length} decisions`}>
      <div className="filter-bar">
        <SearchBox
          value={query}
          onChange={(value) => setPrefs({ query: value })}
          placeholder={t("Search decision ID or content")}
          result={q ? tr`${decisions.length} match(es)` : undefined}
        />
        <SortControl options={CARD_SORTS} field={sortField} dir={sortDir} onChange={setSort} />
        <label className="select-label">{t("Status")}<select value={status} onChange={(event) => setPrefs({ status: event.target.value })}>
            <option value="全部">{t("All")}</option>
            {DECISION_STATUS.map((item) => (
              <option key={item} value={item}>
                {en(item)}
              </option>
            ))}
          </select>
        </label>
      </div>

      <p className="muted small">{t("Suggestions are managed separately on the Suggestions page.")}</p>

      {decisions.length === 0 ? (
        <p className="muted">{t("No cards match these filters.")}</p>
      ) : null}

      <FoldList
        className="card-grid"
        items={decisions}
        keyOf={(card) => card.id}
        threshold={FOLD_AT}
        renderItem={(card) => <DecisionCard card={card} highlight={highlightId === card.id} />}
      />
    </Section>
  );
}
