import { t, tr, getLang } from '../lib/lang';
// DensityTier 的中文内部值显示成英文（档位提示用）；比较仍用中文原值。
const TIER_EN: Record<string, string> = { 极简: 'simple', 标准: 'standard', 深度: 'in depth' };

// 首屏「一页纸全貌」（D-54）：项目简介 + 焦点内联 + 缩小版 KPI 四格 + 账本现算的四问四图。
// 四图讲当前项目的四个问题（能用什么 / 怎么走到今天 / 哪里卡住 / 什么没定），图可点开放大并下钻。
// 与功能页/时间线重复无妨：首屏要的是一眼看到现在的状态，明细仍由各页负责。
import { useMemo, useState } from 'react';
import type { Ledger } from '../types';
import {
  PROJECT_FIGURES,
  densityTier,
  figuresForTier,
  figureConclusion,
  projectPitch,
  type FigureKey,
} from '../lib/overview-skeleton';
import { buildEdges } from '../lib/copy-ai';
import ProjectDiagram from './MechanismDiagrams';

function latestRecord(ledger: Ledger): string {
  const times = ledger.nodes
    .map((node) => node.time)
    .filter((time) => typeof time === 'string' && time.length >= 10)
    .sort();
  const last = times[times.length - 1];
  return last ? last.slice(0, 10) : '—';
}

export default function OverviewIntro({
  ledger,
  onNavigate,
  recentCount,
}: {
  ledger: Ledger;
  onNavigate: (tab: string) => void;
  recentCount: number | null;
}) {
  const [open, setOpen] = useState<FigureKey | null>(null);
  const tier = densityTier(ledger);
  const figures = figuresForTier(ledger, tier);
  const meta = (key: FigureKey) => PROJECT_FIGURES.find((item) => item.key === key)!;

  const brokenCount = ledger.flows.reduce(
    (sum, flow) => sum + flow.steps.filter((step) => step.status === '断了').length, 0,
  );
  const hangingCount = ledger.suggestions.filter((item) =>
    item.status === '待表态' || item.status === '搁置' || item.status === '默认采用').length;
  const pendingCount = ledger.decisions.filter((item) => item.status === '待定').length;
  const focusId = ledger.config?.focusNode ?? null;
  const relationCount = useMemo(() => buildEdges(ledger).edges.length, [ledger]);

  // KPI 四格保留（用户 11:32 明确要），但按 D-54 缩小：只留一个数字 + 一句现算副信号。
  const stats = [
    {
      label: t('Events'),
      value: String(ledger.nodes.length),
      sub: recentCount == null ? tr`${relationCount} recorded relations` : tr`+${recentCount} since last time`,
    },
    {
      label: t('Features'),
      value: String(ledger.features.length),
      sub: brokenCount > 0 ? tr`${brokenCount} with breakpoints` : t('No known breakpoints'),
    },
    {
      label: t('Pending / Undecided'),
      value: `${hangingCount} + ${pendingCount}`,
      sub: t('Awaiting your call'),
    },
    {
      label: t('Latest record'),
      value: latestRecord(ledger).slice(5) || '—',
      sub: focusId == null ? t('No focus yet') : tr`Focus #${focusId}`,
    },
  ];

  return (
    <section className="overview-intro" aria-label={t("Project overview")}>
      <div className="intro-skeleton">
        <div className="intro-eyebrow">{t("This project")}</div>
        <p className="intro-text">{projectPitch(ledger)}</p>
        {focusId != null ? (
          <div className="intro-focus">
            <span className="intro-focus-label">{t('Current focus')}</span>
            <span className="card-id">#{focusId}</span>
            <span>{ledger.nodes.find((node) => node.id === focusId)?.title ?? ''}</span>
          </div>
        ) : null}
      </div>

      <div className="intro-stats">
        {stats.map((stat) => (
          <div className="intro-stat" key={stat.label}>
            <span className="intro-stat-label">{stat.label}</span>
            <span className="intro-stat-value">{stat.value}</span>
            <span className="intro-stat-sub">{stat.sub}</span>
          </div>
        ))}
      </div>

      {figures.length > 0 ? (
        <>
          <div className="intro-figure-intro">{tr`This one-pager answers the four things you'll want to know when you return · ${getLang() === 'zh' ? tier : TIER_EN[tier]}`}</div>
          {tier === '深度' ? (
            <div className="intro-deep-links">
              <span className="muted small">{t("This project is sizable — also see:")}</span>
              <button type="button" onClick={() => onNavigate('branches')}>{t("Branches ›")}</button>
              <button type="button" onClick={() => onNavigate('map')}>{t("Relation map ›")}</button>
            </div>
          ) : null}
          <div className="intro-figure-grid">
            {figures.map((key) => {
              const item = meta(key);
              return (
                <button
                  type="button"
                  className="intro-figure-card"
                  key={key}
                  onClick={() => setOpen(key)}
                  title={`Open the full view · ${item.question}`}
                >
                  <div className="intro-figure-head">
                    <span>{item.title} · {item.question}</span>
                    <span className="intro-figure-zoom">{t("Open ›")}</span>
                  </div>
                  <div className="intro-figure-conclusion">{figureConclusion(key, ledger)}</div>
                  <div className="intro-figure-canvas">
                    <ProjectDiagram kind={key} ledger={ledger} />
                  </div>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      {open ? (
        <div className="intro-modal-backdrop" role="presentation" onClick={() => setOpen(null)}>
          <div className="intro-modal" role="dialog" aria-modal="true" aria-label="Project figure" onClick={(event) => event.stopPropagation()}>
            <div className="intro-modal-head">
              <h3>{meta(open).title} · {meta(open).question}</h3>
              <button type="button" onClick={() => setOpen(null)} aria-label="Close figure">×</button>
            </div>
            <div className="intro-modal-tabs">
              {figures.map((key) => (
                <button
                  type="button"
                  key={key}
                  className={open === key ? 'intro-tab active' : 'intro-tab'}
                  onClick={() => setOpen(key)}
                >
                  {meta(key).title}
                </button>
              ))}
            </div>
            <p className="intro-modal-conclusion">{figureConclusion(open, ledger)}</p>
            <div className="intro-modal-figure">
              <ProjectDiagram kind={open} ledger={ledger} />
            </div>
            <div className="intro-modal-foot">
              <span className="muted small">{t("This is your project's data; it changes as you record more.")}</span>
              <button
                type="button"
                className="intro-drill"
                onClick={() => {
                  const tab = meta(open).tab;
                  setOpen(null);
                  onNavigate(tab);
                }}
              >
                {tr`View details on the ${meta(open).tab === 'features' ? t('Features') : meta(open).tab === 'timeline' ? t('Timeline') : meta(open).tab === 'flows' ? t('Flows') : t('Suggestions')} page ›`}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
