// 枚举显示映射层：账本里的枚举值（状态、类型、粒度等）是数据契约，保持中文原样不动，
// 只在界面显示时按当前语言映射：英文模式转英文，中文模式显示中文原值。
// 自由文本（标题、决定内容、功能名等是用户写的内容）不翻译。
import { getLang } from './lang';

// 状态 / 类型 / 粒度等枚举：中文原值 → 英文显示
const ENUM_EN: Record<string, string> = {
  // 节点类型
  决定: 'Decision',
  实验: 'Experiment',
  发布: 'Release',
  发现: 'Discovery',
  // 粒度
  里程碑: 'Milestone',
  事项: 'Item',
  细节: 'Detail',
  // 节点状态
  进行中: 'In progress',
  完成: 'Done',
  放弃: 'Abandoned',
  // 决定状态
  待定: 'Undecided',
  已定: 'Decided',
  已被取代: 'Superseded',
  // 建议状态
  待表态: 'Awaiting response',
  已采纳: 'Accepted',
  默认采用: 'Auto-adopted',
  搁置: 'Parked',
  已拒绝: 'Rejected',
  // 流程步骤状态
  能走通: 'Working',
  断了: 'Broken',
  半成品: 'Partial',
  未验证: 'Unverified',
};

// 把一个枚举值按当前语言显示；中文模式直接返回中文原值，英文模式转英文。
export function en(value: string | undefined | null): string {
  if (value == null) return '';
  if (getLang() === 'zh') return value;
  return ENUM_EN[value] ?? value;
}

// 关系类型（地图连线 / 复制给 AI 的关系描述用），中文原值 → 英文
const RELATION_EN: Record<string, string> = {
  上级: 'parent of',
  起始于: 'starts at',
  属于: 'belongs to',
  接在: 'branches from',
  合并: 'merged from',
  影响: 'affects',
  出自: 'comes from',
};

export function relationEn(value: string): string {
  if (getLang() === 'zh') return value;
  if (value.startsWith('第') && value.endsWith('步截至')) {
    const step = value.slice(1, -3);
    return `step ${step} as of`;
  }
  return RELATION_EN[value] ?? value;
}

// 关系分组标题（功能/节点/流程/决定/建议）显示成英文；内部 key 仍是中文，不动数据结构。
const GROUP_EN: Record<string, string> = {
  功能: 'Features',
  节点: 'Events',
  流程: 'Flows',
  决定: 'Decisions',
  建议: 'Suggestions',
};

export function groupEn(value: string): string {
  if (getLang() === 'zh') return value;
  return GROUP_EN[value] ?? value;
}

// 卡片筛选等的通用显示词（内部值仍是中文，只翻显示）
const WORD_EN: Record<string, string> = {
  全部: 'All',
  决定卡: 'Decisions',
  建议卡: 'Suggestions',
  编号: 'ID',
  状态: 'Status',
  证据节点: 'Evidence event',
  想要: 'Wanted',
  选了: 'Chose',
  否掉了: 'Rejected',
  推翻条件: 'Restart condition',
  和焦点有关吗: 'Related to the focus?',
  多几个要维护的: 'More to maintain?',
  更小的试法: 'Smaller test',
  以前拒绝过吗: 'Rejected before?',
};

export function wordEn(value: string): string {
  if (getLang() === 'zh') return value;
  return WORD_EN[value] ?? en(value);
}
