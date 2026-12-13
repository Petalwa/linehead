import { useEffect, useRef, useState } from 'react';

// 列表偏好：搜索词、筛选、排序都放本机浏览器，按「项目 + 页面」分开存。
// 切走再回来能接着找，换项目不串味；只影响界面，不碰账本数据。
const PREFIX = 'thread-list-prefs';

const keyOf = (project: string | null | undefined, page: string) =>
  `${PREFIX}:${project ?? 'snapshot'}:${page}`;

export function useListPrefs<T extends Record<string, unknown>>(
  project: string | null | undefined,
  page: string,
  initial: T,
): [T, (patch: Partial<T>) => void] {
  const key = keyOf(project, page);
  const initialRef = useRef(initial);
  const [prefs, setPrefs] = useState<T>(() => {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? { ...initialRef.current, ...(JSON.parse(raw) as Partial<T>) } : initialRef.current;
    } catch {
      return initialRef.current;
    }
  });

  // 换项目时重新读该项目的偏好，不带过来。
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(key);
      setPrefs(raw ? { ...initialRef.current, ...(JSON.parse(raw) as Partial<T>) } : initialRef.current);
    } catch {
      setPrefs(initialRef.current);
    }
  }, [key]);

  const update = (patch: Partial<T>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* 忽略 */ }
      return next;
    });
  };
  return [prefs, update];
}
