import { tr } from './lang';
// 直接关系：给一个选中对象，列出账本登记过的一圈相邻对象。
// 两处复用同一份结果（地图详情浮层 + 右侧检查器），避免两边显示不一致。
// 只反查账本里写死的字段，不推断散文里的牵连；只读，不联网、不改账本。
import type { Ledger } from '../types';
import { buildEdges } from './copy-ai';
import type { Selection } from './selection-context';
import { en, relationEn } from './i18n';

export type RelationGroup = '功能' | '节点' | '流程' | '决定' | '建议';

export interface RelationItem {
  key: string;
  group: RelationGroup;
  label: string;
  detail: string;
  selection: Selection;
}

const GROUP_ORDER: RelationGroup[] = ['功能', '节点', '流程', '决定', '建议'];

function groupOf(kind: string): RelationGroup {
  if (kind === 'feature') return '功能';
  if (kind === 'flow') return '流程';
  if (kind === 'decision') return '决定';
  if (kind === 'suggestion') return '建议';
  return '节点';
}

function keyOf(selection: Selection): string {
  return `${selection.kind}:${selection.id}`;
}

// 对方卡片的「具体一句话」：从账本实体里取最有信息量的字段，让说明不只是重复编号。
function gistOf(ledger: Ledger, kind: string, id: string): string {
  if (kind === 'suggestion') {
    const item = ledger.suggestions.find((value) => value.id === id);
    return item ? tr`claim: "${item.claim}"` : '';
  }
  if (kind === 'decision') {
    const item = ledger.decisions.find((value) => value.id === id);
    return item ? tr`chose: "${item.chose}"` : '';
  }
  if (kind === 'flow') {
    const item = ledger.flows.find((value) => value.id === id);
    if (!item) return '';
    const ok = item.steps.filter((step) => step.status === '能走通').length;
    return tr`${item.steps.length} steps (${ok} working)`;
  }
  if (kind === 'feature') {
    const item = ledger.features.find((value) => value.id === id);
    return item?.note ? tr`note: ${item.note}` : '';
  }
  if (kind === 'node') {
    const item = ledger.nodes.find((value) => String(value.id) === id);
    return item ? `${en(item.status)} · ${en(item.granularity)}` : '';
  }
  return '';
}

// 一条边从某一端看过去的解释：{type} 是账本登记的关系类型，{other} 是对方的名字，{gist} 是对方的具体内容。
function explain(type: string, fromTarget: boolean, other: string, gist: string): string {
  const more = gist ? `; ${gist}` : '';
  const rel = relationEn(type);
  if (fromTarget) {
    switch (type) {
      case '上级': return tr`parent feature ${other}${more}`;
      case '起始于': return tr`feature available since ${other}${more}`;
      case '属于': return tr`this flow belongs to feature ${other}${more}`;
      case '接在': return tr`branches from ${other}${more}`;
      case '合并': return tr`merged from ${other}${more}`;
      case '影响': return tr`this event affects feature ${other}${more}`;
      case '出自': return tr`recorded on: ${other}${more}`;
      default: break;
    }
    if (type.startsWith('第') && type.endsWith('步截至')) return `${rel} ${other}${more}`;
    return `${rel}: ${other}${more}`;
  }
  switch (type) {
    case '上级': return tr`child feature ${other}${more}`;
    case '起始于': return tr`starting point of feature ${other}${more}`;
    case '属于': return tr`feature ${other} has this flow${more}`;
    case '接在': return tr`${other} branches from this${more}`;
    case '合并': return tr`merged by ${other}${more}`;
    case '影响': return tr`affected by ${other}${more}`;
    case '出自': return tr`noted above: ${other}${more}`;
    default: break;
  }
  if (type.startsWith('第') && type.endsWith('步截至')) return tr`used by ${other} (${rel})${more}`;
  return tr`${rel} by ${other}${more}`;
}

// 当前对象在账本里的一圈直接关系，按类型分好组、组内保持原顺序。
export function relationsOf(ledger: Ledger, selection: Selection | null): RelationItem[] {
  if (!selection) return [];
  const target = keyOf(selection);
  const { edges, labels } = buildEdges(ledger);
  const items: RelationItem[] = [];
  const seen = new Set<string>();

  edges.forEach((edge) => {
    const fromTarget = edge.from === target;
    const toTarget = edge.to === target;
    if (!fromTarget && !toTarget) return;

    const otherKey = fromTarget ? edge.to : edge.from;
    if (otherKey === target) return;
    const split = otherKey.indexOf(':');
    const kind = otherKey.slice(0, split);
    const id = otherKey.slice(split + 1);
    if (kind !== 'node' && kind !== 'feature' && kind !== 'flow' && kind !== 'decision' && kind !== 'suggestion') return;
    if (seen.has(otherKey)) return;
    seen.add(otherKey);

    const other = labels.get(otherKey) ?? otherKey;
    const gist = gistOf(ledger, kind, id);
    items.push({
      key: otherKey,
      group: groupOf(kind),
      label: other,
      detail: explain(edge.type, fromTarget, other, gist),
      selection: { kind: kind as Selection['kind'], id },
    });
  });

  // 分组：功能 / 节点 / 流程 / 决定 / 建议，空组不显示。
  return GROUP_ORDER.flatMap((group) => items.filter((item) => item.group === group));
}

// 按类型分组，供界面逐组渲染；组内条数用于决定要不要折起来。
export function groupRelations(items: RelationItem[]): { group: RelationGroup; items: RelationItem[] }[] {
  return GROUP_ORDER
    .map((group) => ({ group, items: items.filter((item) => item.group === group) }))
    .filter((entry) => entry.items.length > 0);
}
