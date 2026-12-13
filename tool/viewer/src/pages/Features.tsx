import { t, tr } from '../lib/lang';
import type { Feature, Flow, Ledger, ThreadNode } from '../types';
import { NodeId, Section, StatusBadge } from '../components/Badges';
import CopyToAI from '../components/CopyToAI';
import SearchBox from '../components/SearchBox';
import SortControl, { sortBy, type SortOption } from '../components/SortControl';
import FoldList from '../components/FoldList';
import { useListPrefs } from '../lib/list-prefs';
import {
  childFeatures,
  featureChain,
  featureState,
  flowsForFeature,
  tallyFlows,
} from '../lib/features';

function featureMeta(feature: Feature, ledger: Ledger) {
  const flows = flowsForFeature(feature, ledger.features, ledger.flows);
  const tally = tallyFlows(flows);
  const state = featureState(tally);
  return { flows, tally, state };
}

// 取父功能名，给「复制给 AI」的指令补一句「挂在谁下面」。
// 搜到子功能时，父功能也要留住，否则树会断；命中项或任一后代命中就显示。
function featureVisible(feature: Feature, features: Feature[], q: string): boolean {
  if (!q) return true;
  if ([feature.id, feature.name, feature.note ?? ''].join(' ').toLowerCase().includes(q)) return true;
  return childFeatures(features, feature.id).some((child) => featureVisible(child, features, q));
}

function chainName(ledger: Ledger, feature: Feature): string | undefined {
  const chain = featureChain(ledger.features, feature.id);
  return chain.length > 1 ? chain[chain.length - 2].name : undefined;
}

const byId = (a: Feature, b: Feature) => a.id.localeCompare(b.id);
const FEATURE_SORTS: SortOption<Feature>[] = [
  { key: 'id', label: t('ID'), compare: byId },
  { key: 'name', label: t('Name'), compare: (a, b) => a.name.localeCompare(b.name, 'zh-CN') || byId(a, b) },
  { key: 'since', label: t('Starting event'), compare: (a, b) => a.sinceNode - b.sinceNode || byId(a, b) },
];
type FeaturePrefs = { query: string; sortField: string; sortDir: 'asc' | 'desc' };
const FEATURE_PREFS: FeaturePrefs = { query: '', sortField: 'id', sortDir: 'asc' };

function FeatureRow({
  feature,
  ledger,
  depth,
  q,
  onSelect,
}: {
  feature: Feature;
  ledger: Ledger;
  depth: number;
  q: string;
  onSelect: (id: string) => void;
}) {
  const { flows, tally, state } = featureMeta(feature, ledger);
  // 功能树最多三层：顶层 depth=0 展开子层，子层 depth=1 再展开一层，depth=2 不再往下。
  const children = depth < 2
    ? childFeatures(ledger.features, feature.id).filter((child) => featureVisible(child, ledger.features, q))
    : [];
  return (
    <>
      <button
        className="feature-row"
        style={{ paddingLeft: 16 + depth * 28 }}
        onClick={() => onSelect(feature.id)}
      >
        <span className="card-id">{feature.id}</span>
        <span className="feature-name">{feature.name}</span>
        <span className={`feature-state feature-state-${state.tone}`}>{state.label}</span>
        <span className="muted small">
          {tally.steps > 0 ? `${tally.ok}/${tally.steps} ${t('steps')} · ` : ''}
          {t('since')} <NodeId id={feature.sinceNode} showTitle={false} />
        </span>
        <span className="muted small feature-flow-names" title={flows.map((flow) => `${flow.id} ${flow.name}`).join(', ')}>
          {flows.length
            ? `${flows.slice(0, 2).map((flow) => flow.name).join(' / ')}${flows.length > 2 ? ` +${flows.length - 2} ${t('more')}` : ''}`
            : t('No flows yet')}
        </span>
        <CopyToAI
          target={{
            kind: 'feature',
            id: feature.id,
            name: feature.name,
            parentName: chainName(ledger, feature),
            sinceNode: feature.sinceNode,
            state: state.label,
          }}
        />
        <span className="feature-open">›</span>
      </button>
      {children.map((child) => (
        <FeatureRow key={child.id} feature={child} ledger={ledger} depth={depth + 1} q={q} onSelect={onSelect} />
      ))}
    </>
  );
}

