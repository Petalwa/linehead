import { t, tr } from '../lib/lang';
import { useEffect, useMemo, useState } from 'react';
import type { Decision, Feature, Ledger, Suggestion, ThreadNode } from '../types';
import { en } from '../lib/i18n';
import { NodeId, Section, StatusBadge } from '../components/Badges';
import CopyToAI from '../components/CopyToAI';
import OverviewIntro from '../components/OverviewIntro';
import { childFeatures, featureState, flowsForFeature, tallyFlows } from '../lib/features';

const HANGING = ['默认采用', '待表态', '搁置'];

function readLastSeen(key: string): number | null {
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? Date.parse(raw) : NaN;
    return Number.isFinite(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hangingSuggestions(suggestions: Suggestion[]): Suggestion[] {
  const order: Record<string, number> = { 默认采用: 0, 待表态: 1, 搁置: 2 };
  return suggestions
    .filter((item) => HANGING.includes(item.status))
    .sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.id.localeCompare(b.id));
}

function pendingDecisions(decisions: Decision[]): Decision[] {
  return decisions.filter((item) => item.status === '待定');
}

function FocusCard({ node }: { node: ThreadNode }) {
  return (
    <div className="focus-card">
      <div className="focus-label">{t('Current focus')}</div>
      <div className="focus-main">
        <NodeId id={node.id} size="large" showTitle={false} />
        <span className="focus-title">{node.title}</span>
      </div>
      <div className="focus-meta">
        <StatusBadge status={node.status} />
        <span className="chip">{en(node.granularity)}</span>
        <span className="chip">{en(node.type)}</span>
      </div>
    </div>
  );
}

// 功能健康行（D-53）：走通步数做成一条进度条，比纯文字更容易一眼看出哪个功能卡住。
function FeatureCard({
  feature,
  ledger,
  onOpen,
}: {
  feature: Feature;
  ledger: Ledger;
  onOpen: (id: string) => void;
}) {
  const flows = flowsForFeature(feature, ledger.features, ledger.flows);
  const tally = tallyFlows(flows);
  const state = featureState(tally);
  const firstBreak = tally.brokenSteps[0];
  const pct = tally.steps > 0 ? Math.round((tally.ok / tally.steps) * 100) : 0;
  return (
    <button className="feature-overview-row is-health" onClick={() => onOpen(feature.id)}>
      <span className="card-id">{feature.id}</span>
      <span className="feature-name">{feature.name}</span>
      <span className={`feature-state feature-state-${state.tone}`}>{state.label}</span>
      <span className="health-track" aria-hidden="true">
        <span className={`health-fill ${state.tone === 'danger' ? 'is-broken' : ''}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="mono small health-count">{tally.steps > 0 ? `${tally.ok}/${tally.steps}` : t('No flows')}</span>
      {firstBreak ? <span className="sr-only">{tr`Broken at: ${firstBreak.step.text}`}</span> : null}
      <CopyToAI
        target={{
          kind: 'feature',
          id: feature.id,
          name: feature.name,
          sinceNode: feature.sinceNode,
          state: state.label,
        }}
      />
      <span className="feature-open">›</span>
    </button>
  );
}

export default function Overview({
  ledger,
  onOpenFeature,
  onNavigate,
  projectKey,
  snapshot,
}: {
  ledger: Ledger;
  onOpenFeature: (id: string) => void;
  onNavigate: (tab: string) => void;
  projectKey: string | null;
  snapshot: boolean;
}) {
  const [lastSeen, setLastSeen] = useState<number | null>(null);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (snapshot || !projectKey) {
      setChecked(false);
      return;
    }
    const storageKey = `thread-last-seen:${projectKey}`;
    setLastSeen(readLastSeen(storageKey));
    setChecked(true);
    try {
      window.localStorage.setItem(storageKey, new Date().toISOString());
    } catch {
      // 本地存不了只影响「上次打开」这一块，不影响账本
    }
  }, [projectKey, snapshot]);

  const focusId = ledger.config?.focusNode;
  const since = useMemo(() => {
    if (!lastSeen) return null;
    // 焦点节点已在上面的主卡单独展示，变化列表里排除它，避免同一节点出现两次。
    const nodes = ledger.nodes
      .filter((node) => {
        const time = Date.parse(node.time);
        return Number.isFinite(time) && time > lastSeen && node.id !== focusId;
      })
      .sort((a, b) => Date.parse(b.time) - Date.parse(a.time) || b.id - a.id);
    const changed = new Set(nodes.map((node) => node.id));
    return {
      nodes,
      decisions: ledger.decisions.filter((item) => changed.has(item.nodeId)).length,
      suggestions: ledger.suggestions.filter((item) => changed.has(item.nodeId)).length,
    };
  }, [ledger, lastSeen, focusId]);

  const brokenCount = ledger.flows.reduce(
    (sum, flow) => sum + flow.steps.filter((step) => step.status === '断了').length,
    0,
  );

  const focus = ledger.nodes.find((node) => node.id === focusId);
  const hanging = hangingSuggestions(ledger.suggestions);
  const pending = pendingDecisions(ledger.decisions);
  const tops = childFeatures(ledger.features ?? [], null);
  const shown = tops.slice(0, 4);
  const waitingTotal = hanging.length + pending.length;

  return (
    <div className="overview">
      {checked ? (
        <Section title={t("Look here first when you return")} hint={t("Current focus + what changed since your last visit")} className="changes-section">
          {focus ? <FocusCard node={focus} /> : null}
          {!since ? (
            <p className="muted">{t("First time here. Next time you return, this will list only what changed in between.")}</p>
          ) : since.nodes.length === 0 && since.decisions === 0 && since.suggestions === 0 ? (
            <p className="muted">{t("Nothing new in this period.")}</p>
          ) : (
            <>
              {since.nodes.length > 0 ? (
                <ul className="recent-list">
                  {since.nodes.slice(0, 5).map((node) => (
                    <li key={node.id}>
                      <NodeId id={node.id} showTitle={false} />
                      <span className="recent-title">{node.title}</span>
                      <span className="muted small">{en(node.status)}</span>
                      <span className="muted small recent-date">{node.time.slice(0, 10)}</span>
                      <CopyToAI
                        target={{
                          kind: 'node',
                          id: node.id,
                          title: node.title,
                          status: node.status,
                          granularity: node.granularity,
                          type: node.type,
                          time: node.time,
                        }}
                      />
                    </li>
                  ))}
                </ul>
              ) : null}
              <p className="recent-meta">
                {since.decisions > 0 ? <span className="chip">{since.decisions} new decision(s)</span> : null}
                {since.suggestions > 0 ? <span className="chip">{since.suggestions} new suggestion(s)</span> : null}
                {since.nodes.length > 5 ? (
                  <span className="chip">{since.nodes.length - 5} more event(s)</span>
                ) : null}
              </p>
            </>
          )}
          <p className="muted small recent-health">
            Now:
            {brokenCount > 0 ? tr`${brokenCount} breakpoint(s)` : t('No known breakpoints')}
          </p>
        </Section>
      ) : null}

      <OverviewIntro
        ledger={ledger}
        onNavigate={onNavigate}
        recentCount={checked && since ? since.nodes.length : null}
      />

      {tops.length > 0 ? (
        <Section title={t("Feature health")} hint={t("Click one to see where it came from, how it's used, and where it breaks")} className="secondary-section">
          <div className="feature-overview">
            {shown.map((feature) => (
              <FeatureCard key={feature.id} feature={feature} ledger={ledger} onOpen={onOpenFeature} />
            ))}
          </div>
          {tops.length > shown.length ? (
            <p className="muted small overview-more">
              {tops.length - shown.length} more features — see the Features page.
            </p>
          ) : null}
        </Section>
      ) : (
        <Section title={t("What works now")} hint={tr`${ledger.flows.length} flows`} className="secondary-section">
          {ledger.flows.length === 0 ? (
            <p className="muted">{t("No flows recorded yet.")}</p>
          ) : (
            <ul className="flow-summary">
              {ledger.flows.map((flow) => {
                const total = flow.steps.length;
                const ok = flow.steps.filter((step) => step.status === '能走通').length;
                return (
                  <li key={flow.id}>
                    <div className="flow-head">
                      <span className="flow-name">{flow.name}</span>
                      <span className="mono small">{ok}/{total} working</span>
                    </div>
                    <div className="bar">
                      {flow.steps.map((step) => (
                        <span
                          key={step.id}
                          className={`bar-seg seg-${step.status}`}
                          title={tr`Step ${step.id}: ${step.text} (${en(step.status)})`}
                        />
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}

      <Section title={t("Awaiting your call")} hint={t("Awaiting response · Parked · Auto-adopted · Undecided decisions")} className="secondary-section">
        {waitingTotal === 0 ? (
          <p className="muted">{t("All handled.")}</p>
        ) : (
          <>
            <div className="hanging-grid is-short">
              {[...hanging.slice(0, 3), ...pending.slice(0, Math.max(0, 3 - hanging.length))].map((item) => {
                const claim = 'claim' in item ? item.claim : item.want;
                return (
                  <div key={item.id} className={`hanging-item ${item.status === '默认采用' ? 'is-default' : ''}`}>
                    <div className="hanging-head">
                      <span className="card-id">{item.id}</span>
                      <StatusBadge status={item.status} />
                      {item.status === '默认采用' ? <span className="warn-note">{t("Not explicitly approved by user")}</span> : null}
                      <span className="muted small">{t("on")} <NodeId id={item.nodeId} /></span>
                    </div>
                    <div className="hanging-claim">{claim}</div>
                  </div>
                );
              })}
            </div>
            <p className="muted small overview-more">
              {tr`${waitingTotal} item(s) await your call — see details in`}
              <button type="button" className="link-button" onClick={() => onNavigate('suggestions')}>{t("Suggestions")}</button>
              /
              <button type="button" className="link-button" onClick={() => onNavigate('cards')}>{t("Cards")}</button>.
            </p>
          </>
        )}
      </Section>

      <div className="overview-drill">
        <span className="overview-drill-label">{t("Dig deeper")}</span>
        <button type="button" onClick={() => onNavigate('map')}>{t("Map")}</button>
        <button type="button" onClick={() => onNavigate('timeline')}>{t("Timeline")}</button>
        <button type="button" onClick={() => onNavigate('flows')}>{t("Flows")}</button>
        <button type="button" onClick={() => onNavigate('figures')}>{t("Figures")}</button>
      </div>
    </div>
  );
}
