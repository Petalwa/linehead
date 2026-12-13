import { t, tr } from '../lib/lang';
import { useContext, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { Ledger, ThreadNode } from '../types';
import { en } from '../lib/i18n';
import { Section, StatusBadge } from '../components/Badges';
import { nodeVerifyHint, verifySummary, type VerifyHint } from '../lib/features';
import { wrapTitle } from '../lib/wrap-title';
import { SelectionContext, sameSelection } from '../lib/selection-context';
import VerifyBanner from '../components/VerifyBanner';

const LEVELS = [
  { level: 1, label: t('Milestones') },
  { level: 2, label: t('+Items') },
  { level: 3, label: t('+Details') },
];

const RANK: Record<string, number> = { 里程碑: 1, 事项: 2, 细节: 3 };
const RADIUS: Record<string, number> = { 里程碑: 11, 事项: 8, 细节: 5 };
const FILL: Record<string, string> = { 完成: 'var(--done)', 进行中: 'var(--doing)', 放弃: 'var(--muted)' };
// 节点横坐标：渲染与自动滚动共用这一份算法，避免两套下标算错落点。
const LEFT_PAD = 84;
const SPACING = 168;
const xOfIndex = (index: number) => LEFT_PAD + index * SPACING;

function wrap(text: string, perLine = 9, maxLines = 2): string[] {
  return wrapTitle(text, perLine, maxLines);
}

function byTime(a: ThreadNode, b: ThreadNode) {
  return new Date(a.time).getTime() - new Date(b.time).getTime() || a.id - b.id;
}

function TimelineSvg({
  nodes,
  focusId,
  scrollRef,
  branchCounts,
  hints,
  expanded,
  onToggle,
}: {
  nodes: ThreadNode[];
  focusId?: number | null;
  scrollRef: RefObject<HTMLDivElement>;
  branchCounts: Map<number, number>;
  hints: Map<number, VerifyHint>;
  expanded: number[];
  onToggle: (id: number) => void;
}) {
  const { selection, select } = useContext(SelectionContext);
  // 画布宽度贴合实际节点数，节点少时不再空出一大片；给两端留一个卡位的最小宽度。
  const width = Math.max(360, xOfIndex(nodes.length - 1) + SPACING);
  const axisY = 128;
  // 同一天只画一个刻度，显式给出该天的条数；每个节点仍带自己的时分看先后。
  const dayCount = new Map<string, number>();
  nodes.forEach((node) => {
    const day = node.time.slice(0, 10);
    dayCount.set(day, (dayCount.get(day) ?? 0) + 1);
  });
  const shownDay = new Set<string>();

  return (
    <div className="timeline-scroll" ref={scrollRef}>
      <svg width={width} height={nodes.some((node) => branchCounts.get(node.id)) ? 320 : 260} role="img" aria-label={t("Event timeline")}>
        <line x1={48} y1={axisY} x2={width - 48} y2={axisY} className="axis" />
        {nodes.map((node, index) => {
          const x = xOfIndex(index);
          const fill = FILL[node.status] ?? 'var(--ink-soft)';
          const radius = RADIUS[node.granularity] ?? 8;
          const lines = wrap(node.title);
          const branchCount = branchCounts.get(node.id) ?? 0;
          const isOpen = expanded.includes(node.id);
          const day = node.time.slice(0, 10);
          const firstOfDay = !shownDay.has(day);
          if (firstOfDay) shownDay.add(day);
          return (
            <g
              key={node.id}
              className={`timeline-node ${sameSelection(selection, { kind: 'node', id: String(node.id) }) ? 'is-selected' : ''}`}
              onClick={() => select({ kind: 'node', id: String(node.id) })}
              role="button"
            >
              <title>{`#${node.id} ${en(node.status)} · ${en(node.granularity)} ${node.title} · ${node.time.slice(0, 16).replace('T', ' ')} · ${t('click to see details on the right')}`}</title>
              {/* 日期/时分往上留两格，避免和下面的验证提示叠字（实测原来重叠 5px）。 */}
              {firstOfDay ? (
                <text x={x} y={50} className="timeline-date">
                  {`${node.time.slice(5, 10)} (${dayCount.get(day)})`}
                </text>
              ) : null}
              <text x={x} y={66} className="timeline-clock">
                {node.time.slice(11, 16)}
              </text>
              <text x={x} y={axisY - 26} className="timeline-id">
                #{node.id}
              </text>
              {hints.get(node.id) ? (
                <text x={x} y={axisY - 46} className={`map-verify ${hints.get(node.id)?.tone === 'done' ? 'is-done' : ''}`}>
                  {hints.get(node.id)?.label}
                </text>
              ) : null}
              {node.granularity === '里程碑' ? (
                <circle cx={x} cy={axisY} r={radius + 5} className="timeline-halo" />
              ) : null}
              {focusId === node.id ? <circle cx={x} cy={axisY} r={radius + 8} className="timeline-focus" /> : null}
              <circle cx={x} cy={axisY} r={radius} fill={fill} />
              <text x={x} y={axisY + 30} className="timeline-granularity">
                {en(node.granularity)}
              </text>
              {lines.map((line, lineIndex) => (
                <text key={lineIndex} x={x} y={axisY + 50 + lineIndex * 17} className="timeline-title">
                  {line}
                </text>
              ))}
              {branchCount > 0 ? (
                <g className="branch-chip" onClick={() => onToggle(node.id)} role="button">
                  <rect x={x - 38} y={axisY + 80} width={76} height={22} rx={11} />
                  <text x={x} y={axisY + 95}>
                    {isOpen ? t('Collapse branches') : tr`+${branchCount} attempts`}
                  </text>
                </g>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export default function Timeline({ ledger, highlightId, projectKey }: { ledger: Ledger; highlightId?: number | null; projectKey?: string | null }) {
  const [level, setLevel] = useState(2);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [overflowed, setOverflowed] = useState(false);
  const [expanded, setExpanded] = useState<number[]>([]);

  const mainNodes = useMemo(() => ledger.nodes.filter((node) => node.lane !== 'branch'), [ledger.nodes]);
  const branchGroups = useMemo(() => {
    const groups = new Map<number, ThreadNode[]>();
    ledger.nodes
      .filter((node) => node.lane === 'branch')
      .sort(byTime)
      .forEach((node) => {
        const key = node.parentId ?? 0;
        groups.set(key, [...(groups.get(key) ?? []), node]);
      });
    return groups;
  }, [ledger.nodes]);

  const nodes = useMemo(
    () => [...mainNodes].sort(byTime).filter((node) => (RANK[node.granularity] ?? 3) <= level),
    [mainNodes, level],
  );

  const branchCounts = useMemo(() => {
    const counts = new Map<number, number>();
    branchGroups.forEach((list, key) => counts.set(key, list.length));
    return counts;
  }, [branchGroups]);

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

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setOverflowed(element.scrollWidth > element.clientWidth + 2);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [nodes.length]);

  // 从编号跳转进来时，先把缩放调到能显示该节点的层级，再滚动过去；
  // 没有跳转目标时，打开就看到当前焦点。
  useEffect(() => {
    if (highlightId == null) return;
    const target = ledger.nodes.find((node) => node.id === highlightId);
    if (!target) return;
    const needed = RANK[target.granularity] ?? 3;
    if (needed > level) setLevel(needed);
  }, [highlightId]);

  useEffect(() => {
    const element = scrollRef.current;
    const focusId = highlightId ?? ledger.config?.focusNode;
    if (!element || !focusId || nodes.length === 0) return;
    let index = nodes.findIndex((node) => node.id === focusId);
    // 焦点节点被当前层级过滤掉时，回退到时间上最接近的可见节点，别把首屏甩到最左边。
    if (index < 0) {
      const target = ledger.nodes.find((node) => node.id === focusId);
      const time = target ? new Date(target.time).getTime() : 0;
      let best = 0;
      let bestGap = Infinity;
      nodes.forEach((node, i) => {
        const gap = Math.abs(new Date(node.time).getTime() - time);
        if (gap < bestGap) { bestGap = gap; best = i; }
      });
      index = best;
    }
    const x = xOfIndex(index);
    element.scrollLeft = Math.max(0, x - element.clientWidth / 2);
  }, [nodes, highlightId, ledger.config?.focusNode, ledger.nodes]);

  const toggle = (id: number) => {
    setExpanded((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  };

  return (
    <Section
      title={t("Timeline")}
      hint={tr`Showing ${nodes.length} / ${mainNodes.length} main-line events, plus ${ledger.nodes.length - mainNodes.length} branches`}
    >
      <VerifyBanner verify={verify} projectKey={projectKey} />
      <div className="zoom-bar">
        <span className="muted small">{t("Density")}</span>
        {LEVELS.map((item) => (
          <button
            key={item.level}
            className={`zoom-button ${level === item.level ? 'zoom-active' : ''}`}
            onClick={() => setLevel(item.level)}
          >
            {item.label}
          </button>
        ))}
        <span className="muted small">{t("You can also scroll to zoom")}</span>
        {overflowed ? <span className="zoom-hint">{t("Many events — drag left/right to pan")}</span> : null}
      </div>

      {branchGroups.size > 0 ? (
        <div className="fork-bar">
          <span className="muted small">{t("Forked at")}</span>
          {[...branchGroups.keys()].map((forkId) => (
            <button key={forkId} className={`fork-button ${expanded.includes(forkId) ? 'zoom-active' : ''}`} onClick={() => toggle(forkId)}>
              #{forkId} · {tr`${branchGroups.get(forkId)?.length ?? 0} attempts`}
            </button>
          ))}
        </div>
      ) : null}

      <div
        onWheel={(event) => {
          event.preventDefault();
          setLevel((value) => Math.min(3, Math.max(1, value + (event.deltaY < 0 ? 1 : -1))));
        }}
      >
        <TimelineSvg
          nodes={nodes}
          focusId={highlightId ?? ledger.config?.focusNode}
          scrollRef={scrollRef}
          branchCounts={branchCounts}
          hints={hints}
          expanded={expanded}
          onToggle={toggle}
        />
      </div>

      {nodes.length === 0 ? <p className="muted">{t("No events at this level.")}</p> : null}

      <div className="legend">
        <span><i className="dot dot-done" />{t("Done")}</span>
        <span><i className="dot dot-doing" />{t("In progress")}</span>
        <span><i className="dot dot-dropped" />{t("Abandoned")}</span>
        <span className="muted">{t("Bigger dot = coarser grain (Milestone &gt; Item &gt; Detail)")}</span>
        <span className="muted">{t("Click \"+N attempts\" to expand branches, or open Branches for the full view")}</span>
      </div>

      {expanded.map((forkId) => {
        const list = branchGroups.get(forkId) ?? [];
        if (list.length === 0) return null;
        return (
          <div className="branch-panel" key={forkId}>
            <div className="branch-panel-title">{tr`Attempts branched from #${forkId}`}</div>
            {list.map((node) => (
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
                <span className="muted small">{node.time.slice(0, 10)}</span>
                {node.restartCondition ? (
                  <span className="muted small">{t('Restart condition')}: {node.restartCondition}</span>
                ) : null}
              </div>
            ))}
          </div>
        );
      })}

      <div className="timeline-list">
        {nodes.map((node) => (
          <div key={node.id} className={`timeline-row ${highlightId === node.id ? 'timeline-row-target' : ''}`}>
            <span className="node-id">#{node.id}</span>
            <StatusBadge status={node.status} />
            {hints.get(node.id) ? (
              <span className={`verify-chip ${hints.get(node.id)?.tone === 'done' ? 'is-done' : ''}`} title={hints.get(node.id)?.detail}>
                {hints.get(node.id)?.label}
              </span>
            ) : null}
            <span className="chip">{en(node.granularity)}</span>
            <span>{node.title}</span>
            <span className="muted small">{node.time.slice(0, 10)}</span>
          </div>
        ))}
      </div>
    </Section>
  );
}
