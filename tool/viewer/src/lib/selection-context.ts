import { createContext } from 'react';

// 全局选中态：所有视图共用同一份「现在看的是哪个对象」，是主从双视图联动的基础。
// id 统一存字符串（节点把数字转成字符串），比较时用 sameSelection，避免 1 和 '1' 对不上。
export type SelectionKind = 'node' | 'feature' | 'flow' | 'decision' | 'suggestion';

export interface Selection {
  kind: SelectionKind;
  id: string;
}

export interface SelectionState {
  selection: Selection | null;
  select: (next: Selection | null) => void;
  // 选中历史：forward/back 沿历史前后移动，回退时用；均由 App 层维护，不落盘。
  back: () => void;
  forward: () => void;
  canBack: boolean;
  canForward: boolean;
}

export const SelectionContext = createContext<SelectionState>({
  selection: null,
  select: () => {},
  back: () => {},
  forward: () => {},
  canBack: false,
  canForward: false,
});

export function sameSelection(a: Selection | null, b: Selection | null): boolean {
  if (!a || !b) return a === b;
  return a.kind === b.kind && String(a.id) === String(b.id);
}
