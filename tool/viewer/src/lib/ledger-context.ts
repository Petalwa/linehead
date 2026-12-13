import { createContext } from 'react';
import type { Ledger } from '../types';

// 给 NodeId 用的上下文：拿到账本查编号对应的标题，做到「编号 + 标题 + 可跳详情」。
// 预览模式（快照）里 ledger 是内嵌的，正常模式由 App 从接口读好后提供。
export const LedgerContext = createContext<Ledger | null>(null);
