import type { ReactNode } from 'react';

// 活动栏图标：线性 SVG，颜色跟随按钮文字（currentColor），适配暖调配色。
// 每个视图一个图标，另有队列 / 检查器两个抽屉开关。
export type IconName =
  | 'overview'
  | 'features'
  | 'timeline'
  | 'branches'
  | 'map'
  | 'cards'
  | 'suggestions'
  | 'flows'
  | 'figures'
  | 'manual'
  | 'queue'
  | 'inspector';

const PATHS: Record<IconName, ReactNode> = {
  overview: (
    <>
      <rect x="3" y="3" width="7" height="7" rx="1.5" />
      <rect x="14" y="3" width="7" height="7" rx="1.5" />
      <rect x="3" y="14" width="7" height="7" rx="1.5" />
      <rect x="14" y="14" width="7" height="7" rx="1.5" />
    </>
  ),
  features: (
    <>
      <circle cx="12" cy="4.5" r="2" />
      <circle cx="5" cy="19" r="2" />
      <circle cx="19" cy="19" r="2" />
      <path d="M12 6.5 C12 12, 5 12, 5 17" />
      <path d="M12 6.5 C12 12, 19 12, 19 17" />
    </>
  ),
  timeline: (
    <>
      <path d="M3 12 H21" />
      <circle cx="6" cy="12" r="2" />
      <circle cx="12" cy="12" r="2" />
      <circle cx="18" cy="12" r="2" />
    </>
  ),
  branches: (
    <>
      <circle cx="6" cy="5" r="2" />
      <circle cx="6" cy="19" r="2" />
      <circle cx="18" cy="12" r="2" />
      <path d="M6 7 V17" />
      <path d="M6 12 H18" />
    </>
  ),
  map: (
    <>
      <path d="M12 21 C12 21, 5 14.5, 5 9 A7 7 0 0 1 19 9 C19 14.5, 12 21, 12 21 Z" />
      <circle cx="12" cy="9" r="2.5" />
    </>
  ),
  cards: (
    <>
      <rect x="3" y="6" width="13" height="14" rx="2" />
      <path d="M8 6 V4 a2 2 0 0 1 2-2 h9 a2 2 0 0 1 2 2 v12 a2 2 0 0 1-2 2 h-2" />
    </>
  ),
  suggestions: (
    <>
      <path d="M9 18 H15 M10 21 H14" />
      <path d="M12 3 A6 6 0 0 0 8 14 c1 1, 1 2, 1 4 h6 c0-2, 0-3, 1-4 A6 6 0 0 0 12 3 Z" />
    </>
  ),
  flows: (
    <>
      <rect x="2.5" y="9" width="6" height="6" rx="1.5" />
      <rect x="15.5" y="9" width="6" height="6" rx="1.5" />
      <path d="M8.5 12 H15.5" />
      <path d="M13 9.5 L15.5 12 L13 14.5" />
    </>
  ),
  figures: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <circle cx="8.5" cy="9.5" r="1.5" />
      <path d="M4 17 L9.5 11.5 L13 15 L15.5 12.5 L20 17" />
    </>
  ),
  manual: (
    <>
      <path d="M12 6 C10 4.5, 6 4, 3 5 v14 c3-1, 7-.5, 9 1 c2-1.5, 6-2, 9-1 V5 c-3-1, -7-.5-9 1 Z" />
      <path d="M12 6 v14" />
    </>
  ),
  queue: (
    <>
      <path d="M8 6 H21 M8 12 H21 M8 18 H21" />
      <circle cx="4" cy="6" r="1" />
      <circle cx="4" cy="12" r="1" />
      <circle cx="4" cy="18" r="1" />
    </>
  ),
  inspector: (
    <>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M15 4 V20" />
      <path d="M17.5 9 H19.5" />
      <path d="M17.5 13 H19.5" />
    </>
  ),
};

export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  );
}
