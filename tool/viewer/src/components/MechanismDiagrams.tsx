import { t, tr } from '../lib/lang';
// 首屏四张项目图：讲当前项目本身，全部从账本现算，换项目图跟着变。
// 四问：能用什么 / 怎么走到今天 / 哪里卡住了 / 什么还没定。
// 纯 SVG + 查看器黄调与状态色变量：零图片依赖、可缩略可放大、主题一致。
import type { Feature, Ledger } from '../types';
import { childFeatures, descendantIds, tallyFlows } from '../lib/features';
import type { FigureKey } from '../lib/overview-skeleton';

// 统一视觉语法：绿=能走通、红=断了/风险、中性=其它，换项目不用重新学。
const C = {
  ok: 'var(--done)',
  bad: 'var(--danger)',
  warn: 'var(--doing)',
  parked: 'var(--parked)',
  neutral: 'var(--line-strong)',
  ink: 'var(--ink)',
  soft: 'var(--ink-soft)',
  muted: 'var(--muted)',
  panel: 'var(--panel)',
  surface: 'var(--surface)',
} as const;

function Frame({
  h,
  label,
  children,
}: {
  h: number;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <svg viewBox={`0 0 680 ${h}`} width="100%" role="img" aria-label={label}>
      <title>{label}</title>
      {children}
    </svg>
  );
}

// 卡片：主标题 + 副标题，tone 决定边框色。
function Box({
  x,
  y,
  w,
  h,
  title,
  sub,
  tone = C.neutral,
  fill = C.panel,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  sub?: string;
  tone?: string;
  fill?: string;
}) {
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} rx={9} fill={fill} stroke={tone} strokeWidth={1.2} />
      <text
        x={x + w / 2}
        y={y + h / 2 + (sub ? -8 : 0)}
        textAnchor="middle"
        dominantBaseline="central"
        fontSize="14"
        fontWeight={500}
        fill={C.ink}
      >
        {title.length > 12 ? `${title.slice(0, 11)}…` : title}
      </text>
      {sub ? (
        <text x={x + w / 2} y={y + h / 2 + 13} textAnchor="middle" dominantBaseline="central" fontSize="12" fill={C.muted}>
          {sub.length > 12 ? `${sub.slice(0, 11)}…` : sub}
        </text>
      ) : null}
    </g>
  );
}

function Empty({ text, h = 120 }: { text: string; h?: number }) {
  return (
    <Frame h={h} label={text}>
      <rect x={40} y={26} width={600} height={h - 52} rx={12} fill={C.surface} stroke={C.neutral} strokeWidth={0.8} />
      <text x={340} y={h / 2} textAnchor="middle" dominantBaseline="central" fontSize="15" fill={C.muted}>
        {text}
      </text>
    </Frame>
  );
}

// ① 功能版图：顶层功能 + 每个功能的流程健康，一眼看哪些能用。
function FeatureMap({ ledger }: { ledger: Ledger }) {
  const tops: Feature[] = childFeatures(ledger.features, null);
  if (tops.length === 0) return <Empty text={t("No features yet. Record something you want to do in your project.")} />;
  const shown = tops.slice(0, 6);
  const h = shown.length <= 3 ? 160 : 240;
  return (
    <Frame h={h} label={tr`Feature map: ${tops.length} features and how they work`}>
      <text x={40} y={22} fontSize="13" fill={C.muted}>{t("Each feature shows its flows: green = working · red = broken · gray = no flow")}</text>
      {shown.map((feature, i) => {
        const ids = descendantIds(feature, ledger.features);
        const related = ledger.flows.filter((flow) => flow.featureId && ids.has(flow.featureId));
        const tally = tallyFlows(related);
        const tone = tally.steps === 0 ? C.neutral : tally.broken > 0 ? C.bad : C.ok;
        const sub = tally.steps === 0 ? t('No flows yet') : tr`${tally.ok}/${tally.steps} steps working`;
        const col = i % 3;
        const row = Math.floor(i / 3);
        return <Box key={feature.id} x={44 + col * 212} y={38 + row * 96} w={196} h={74} title={feature.name} sub={sub} tone={tone} />;
      })}
      {tops.length > shown.length ? (
        <text x={640} y={h - 12} textAnchor="end" fontSize="12" fill={C.muted}>
          {tops.length - shown.length} more features — see the Features page
        </text>
      ) : null}
    </Frame>
  );
}

// ② 项目脉络：节点按时间先后连成主链，标出类型与最近的事。
function ContextPath({ ledger }: { ledger: Ledger }) {
  const nodes = [...ledger.nodes].sort((a, b) => a.id - b.id);
  if (nodes.length === 0) return <Empty text={t("Nothing has been recorded yet.")} />;
  const shown = nodes.slice(-5);
  const step = shown.length > 1 ? 560 / (shown.length - 1) : 0;
  const y = 82;
  return (
    <Frame h={168} label={tr`Project thread: the main line of ${nodes.length} events`}>
      <text x={40} y={24} fontSize="13" fill={C.muted}>{t("Linked in ID order; color shows the type, text is what was recorded")}</text>
      {shown.length > 1 ? (
        <line x1={60} y1={y} x2={60 + step * (shown.length - 1)} y2={y} stroke={C.neutral} strokeWidth={1.4} />
      ) : null}
      {shown.map((node, i) => {
        const x = 60 + step * i;
        const tone = node.status === '放弃' ? C.parked : node.type === '决定' ? C.warn : node.type === '发布' ? C.ok : C.neutral;
        return (
          <g key={node.id}>
            <circle cx={x} cy={y} r={7} fill={tone} />
            <text x={x} y={y - 18} textAnchor="middle" fontSize="13" fontWeight={500} fill={C.ink}>
              #{node.id}
            </text>
            <text x={x} y={y + 30} textAnchor="middle" fontSize="12" fill={C.soft}>
              {node.title.length > 8 ? `${node.title.slice(0, 7)}…` : node.title}
            </text>
            <text x={x} y={y + 46} textAnchor="middle" fontSize="11.5" fill={C.muted}>
              {node.time.slice(0, 10)}
            </text>
          </g>
        );
      })}
      <text x={40} y={152} fontSize="12" fill={C.muted}>
        {t("Decision · Release · In progress · Abandoned each have a color; open for the full timeline")}
      </text>
    </Frame>
  );
}

