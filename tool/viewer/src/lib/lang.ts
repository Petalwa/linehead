// 界面语言：默认英文，可切中文，选择存在本机浏览器。
// 只切界面文案；账本里 AI 写入的内容（节点标题、决定、建议、流程、简报）永远原样显示，不翻译。
import { UI_ZH } from './ui-zh';

export type Lang = 'en' | 'zh';

const LANG_KEY = 'thread-lang';
type Listener = () => void;
const listeners = new Set<Listener>();

type SnapshotWindow = Window & { __THREAD_LEDGER__?: { uiLang?: string } };

// 快照导出时会在数据里写 uiLang（'zh' / 'en'），表示这一版锁死语言：
// 中文版界面+内容都中文，英文版都英文。锁死模式下忽略 URL 参数和本地存储，
// 双击哪份就是哪一版，不会再出现英文界面配中文内容。在线查看器没有 uiLang，照旧可切换。
function snapshotLang(): Lang | null {
  try {
    const value = (window as SnapshotWindow).__THREAD_LEDGER__?.uiLang;
    return value === 'zh' || value === 'en' ? value : null;
  } catch {
    return null;
  }
}

export function isLangLocked(): boolean {
  return snapshotLang() !== null;
}

function readLang(): Lang {
  try {
    const locked = snapshotLang();
    if (locked) return locked;
    // URL 参数 ?lang=zh 可预设语言（便于分享链接与自动测试），优先级高于本地存储。
    const fromUrl = new URLSearchParams(window.location.search).get('lang');
    if (fromUrl === 'zh' || fromUrl === 'en') return fromUrl;
    return window.localStorage.getItem(LANG_KEY) === 'zh' ? 'zh' : 'en';
  } catch {
    return 'en';
  }
}

let current: Lang = readLang();

export function getLang(): Lang {
  return current;
}

function applyDocumentLang(value: Lang): void {
  try {
    document.documentElement.lang = value === 'zh' ? 'zh-CN' : 'en';
    document.title = value === 'zh' ? 'Linehead · 项目现状' : 'Linehead · Project Status';
  } catch { /* 忽略 */ }
}

export function setLang(value: Lang): void {
  current = value;
  try { window.localStorage.setItem(LANG_KEY, value); } catch { /* 忽略 */ }
  applyDocumentLang(value);
  listeners.forEach((fn) => fn());
}

// 初始化时同步一次（URL 参数或本地存储可能已把语言设为中文）。
applyDocumentLang(current);

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

// 传静态英文界面文案，中文模式查字典返回中文，没登记的保持英文原样。
export function t(en: string): string {
  return current === 'zh' ? (UI_ZH[en] ?? en) : en;
}

// 标签函数：处理带 ${...} 的动态文案。
// 用法：tr`Feature map: ${n} features`，英文模式原样插值；
// 中文模式用字典里的中文模板 + 同一组插值值重建（模板占位符数量与英文一致）。
export function tr(strings: TemplateStringsArray, ...values: unknown[]): string {
  if (current !== 'zh') {
    // 英文模式：用原始模板插值还原
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += String(values[i]) + strings[i + 1];
    return out;
  }
  const zh = UI_ZH[strings.join('${}')];
  if (!zh) {
    let out = strings[0];
    for (let i = 0; i < values.length; i++) out += String(values[i]) + strings[i + 1];
    return out;
  }
  // 中文模板形如 `节点 · ${} · ${}`（字典里存的是把插值统一成 ${} 的形态），按次序填回值。
  const parts = zh.split('${}');
  let out = parts[0];
  for (let i = 0; i < values.length; i++) out += String(values[i]) + (parts[i + 1] ?? '');
  return out;
}
