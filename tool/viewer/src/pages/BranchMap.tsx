import { t, tr } from '../lib/lang';
import { useContext, useEffect, useMemo, useRef } from 'react';
import type { Ledger, ThreadNode } from '../types';
import { en } from '../lib/i18n';
import { Section, StatusBadge } from '../components/Badges';
import { nodeVerifyHint, verifySummary, type VerifyHint } from '../lib/features';
import { wrapTitle } from '../lib/wrap-title';
import { SelectionContext, sameSelection } from '../lib/selection-context';
import VerifyBanner from '../components/VerifyBanner';

const RADIUS: Record<string, number> = { 里程碑: 11, 事项: 8, 细节: 5 };
const FILL: Record<string, string> = { 完成: 'var(--done)', 进行中: 'var(--doing)', 放弃: 'var(--muted)' };

function byTime(a: ThreadNode, b: ThreadNode) {
  return new Date(a.time).getTime() - new Date(b.time).getTime() || a.id - b.id;
}

function wrap(text: string, perLine = 8, maxLines = 2): string[] {
  return wrapTitle(text, perLine, maxLines);
}

export default function BranchMap({ ledger, projectKey }: { ledger: Ledger; projectKey?: string | null }) {
  const { selection, select } = useContext(SelectionContext);
  const layout = useMemo(() => {
    const main = ledger.nodes.filter((node) => node.lane !== 'branch').sort(byTime);
    const branches = ledger.nodes.filter((node) => node.lane === 'branch').sort(byTime);
    const mainIndex = new Map(main.map((node, index) => [node.id, index]));

    const rowOf = new Map<number, number>();
    branches.forEach((node, index) => rowOf.set(node.id, index + 1));

    const offsetOf = new Map<number, number>();
    const seenFork = new Map<number, number>();
    branches.forEach((node) => {
      const fork = node.parentId ?? 0;
      const count = seenFork.get(fork) ?? 0;
      offsetOf.set(node.id, count);
      seenFork.set(fork, count + 1);
    });

    const yMain = 150;
    const xMain = (index: number) => 100 + index * 200;
    const xOf = (node: ThreadNode) => {
      if (node.lane !== 'branch') return xMain(mainIndex.get(node.id) ?? 0);
      const forkX = xMain(mainIndex.get(node.parentId ?? 0) ?? 0);
      return forkX + 100 + (offsetOf.get(node.id) ?? 0) * 150;
    };
    const yOf = (node: ThreadNode) =>
      node.lane === 'branch' ? yMain + (rowOf.get(node.id) ?? 1) * 100 : yMain;

    const mergeTarget = new Map<number, number>();
    main.forEach((node) => {
      (node.mergedFrom ?? []).forEach((id) => mergeTarget.set(id, node.id));
    });

    const width = Math.max(
      760,
      Math.max(...ledger.nodes.map((node) => xOf(node)), xMain(main.length) ) + 120,
    );
    const rows = Math.max(0, ...branches.map((node) => rowOf.get(node.id) ?? 0));
    const height = yMain + Math.max(1, rows) * 100 + 70;

    return { main, branches, xOf, yOf, yMain, mergeTarget, width, height };
  }, [ledger.nodes]);

  const { main, branches, xOf, yOf, yMain, mergeTarget, width, height } = layout;
  const byId = new Map(ledger.nodes.map((node) => [node.id, node]));
  const mergeCount = ledger.nodes.filter((node) => (node.mergedFrom ?? []).length > 0).length;
  const scrollRef = useRef<HTMLDivElement>(null);
  const verify = useMemo(
    () => verifySummary(ledger.features, ledger.flows),
    [ledger.features, ledger.flows],
  );
  const hints = useMemo(() => {
    const map = new Map<number, VerifyHint>();
    ledger.nodes.forEach((node) => {
      const hint = nodeVerifyHint(node, ledger.features, ledger.flows);
      if (hint) map.set(node.id, hint);
    });
    return map;
  }, [ledger.nodes, ledger.features, ledger.flows]);

  // 优先停在当前焦点；没有焦点就停在第一处分叉，避免打开时看的是一片空白。
  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const focusId = ledger.config?.focusNode;
    const focusNode = focusId != null ? ledger.nodes.find((node) => node.id === focusId) : undefined;
    const target = focusNode ?? branches[0];
    if (!target) return;
    element.scrollLeft = Math.max(0, xOf(target) - element.clientWidth / 2);
  }, [ledger.nodes, ledger.config?.focusNode, branches, xOf]);

  return (
    <Section title={t("Branches")} hint={tr`${main.length} main-line events, ${branches.length} branches, ${mergeCount} merges`}>
      <VerifyBanner verify={verify} projectKey={projectKey} />
      <p className="muted small map-note">
        {t("The horizontal axis is time; the main line is in the middle and each attempt branches upward. Dashed lines are branches not yet merged back.")}
      </p>

      <div className="branch-scroll" ref={scrollRef}>
        <svg width={width} height={height} role="img" aria-label={t("Branches and merges diagram")}>
          <line x1={60} y1={yMain} x2={width - 60} y2={yMain} className="axis" />

          {branches.map((node) => {
            const fork = node.parentId != null ? byId.get(node.parentId) : undefined;
            const fx = fork ? xOf(fork) : 100;
            const bx = xOf(node);
            const by = yOf(node);
            const mid = (yMain + by) / 2;
            const mergedInto = mergeTarget.get(node.id);
            return (
              <g key={`edge-${node.id}`}>
                <path
                  d={`M ${fx} ${yMain} C ${fx} ${mid}, ${bx} ${mid}, ${bx} ${by}`}
                  className={`branch-edge ${node.status === '放弃' ? 'branch-edge-dropped' : ''}`}
                />
                {mergedInto ? (
                  <path
                    d={`M ${bx} ${by} C ${bx} ${mid}, ${xOf(byId.get(mergedInto)!)} ${mid}, ${xOf(byId.get(mergedInto)!)} ${yMain}`}
                    className="merge-edge"
                  />
                ) : null}
              </g>
            );
          })}

          {main.map((node) => {
            const x = xOf(node);
            const radius = RADIUS[node.granularity] ?? 8;
            return (
              <g
                key={`main-${node.id}`}
                className={`timeline-node ${sameSelection(selection, { kind: 'node', id: String(node.id) }) ? 'is-selected' : ''}`}
                onClick={() => select({ kind: 'node', id: String(node.id) })}
                role="button"
              >
                <text x={x} y={yMain - 26} className="timeline-id">
                  #{node.id}
                </text>
                {hints.get(node.id) ? (
                  <text x={x} y={yMain - 46} className={`map-verify ${hints.get(node.id)?.tone === 'done' ? 'is-done' : ''}`}>
                    {hints.get(node.id)?.label}
                  </text>
                ) : null}
                {ledger.config?.focusNode === node.id ? (
                  <circle cx={x} cy={yMain} r={radius + 8} className="timeline-focus" />
                ) : null}
                <circle cx={x} cy={yMain} r={radius} fill={FILL[node.status] ?? 'var(--ink-soft)'} />
                <text x={x} y={yMain + 30} className="timeline-granularity">
                  {en(node.granularity)}
                </text>
                {wrap(node.title).map((line, index) => (
                  <text key={index} x={x} y={yMain + 50 + index * 17} className="timeline-title">
                    {line}
                  </text>
                ))}
              </g>
            );
          })}

          {branches.map((node) => {
            const x = xOf(node);
            const y = yOf(node);
            const radius = RADIUS[node.granularity] ?? 8;
            const mergedInto = mergeTarget.get(node.id);
            return (
              <g
                key={`branch-${node.id}`}
                className={`timeline-node ${sameSelection(selection, { kind: 'node', id: String(node.id) }) ? 'is-selected' : ''}`}
                onClick={() => select({ kind: 'node', id: String(node.id) })}
                role="button"
              >
                <text x={x} y={y - 22} className="timeline-id">
                  #{node.id}
                </text>
                {hints.get(node.id) ? (
                  <text x={x} y={y - 42} className={`map-verify ${hints.get(node.id)?.tone === 'done' ? 'is-done' : ''}`}>
                    {hints.get(node.id)?.label}
                  </text>
                ) : null}
                <circle
                  cx={x}
                  cy={y}
                  r={radius}
                  fill={FILL[node.status] ?? 'var(--ink-soft)'}
                  className={node.status === '放弃' ? 'branch-dot-dropped' : ''}
                />
                <text x={x} y={y + 26} className="timeline-granularity">
                  {mergedInto ? tr`merged into #${mergedInto}` : node.status === '放弃' ? t('Abandoned') : t('Branch')}
                </text>
                {wrap(node.title).map((line, index) => (
                  <text key={index} x={x} y={y + 44 + index * 16} className="timeline-title">
                    {line}
                  </text>
                ))}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="legend">
        <span><i className="dot dot-done" />{t("Done")}</span>
        <span><i className="dot dot-doing" />{t("In progress")}</span>
        <span><i className="dot dot-dropped" />{t("Abandoned")}</span>
        <span className="muted">{t("Solid = branch; dashed = attempt not merged back; merge line returns a branch to the main line")}</span>
      </div>

      <div className="timeline-list">
        {branches.map((node) => (
          <div key={node.id} className="timeline-row">
            <span className="node-id">#{node.id}</span>
            <StatusBadge status={node.status} />
            {hints.get(node.id) ? (
              <span className={`verify-chip ${hints.get(node.id)?.tone === 'done' ? 'is-done' : ''}`} title={hints.get(node.id)?.detail}>
                {hints.get(node.id)?.label}
              </span>
            ) : null}
            <span className="chip">{t("Branch")}</span>
            <span>{node.title}</span>
            <span className="muted small">
              {node.parentId != null ? tr`branched from #${node.parentId}` : t('Starting point')} · {node.time.slice(0, 10)}
            </span>
            {mergeTarget.get(node.id) ? (
              <span className="muted small">{tr`merged into #${mergeTarget.get(node.id)}`}</span>
            ) : null}
            {node.restartCondition ? (
              <span className="muted small">{t('Restart condition')}: {node.restartCondition}</span>
            ) : null}
          </div>
        ))}
        {branches.length === 0 ? <p className="muted">{t("No branches yet: attempts that were made but not folded into the main line appear here.")}</p> : null}
      </div>
    </Section>
  );
}