// ③ 流程健康：每条流程一行，逐格标步骤状态，断点直接指出第几步。
function FlowHealth({ ledger }: { ledger: Ledger }) {
  if (ledger.flows.length === 0) return <Empty text={t("No flows yet. To verify something, record a flow first.")} />;
  const shown = ledger.flows.slice(0, 5);
  return (
    <Frame h={118 + shown.length * 48} label={tr`Flow health: step-by-step status of ${ledger.flows.length} flows`}>
      <text x={40} y={22} fontSize="13" fill={C.muted}>{t("One cell per step: green = working · red = broken · orange = partial · gray = unverified")}</text>
      {shown.map((flow, i) => {
        const y = 48 + i * 48;
        const brokenIndex = flow.steps.findIndex((step) => step.status === '断了');
        return (
          <g key={flow.id}>
            <text x={44} y={y + 14} fontSize="13" fill={C.ink}>
              {flow.name.length > 8 ? `${flow.name.slice(0, 7)}…` : flow.name}
            </text>
            {flow.steps.slice(0, 8).map((step, j) => {
              const tone = step.status === '能走通' ? C.ok : step.status === '断了' ? C.bad : step.status === '半成品' ? C.warn : C.neutral;
              return <rect key={step.id} x={150 + j * 28} y={y} width={23} height={19} rx={4} fill={tone} />;
            })}
            {brokenIndex >= 0 ? (
              <text x={410} y={y + 14} fontSize="13" fill={C.bad}>
                {tr`Broken at step ${brokenIndex + 1}: ${flow.steps[brokenIndex].text.slice(0, 18)}`}
              </text>
            ) : (
              <text x={410} y={y + 14} fontSize="13" fill={C.ok}>{t("No broken steps")}</text>
            )}
          </g>
        );
      })}
      {ledger.flows.length > shown.length ? (
        <text x={640} y={118 + shown.length * 48 - 8} textAnchor="end" fontSize="12" fill={C.muted}>
          {tr`${ledger.flows.length - shown.length} more — see the Flows page`}
        </text>
      ) : null}
    </Frame>
  );
}

// ④ 悬而未决：待表态 / 搁置 / 待定决定各多少，点开去对应页处理。
function Pending({ ledger }: { ledger: Ledger }) {
  const groups = [
    { label: t('Suggestions awaiting response'), color: C.warn, items: ledger.suggestions.filter((s) => s.status === '待表态') },
    { label: t('Parked suggestions'), color: C.parked, items: ledger.suggestions.filter((s) => s.status === '搁置') },
    { label: t('Undecided decisions'), color: C.bad, items: ledger.decisions.filter((d) => d.status === '待定') },
  ];
  const total = groups.reduce((sum, group) => sum + group.items.length, 0);
  if (total === 0) return <Empty text={t("All decided — nothing is pending.")} />;
  return (
    <Frame h={216} label={tr`Unresolved: ${total} thing(s) still undecided`}>
      <text x={40} y={24} fontSize="13" fill={C.muted}>
        {t("These are still open — go to Suggestions / Cards to decide what's next")}
      </text>
      {groups.map((group, i) => (
        <g key={group.label}>
          <rect x={44} y={48 + i * 56} width={592} height={44} rx={8} fill={C.surface} stroke={group.color} strokeWidth={1.2} />
          <circle cx={66} cy={70 + i * 56} r={7} fill={group.color} />
          <text x={86} y={70 + i * 56} dominantBaseline="central" fontSize="13.5" fill={C.ink}>
            {group.label}
          </text>
          <text x={620} y={70 + i * 56} textAnchor="end" dominantBaseline="central" fontSize="14" fontWeight={500} fill={group.color}>
            {tr`${group.items.length} item(s)`}
          </text>
          {i === 0 && ledger.suggestions.find((s) => s.status === '待表态') ? (
            <text x={210} y={70 + i * 56} dominantBaseline="central" fontSize="12" fill={C.muted}>
              {ledger.suggestions.find((s) => s.status === '待表态')!.claim.slice(0, 20)}
            </text>
          ) : null}
          {i === 1 && ledger.suggestions.find((s) => s.status === '搁置') ? (
            <text x={210} y={70 + i * 56} dominantBaseline="central" fontSize="12" fill={C.muted}>
              {ledger.suggestions.find((s) => s.status === '搁置')!.claim.slice(0, 20)}
            </text>
          ) : null}
          {i === 2 && ledger.decisions.find((d) => d.status === '待定') ? (
            <text x={210} y={70 + i * 56} dominantBaseline="central" fontSize="12" fill={C.muted}>
              {ledger.decisions.find((d) => d.status === '待定')!.want.slice(0, 20)}
            </text>
          ) : null}
        </g>
      ))}
    </Frame>
  );
}

export default function ProjectDiagram({ kind, ledger }: { kind: FigureKey; ledger: Ledger }) {
  if (kind === 'features') return <FeatureMap ledger={ledger} />;
  if (kind === 'context') return <ContextPath ledger={ledger} />;
  if (kind === 'flows') return <FlowHealth ledger={ledger} />;
  return <Pending ledger={ledger} />;
}
