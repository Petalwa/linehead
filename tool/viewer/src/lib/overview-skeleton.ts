import { t, tr } from './lang';
// 首屏「一页纸全貌」：讲当前项目本身，不是讲线头工具。
// 图清单是固定框架（哪四个问题值得回答），每张是否出现由该项目账本数据决定；
// 图内文字、数字全部从账本现算，换项目图跟着变。
import type { Ledger } from '../types';

export type FigureKey = 'features' | 'context' | 'flows' | 'pending';

// 固定框架：四问各一张图，标题写结论、question 写明它回答哪一问。
export const PROJECT_FIGURES = [
  { key: 'features', title: t('Feature map'), question: t('What can I use now'), tab: 'features' },
  { key: 'context', title: t('Project thread'), question: t('How we got here'), tab: 'timeline' },
  { key: 'flows', title: t('Flow health'), question: t('Where is it stuck'), tab: 'flows' },
  { key: 'pending', title: t('Unresolved'), question: t('What is still undecided'), tab: 'suggestions' },
] as const;

// 图名（结论）：从账本现算，不用写死的「整体架构 / 六类数据关系」这类工具名。
export function figureConclusion(key: FigureKey, ledger: Ledger): string {
  if (key === 'features') {
    const total = ledger.features.length;
    if (total === 0) return t('No features yet');
    return tr`${total} feature(s) — see which ones work`;
  }
  if (key === 'context') {
    const total = ledger.nodes.length;
    return total <= 1 ? t('Just getting started') : tr`${total} events led to where it is now`;
  }
  if (key === 'flows') {
    const broken = ledger.flows.reduce(
      (sum, flow) => sum + flow.steps.filter((step) => step.status === '断了').length,
      0,
    );
    return broken > 0 ? tr`${broken} step(s) broken — stuck here` : t('No broken flows yet');
  }
  const hanging = ledger.suggestions.filter((item) => item.status === '待表态' || item.status === '搁置').length;
  const pending = ledger.decisions.filter((item) => item.status === '待定').length;
  const total = hanging + pending;
  return total === 0 ? t('All decided') : tr`${total} thing(s) still undecided`;
}

// 显隐：没数据的问题不画图。项目脉络只要有一个节点就出现（几乎总有）。
export function availableFigures(ledger: Ledger): FigureKey[] {
  const out: FigureKey[] = [];
  if (ledger.features.length > 0) out.push('features');
  if (ledger.nodes.length > 0) out.push('context');
  if (ledger.flows.length > 0) out.push('flows');
  const hanging = ledger.suggestions.some((item) => item.status === '待表态' || item.status === '搁置');
  const pending = ledger.decisions.some((item) => item.status === '待定');
  if (hanging || pending) out.push('pending');
  return out;
}

// 密度档位：按节点数判（项目走了多远最直观）。
// 极简只放脉络图 + 一张补充图，标准四问各一，深度四问全开 + 下钻到分支图/地图。
export type DensityTier = '极简' | '标准' | '深度';

export function densityTier(ledger: Ledger): DensityTier {
  if (ledger.nodes.length <= 5) return '极简';
  if (ledger.nodes.length >= 18) return '深度';
  return '标准';
}

// 按档位裁剪图：小项目不硬凑四张，复杂项目不把辅图塞进首屏。
export function figuresForTier(ledger: Ledger, tier: DensityTier): FigureKey[] {
  const all = availableFigures(ledger);
  if (tier === '极简') {
    if (all.length <= 2) return all;
    const core = all.includes('context') ? ['context' as FigureKey] : all.slice(0, 1);
    const extra = ['features', 'flows', 'pending'].find((key) => all.includes(key as FigureKey));
    return extra ? [...core, extra as FigureKey] : core;
  }
  return all;
}

// 骨架文字：直接用项目登记时写的一句话简介（config.pitch，存项目配置里）。
// 不是 AI 现编的，也不是讲线头的机制说明——这是用户自己写的项目是什么。
// 没写简介时给一句引导，不编内容。
export function projectPitch(ledger: Ledger): string {
  const pitch = ledger.config?.pitch?.trim();
  return pitch && pitch.length > 0 ? pitch : t('This is your project as it stands. Open a card below for details.');
}
