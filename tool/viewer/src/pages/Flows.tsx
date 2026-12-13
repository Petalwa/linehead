import { t, tr } from '../lib/lang';
import type { Flow, FlowStep, Ledger } from '../types';
import { en } from '../lib/i18n';
import { Section, StatusBadge } from '../components/Badges';
import SearchBox from '../components/SearchBox';
import SortControl, { sortBy, type SortOption } from '../components/SortControl';
import FoldList from '../components/FoldList';
import { layoutFlow } from '../lib/flowLayout';
import { useAnchorScroll } from '../lib/use-anchor';
import { useListPrefs } from '../lib/list-prefs';
import { wrapTitle } from '../lib/wrap-title';

function wrap(text: string, perLine = 12, maxLines = 3): string[] {
  return wrapTitle(text, perLine, maxLines);
}

const STATUS_FILL: Record<string, string> = {
  能走通: 'var(--done)',
  断了: 'var(--danger)',
  半成品: 'var(--doing)',
  未验证: 'var(--muted)',
};
const FOLD_AT = 8;
type FlowPrefs = { query: string; sortField: string; sortDir: 'asc' | 'desc' };
const FLOW_PREFS: FlowPrefs = { query: '', sortField: 'id', sortDir: 'asc' };
const byId = (a: Flow, b: Flow) => a.id.localeCompare(b.id);
const FLOW_SORTS: SortOption<Flow>[] = [
  { key: 'id', label: t('ID'), compare: byId },
  { key: 'name', label: t('Name'), compare: (a, b) => a.name.localeCompare(b.name, 'zh-CN') || byId(a, b) },
  { key: 'steps', label: t('Step count'), compare: (a, b) => a.steps.length - b.steps.length || byId(a, b) },
  { key: 'latest', label: t('Recently changed'), compare: (a, b) => latestStep(a) - latestStep(b) || byId(a, b) },
];
const latestStep = (flow: Flow) => Math.max(0, ...flow.steps.map((step) => step.asOfNode));

function latestRelatedNode(flow: Flow, ledger: Ledger): number {
  const related = ledger.nodes
    .filter((node) => node.links?.flows?.includes(flow.id))
    .map((node) => node.id);
  return Math.max(0, ...related, ...flow.steps.map((step) => step.asOfNode));
}

function StepBox({
  step,
  x,
  y,
  width,
  height,
}: {
  step: FlowStep;
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  const color = STATUS_FILL[step.status] ?? 'var(--ink-soft)';
  const lines = wrap(step.text);
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={12}
        fill="#ffffff"
        stroke={color}
        strokeWidth={step.status === '断了' ? 2.5 : 1.5}
      />
      <rect x={x} y={y} width={width} height={5} rx={2.5} fill={color} />
      <text x={x + 14} y={y + 26} className="flow-step-status" fill={color}>
        {en(step.status)}
      </text>
      {lines.map((line, index) => (
        <text key={index} x={x + 14} y={y + 46 + index * 16} className="flow-step-text">
          {line}
        </text>
      ))}
      <text x={x + width - 14} y={y + height - 10} textAnchor="end" className="flow-step-asof">
        {tr`as of #${step.asOfNode}`}
      </text>
    </g>
  );
}

