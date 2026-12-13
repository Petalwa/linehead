import { useEffect } from 'react';

// 从队列/检查器跳到某个视图后，把对应条目滚到可见处。
// 各页面给条目挂 data-anchor="<编号>"，这里按编号找到它并滚动。
export function useAnchorScroll(id: string | null | undefined) {
  useEffect(() => {
    if (!id) return;
    // 等一帧，确保目标条目已渲染（搜索/筛选可能刚变化）。
    const timer = window.setTimeout(() => {
      const target = document.querySelector(`[data-anchor="${id}"]`);
      if (target) target.scrollIntoView({ block: 'center', behavior: 'smooth' });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [id]);
}