function StepList({ flows, ledger }: { flows: Flow[]; ledger: Ledger }) {
  if (flows.length === 0) {
    return <p className="muted">{t("No usage flows are recorded for this feature yet.")}</p>;
  }
  return (
    <div className="feature-flows">
      {flows.map((flow) => {
        const owner =
          flow.featureId && flow.featureId !== undefined
            ? ledger.features.find((feature) => feature.id === flow.featureId)
            : undefined;
        return (
          <div key={flow.id} className="feature-flow">
            <div className="feature-flow-head">
              <span className="flow-name">{flow.name}</span>
              <span className="muted small mono">{flow.id}</span>
              {owner ? <span className="chip">{owner.name}</span> : null}
            </div>
            <ol className="step-list">
              {flow.steps.map((step) => (
                <li key={step.id} className={step.status === '断了' ? 'step-broken' : ''}>
                  <span className="step-index">{step.id}</span>
                  <StatusBadge status={step.status} />
                  <span className="step-text">{step.text}</span>
                  <span className="muted small mono">as of #{step.asOfNode}</span>
                  {step.status === '断了' ? (
                    <CopyToAI
                      target={{
                        kind: 'break',
                        flowId: flow.id,
                        flowName: flow.name,
                        stepId: step.id,
                        stepText: step.text,
                        asOfNode: step.asOfNode,
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        );
      })}
    </div>
  );
}

function FeatureDetail({
  feature,
  ledger,
  onSelect,
  onBack,
  onNavigate,
}: {
  feature: Feature;
  ledger: Ledger;
  onSelect: (id: string) => void;
  onBack: () => void;
  onNavigate: (tab: string, id?: string) => void;
}) {
  const { flows, state } = featureMeta(feature, ledger);
  const chain = featureChain(ledger.features, feature.id);
  const source = ledger.nodes.find((node) => node.id === feature.sinceNode);
  const children = childFeatures(ledger.features, feature.id);
  const events: ThreadNode[] = ledger.nodes
    .filter((node) => node.featureIds?.includes(feature.id))
    .sort((a, b) => new Date(b.time).getTime() - new Date(a.time).getTime() || b.id - a.id);

  const eventIds = new Set(events.map((node) => node.id));
  const linkedDecisions = ledger.decisions.filter((item) => eventIds.has(item.nodeId));
  const linkedSuggestions = ledger.suggestions.filter((item) => eventIds.has(item.nodeId));
  const files = [
    ...new Set([
      ...events.flatMap((node) => node.provenance.files ?? []),
      ...flows.flatMap((flow) => flow.steps.flatMap((step) => step.evidence?.files ?? [])),
    ]),
  ];
  const parentName = chain.length > 1 ? chain[chain.length - 2].name : t('Top-level feature');
  // 决定按它所挂事件的时间倒序排（events 已排好），最近定的在最前；不再只取前三条。
  const sortedDecisions = events.flatMap((node) =>
    linkedDecisions.filter((item) => item.nodeId === node.id),
  );

  return (
    <div className="feature-detail">
      <button className="back-link" onClick={onBack}>{t("← All features")}</button>

      <div className="feature-crumb">
        {chain.map((item, index) => (
          <span key={item.id}>
            {index > 0 ? <span className="crumb-sep">/</span> : null}
            <button
              className={`crumb ${item.id === feature.id ? 'crumb-current' : ''}`}
              onClick={() => onSelect(item.id)}
            >
              {item.name}
            </button>
          </span>
        ))}
      </div>

      <div className="feature-title-row">
        <h2>{feature.name}</h2>
        <span className="card-id">{feature.id}</span>
        <span className={`feature-state feature-state-${state.tone}`}>{state.label}</span>
        <CopyToAI
          target={{
            kind: 'feature',
            id: feature.id,
            name: feature.name,
            parentName: parentName,
            sinceNode: feature.sinceNode,
            state: state.label,
          }}
        />
      </div>

      <div className="feature-origin">
        <span className="muted small">{t("Origin")}</span>
        <span>
          {t("Available since")} <NodeId id={feature.sinceNode} showTitle={false} />
          {source ? <span className="feature-origin-title"> "{source.title}"</span> : null}
        </span>
      </div>
      {feature.note ? <p className="muted feature-note">{feature.note}</p> : null}

      <div className="line-summary">
        <span className="muted small line-label">{t("This line")}</span>
        <span className="chip">{tr`Parent: ${parentName}`}</span>
        <span className="chip">{tr`${flows.length} flows`}</span>
        {events.length > 0 ? <span className="chip">{tr`${events.length} events`}</span> : null}
        {linkedDecisions.length > 0 ? <span className="chip">{tr`${linkedDecisions.length} decisions`}</span> : null}
        {linkedSuggestions.length > 0 ? <span className="chip">{tr`${linkedSuggestions.length} suggestions`}</span> : null}
        {files.length ? (
          <span className="chip" title={files.join(', ')}>
            {tr`${files.length} files`}
          </span>
        ) : null}
      </div>
      {sortedDecisions.length || linkedSuggestions.length ? (
        <div className="feature-section">
          <h3>{t("Why it's done this way · related decisions and suggestions")}</h3>
          {sortedDecisions.length ? (
            <div className="feature-decisions">
              {sortedDecisions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="feature-decision-card"
                  onClick={() => onNavigate('cards', item.id)}
                  title="Open this decision on the Cards page"
                >
                  <span className="feature-decision-head">
                    <span className="card-id">{item.id}</span>
                    <StatusBadge status={item.status} />
                    <span className="muted small">{t("Evidence")} <NodeId id={item.nodeId} showTitle={false} /></span>
                    <span className="feature-decision-go">{t("View card ›")}</span>
                  </span>
                  <dl className="card-fields">
                    <dt>{t("Wanted")}</dt><dd>{item.want}</dd>
                    <dt>{t("Chose")}</dt><dd className="strong">{item.chose}</dd>
                    <dt>{t("Rejected")}</dt><dd>{item.rejected}</dd>
                    <dt>{t("Restart condition")}</dt><dd>{item.restartCondition}</dd>
                  </dl>
                </button>
              ))}
            </div>
          ) : null}
          {linkedSuggestions.length ? (
            <div className="feature-suggestions">
              {linkedSuggestions.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="feature-suggestion-row"
                  onClick={() => onNavigate('suggestions', item.id)}
                  title="Open this suggestion on the Suggestions page"
                >
                  <span className="card-id">{item.id}</span>
                  <StatusBadge status={item.status} />
                  <span className="feature-suggestion-claim">{item.claim}</span>
                  <span className="feature-decision-go">{t("View card ›")}</span>
                </button>
              ))}
            </div>
          ) : null}
          <p className="muted small feature-decision-hint">{t("Click any card to see the full content on the Cards page.")}</p>
        </div>
      ) : null}

      {children.length ? (
        <div className="feature-children">
          <div className="muted small">{t("Contains")}</div>
          <div className="feature-children-list">
            {children.map((child) => {
              const meta = featureMeta(child, ledger);
              return (
                <button key={child.id} className="feature-child" onClick={() => onSelect(child.id)}>
                  <span>{child.name}</span>
                  <span className={`feature-state feature-state-${meta.state.tone}`}>{meta.state.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="feature-section">
        <h3>{t("How it's used")}</h3>
        <StepList flows={flows} ledger={ledger} />
      </div>

      <div className="feature-section">
        <h3>{t("Events that touched it")}</h3>
        {events.length === 0 ? (
          <p className="muted">{t("No events are linked to this feature yet.")}</p>
        ) : (
          <ul className="feature-events">
            {events.map((node) => (
              <li key={node.id}>
                <NodeId id={node.id} showTitle={false} />
                <StatusBadge status={node.status} />
                <span>{node.title}</span>
                <span className="muted small">{node.time.slice(0, 10)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function Features({
  ledger,
  selectedId,
  onSelect,
  onNavigate,
  projectKey,
}: {
  ledger: Ledger;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onNavigate: (tab: string, id?: string) => void;
  projectKey?: string | null;
}) {
  const features = ledger.features ?? [];
  const [prefs, setPrefs] = useListPrefs(projectKey, 'features', FEATURE_PREFS);
  const { sortField, sortDir } = prefs;
  const query = prefs.query;
  const setSort = (field: string, dir: 'asc' | 'desc') => setPrefs({ sortField: field, sortDir: dir });
  if (features.length === 0) {
    return (
      <Section title={t("Features")} hint={t("No features organized yet")}>
        <p className="muted">
          {t("Older ledgers still work: features are optional, and flows and the timeline display as usual. To organize features, just ask the AI to record one.")}
        </p>
      </Section>
    );
  }

  const selected = selectedId ? features.find((feature) => feature.id === selectedId) : null;
  if (selected) {
    return (
      <FeatureDetail
        feature={selected}
        ledger={ledger}
        onSelect={(id) => onSelect(id)}
        onBack={() => onSelect(null)}
        onNavigate={onNavigate}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const tops = sortBy(
    childFeatures(features, null).filter((feature) => featureVisible(feature, features, q)),
    FEATURE_SORTS, sortField, sortDir,
  );
  return (
    <Section title={t("Features")} hint={`${tops.length}/${features.length} · ${t(q ? 'search matches' : 'including sub-levels')}`}>
      <div className="filter-bar">
        <SearchBox
          value={query}
          onChange={(value) => setPrefs({ query: value })}
          placeholder={t("Search feature ID or name")}
          result={q ? tr`${tops.length} top-level match(es)` : undefined}
        />
        <SortControl options={FEATURE_SORTS} field={sortField} dir={sortDir} onChange={setSort} />
      </div>
      <p className="muted section-intro">{t("Click a feature to see which event it started from, its parent, and which step doesn't work.")}</p>
      <FoldList
        className="feature-list"
        items={tops}
        keyOf={(feature) => feature.id}
        threshold={12}
        renderItem={(feature) => (
          <FeatureRow
            feature={feature}
            ledger={ledger}
            depth={0}
            q={q}
            onSelect={(id) => onSelect(id)}
          />
        )}
      />
      {tops.length === 0 ? <p className="muted">{t("No matching features.")}</p> : null}
    </Section>
  );
}