function FlowDiagram({ flow, ledger, highlight }: { flow: Flow; ledger: Ledger; highlight?: boolean }) {
  const { boxes, width, height } = layoutFlow(flow.steps);
  const latest = latestRelatedNode(flow, ledger);
  const markerId = `arrow-${flow.id}`;

  return (
    <div data-anchor={flow.id} className={`flow-block ${highlight ? 'flow-block-anchor' : ''}`}>
      <div className="flow-block-head">
        <h3>{flow.name}</h3>
        <span className="card-id">{flow.id}</span>
        <span className="muted small">
          {flow.featureId ? (
            <>
              <span className="chip">
                {ledger.features.find((feature) => feature.id === flow.featureId)?.name ?? flow.featureId}
              </span>
              <span className="muted"> · </span>
            </>
          ) : null}
          {tr`${flow.steps.length} steps · last changed`} <span className="mono">#{latest}</span>
        </span>
      </div>
      <div className="flow-scroll">
        <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label={tr`${flow.name} flow diagram`}>
          <defs>
            <marker id={markerId} markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto">
              <path d="M0,0 L8,4 L0,8 z" fill="var(--line-strong)" />
            </marker>
          </defs>
          {boxes.slice(0, -1).map((box, index) => {
            const next = boxes[index + 1];
            const x1 = box.x + box.width;
            const y1 = box.y + box.height / 2;
            const x2 = next.x - 2;
            const y2 = next.y + next.height / 2;
            return (
              <path
                key={`${box.step.id}-${next.step.id}`}
                d={`M ${x1} ${y1} C ${x1 + 34} ${y1}, ${x2 - 34} ${y2}, ${x2} ${y2}`}
                fill="none"
                stroke="var(--line-strong)"
                strokeWidth={1.5}
                markerEnd={`url(#${markerId})`}
              />
            );
          })}
          {boxes.map((box) => (
            <StepBox
              key={box.step.id}
              step={box.step}
              x={box.x}
              y={box.y}
              width={box.width}
              height={box.height}
            />
          ))}
        </svg>
      </div>
      <details className="flow-text-version">
        <summary>
          {tr`Text version · ${flow.steps.length} steps`}
          <span className="muted small">({t('includes verification records, click to expand')})</span>
        </summary>
        <ul className="flow-steps">
          {flow.steps.map((step) => (
            <li key={step.id}>
              <span className="step-index">{step.id}</span>
              <StatusBadge status={step.status} />
              <span>{step.text}</span>
              <span className="muted small mono">#{step.asOfNode}</span>
              {step.evidence ? (
                <span className="muted small" title={step.evidence.expect}>
                  {t('Verified:')} {step.evidence.command}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export default function Flows({
  ledger,
  highlightId,
  projectKey,
}: {
  ledger: Ledger;
  highlightId?: string | null;
  projectKey?: string | null;
}) {
  useAnchorScroll(highlightId);
  const [prefs, setPrefs] = useListPrefs(projectKey, 'flows', FLOW_PREFS);
  const { sortField, sortDir } = prefs;
  const query = prefs.query;
  const setSort = (field: string, dir: 'asc' | 'desc') => setPrefs({ sortField: field, sortDir: dir });
  if (ledger.config?.sceneMap === 'off') {
    return (
      <Section title={t("Flows")} hint={t("Flow steps are disabled")}>
        <p className="muted">
          {t("Currently")} <span className="mono">sceneMap: "off"</span>{t(' — only events and cards are kept. Tell the AI "record flow steps" or edit config.json to restore them.')}
        </p>
      </Section>
    );
  }

  const q = query.trim().toLowerCase();
  const shown = sortBy(
    ledger.flows.filter((flow) => {
      const featureName = ledger.features.find((feature) => feature.id === flow.featureId)?.name ?? '';
      return !q || [flow.id, flow.name, featureName, ...flow.steps.map((step) => `${step.id} ${step.text} ${step.status}`)]
        .join(' ')
        .toLowerCase()
        .includes(q);
    }),
    FLOW_SORTS, sortField, sortDir,
  );

  return (
    <Section title={t("Flows")} hint={tr`${shown.length}/${ledger.flows.length} flows`}>
      <div className="filter-bar">
        <SearchBox
          value={query}
          onChange={(value) => setPrefs({ query: value })}
          placeholder={t("Search flow ID, name, or step")}
          result={q ? tr`${shown.length} match(es)` : undefined}
        />
        <SortControl options={FLOW_SORTS} field={sortField} dir={sortDir} onChange={setSort} />
      </div>
      <div className="legend">
        <span><i className="dot dot-done" />{t("Working")}</span>
        <span><i className="dot dot-doing" />{t("Partial")}</span>
        <span><i className="dot dot-danger" />{t("Broken")}</span>
        <span><i className="dot dot-muted" />{t("Unverified")}</span>
      </div>
      {ledger.flows.length === 0 ? <p className="muted">{t("No flows recorded yet.")}</p> : null}
      <FoldList
        items={shown}
        keyOf={(flow) => flow.id}
        threshold={FOLD_AT}
        renderItem={(flow) => (
          <FlowDiagram flow={flow} ledger={ledger} highlight={highlightId === flow.id} />
        )}
      />
    </Section>
  );
}
