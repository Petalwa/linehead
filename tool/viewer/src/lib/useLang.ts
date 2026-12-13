// React 侧订阅语言变化：语言一切换，用到 t() 的组件跟着重渲染。
import { useSyncExternalStore } from 'react';
import { getLang, subscribe, type Lang } from './lang';

export function useLang(): Lang {
  return useSyncExternalStore(subscribe, getLang, getLang);
}
