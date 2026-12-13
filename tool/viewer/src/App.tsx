import { t, tr, getLang, setLang } from './lib/lang';
import { useLang } from './lib/useLang';
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import type { Ledger, ProjectSummary, ProjectsResponse } from './types';
import { LedgerContext } from './lib/ledger-context';
import { SelectionContext, sameSelection, type Selection } from './lib/selection-context';
import QueuePanel from './components/QueuePanel';
import Inspector from './components/Inspector';
import Overview from './pages/Overview';
import Features from './pages/Features';
import Timeline from './pages/Timeline';
import BranchMap from './pages/BranchMap';
import MapView from './pages/Map';
import Cards from './pages/Cards';
import Suggestions from './pages/Suggestions';
import Flows from './pages/Flows';
import Figures from './pages/Figures';
import Manual from './pages/Manual';
import Icon, { type IconName } from './components/Icons';
import GlobalSearch from './components/GlobalSearch';
import BrandMark from './components/BrandMark';
import LineheadWordmark from './components/LineheadWordmark';

// label 存英文原文，渲染时经 t() 取值，这样切换语言能即时更新。
const TABS = [
  { key: 'overview', label: t('Overview'), icon: 'overview' },
  { key: 'features', label: t('Features'), icon: 'features' },
  { key: 'timeline', label: t('Timeline'), icon: 'timeline' },
  { key: 'branches', label: t('Branches'), icon: 'branches' },
  { key: 'map', label: t('Map'), icon: 'map' },
  { key: 'cards', label: t('Decision cards'), icon: 'cards' },
  { key: 'suggestions', label: t('Suggestions'), icon: 'suggestions' },
  { key: 'flows', label: t('Flows'), icon: 'flows' },
  { key: 'figures', label: t('Figures'), icon: 'figures' },
  { key: 'manual', label: t('Guide'), icon: 'manual' },
] as const satisfies readonly { key: string; label: string; icon: IconName }[];

// 抽屉开合与侧栏宽度只存在本机浏览器，不动账本。
const QUEUE_OPEN_KEY = 'thread-queue-open';
const INSP_OPEN_KEY = 'thread-inspector-open';
const QUEUE_W_KEY = 'thread-queue-width';
const INSP_W_KEY = 'thread-inspector-width';
const DEFAULT_QUEUE_W = 280;
const DEFAULT_INSP_W = 300;

function readFlag(key: string, fallback: boolean): boolean {
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? fallback : raw === '1';
  } catch {
    return fallback;
  }
}

function readWidth(key: string, fallback: number): number {
  try {
    const value = Number(window.localStorage.getItem(key));
    return Number.isFinite(value) && value >= 180 && value <= 560 ? value : fallback;
  } catch {
    return fallback;
  }
}

// 拖拽调宽：按下手柄后监听鼠标移动，把宽度写回 state 与 localStorage；最小 180px、最大 560px。
function useResizer(key: string, initial: number) {
  const [width, setWidth] = useState(() => readWidth(key, initial));
  const start = (event: ReactMouseEvent<HTMLDivElement>) => {
    event.preventDefault();
    const originX = event.clientX;
    const originW = width;
    const onMove = (move: MouseEvent) => {
      const next = Math.max(180, Math.min(560, originW + move.clientX - originX));
      setWidth(next);
      // 拖拽时鼠标已离开手柄，手柄的 onMouseUp 收不到，所以这里直接存。
      try { window.localStorage.setItem(key, String(next)); } catch { /* 忽略 */ }
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      document.body.style.userSelect = '';
    };
    document.body.style.userSelect = 'none';
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };
  return { width, start };
}

type TabKey = (typeof TABS)[number]['key'];

// 活动栏三组：同一批数据的不同看法放一起；只靠悬停提示组名，不常显文字。
const TAB_GROUPS: { label: string; keys: TabKey[] }[] = [
  { label: t('Current state'), keys: ['overview', 'features', 'flows', 'figures'] },
  { label: t('History'), keys: ['timeline', 'branches', 'map'] },
  { label: t('Reference'), keys: ['cards', 'suggestions', 'manual'] },
];

function parseHash(): { tab: TabKey; detail: string | null } {
  const parts = window.location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
  const tab = TABS.some((item) => item.key === parts[0]) ? (parts[0] as TabKey) : 'overview';
  return { tab, detail: parts[1] ?? null };
}

// 选中对象的类型在哪些页有意义：切到不匹配的页时清掉选中，避免检查器留着上一页的对象。
const KIND_TABS: Record<Selection['kind'], TabKey[]> = {
  node: ['timeline', 'branches', 'map'],
  feature: ['features'],
  flow: ['flows'],
  decision: ['cards'],
  suggestion: ['suggestions'],
};
const selectionFitsTab = (value: Selection, tab: TabKey) => KIND_TABS[value.kind].includes(tab);

type SnapshotWindow = Window & { __THREAD_LEDGER__?: Ledger };

export default function App() {
  // 订阅语言变化，切换时整棵界面重渲染（账本数据不受影响）。
  useLang();
  const embedded = (window as SnapshotWindow).__THREAD_LEDGER__ ?? null;
  const [tab, setTab] = useState<TabKey>(() => parseHash().tab);
  const [detail, setDetail] = useState<string | null>(() => parseHash().detail);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [ledger, setLedger] = useState<Ledger | null>(embedded);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  // 滚动位置记忆：每个视图记住自己滚到哪，切走再回来接着看，不被拉回顶部。
  // 存在内存里（按视图分组），换项目/刷新不保留，避免旧位置对新账本错位。
  const scrollMemo = useRef<Record<string, number>>({});
  const mainRef = useRef<HTMLElement>(null);
  // 地图全屏沉浸：只影响界面布局，账本、选中态与关系数据都不动。
  const [fullscreen, setFullscreen] = useState(false);
  // 抽屉开合：默认收起，让主视图尽可能大；开关状态存本机。
  const [queueOpen, setQueueOpen] = useState(() => readFlag(QUEUE_OPEN_KEY, false));
  const [inspOpen, setInspOpen] = useState(() => readFlag(INSP_OPEN_KEY, false));
  // 说明书页没有可列的条目，队列抽屉在这一页无意义：收起并禁用按钮，避免显示「目录 0」空抽屉。
  const queueAvailable = tab !== 'manual';
  const setQueue = (open: boolean) => {
    setQueueOpen(open);
    try { window.localStorage.setItem(QUEUE_OPEN_KEY, open ? '1' : '0'); } catch { /* 忽略 */ }
  };
  const queueResizer = useResizer(QUEUE_W_KEY, DEFAULT_QUEUE_W);
  const inspResizer = useResizer(INSP_W_KEY, DEFAULT_INSP_W);
  const toggleQueue = () => setQueue(!queueOpen);
  const toggleInsp = () =>
    setInspOpen((value) => {
      try { window.localStorage.setItem(INSP_OPEN_KEY, value ? '0' : '1'); } catch { /* 忽略 */ }
      return !value;
    });
  // 选中历史：只记「用户主动选了某个对象」，供地图点关系 / 前进后退回退用。
  // 切页、换项目、从编号进来这些导航动作不记；关闭详情（next=null）也不记。
  // 用 ref 存栈，键盘 / 侧键监听才能拿到最新指针，不被闭包困住。
  const historyRef = useRef<Selection[]>([]);
  const historyIndexRef = useRef(-1);
  const [historyFlags, setHistoryFlags] = useState({ canBack: false, canForward: false });
  const syncHistoryFlags = () => {
    setHistoryFlags({
      canBack: historyIndexRef.current > 0,
      canForward: historyIndexRef.current < historyRef.current.length - 1,
    });
  };
  const pushHistory = (next: Selection) => {
    const tip = historyRef.current[historyIndexRef.current];
    if (tip && sameSelection(tip, next)) return;
    // 在历史中途选了新对象：丢掉后面的分支，再接上，跟浏览器前进后退一致。
    const items = [...historyRef.current.slice(0, historyIndexRef.current + 1), next];
    historyRef.current = items;
    historyIndexRef.current = items.length - 1;
    syncHistoryFlags();
  };
  // 选中对象时自动展开检查器抽屉；清空选中（如关掉地图浮层）时一并收起，不让空抽屉白占宽度。
  const selectWithInspector = useCallback((next: Selection | null) => {
    setSelection(next);
    setInspOpen(Boolean(next));
    if (next) pushHistory(next);
  }, []);
  const back = useCallback(() => {
    if (historyIndexRef.current <= 0) return;
    historyIndexRef.current -= 1;
    const next = historyRef.current[historyIndexRef.current];
    setSelection(next);
    setInspOpen(true);
    syncHistoryFlags();
  }, []);
  const forward = useCallback(() => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    historyIndexRef.current += 1;
    const next = historyRef.current[historyIndexRef.current];
    setSelection(next);
    setInspOpen(true);
    syncHistoryFlags();
  }, []);

  // 前进后退：Alt + ← / → 与鼠标侧键 X1 / X2（mousedown 的 button 3 / 4）。
  // 两个组合默认都是浏览器「上一页 / 下一页」，必须 preventDefault 拦下来，否则会跳出本工具。
  useEffect(() => {
    const isTyping = (target: EventTarget | null) => {
      const element = target as HTMLElement | null;
      return Boolean(element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.isContentEditable));
    };
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || isTyping(event.target)) return;
      if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
      else if (event.key === 'ArrowRight') { event.preventDefault(); forward(); }
    };
    const onMouse = (event: MouseEvent) => {
      if (isTyping(event.target)) return;
      if (event.button === 3) { event.preventDefault(); back(); }
      else if (event.button === 4) { event.preventDefault(); forward(); }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onMouse);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onMouse);
    };
  }, [back, forward]);
  // 切页时保存当前视图滚动位置、回来时恢复。用 rAF 等新视图渲染完再恢复，避免抢在内容前面。
  useEffect(() => {
    const element = mainRef.current;
    if (!element) return;
    const key = tab;
    const onScroll = () => { scrollMemo.current[key] = element.scrollTop; };
    element.addEventListener('scroll', onScroll, { passive: true });
    const frame = window.requestAnimationFrame(() => {
      element.scrollTop = scrollMemo.current[key] ?? 0;
    });
    return () => {
      element.removeEventListener('scroll', onScroll);
      window.cancelAnimationFrame(frame);
    };
  }, [tab]);

  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [projectRoot, setProjectRoot] = useState<string | null>(null);
  const [defaultRoot, setDefaultRoot] = useState<string | null>(null);
  // 活动栏自绘提示：原生 title 要等约 1 秒，这里鼠标一停就显示，组名 + 视图名一起给出。
  const [tip, setTip] = useState<{ label: string; top: number; left: number } | null>(null);
  const showTip = (event: { currentTarget: HTMLElement }, label: string) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setTip({ label, top: rect.top + rect.height / 2, left: rect.right + 10 });
  };
  const hideTip = () => setTip(null);

  useEffect(() => {
    const onHash = () => {
      const next = parseHash();
      setTab(next.tab);
      setDetail(next.detail);
      setFullscreen(false);
      if (next.tab === 'manual') setQueue(false);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // 全屏时按 Esc 退出，避免困在沉浸模式里。
  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullscreen]);

  // 从编号跳转进来时，让检查器也跟着选中那个对象（主从联动）。
  useEffect(() => {
    if (!detail) return;
    if (tab === 'timeline' || tab === 'branches' || tab === 'map') {
      setSelection({ kind: 'node', id: String(detail) });
    } else if (tab === 'features') {
      setSelection({ kind: 'feature', id: detail });
    }
  }, [tab, detail]);

  useEffect(() => {
    if (embedded) return;
    let alive = true;
    fetch('/api/projects')
      .then((response) => (response.ok ? (response.json() as Promise<ProjectsResponse>) : null))
      .then((data) => {
        if (!alive || !data) return;
        setProjects(data.projects ?? []);
        setDefaultRoot(data.defaultRoot);
        const saved = window.localStorage.getItem('thread-project');
        const known = (data.projects ?? []).some((item) => item.root === saved);
        setProjectRoot(known && saved ? saved : data.defaultRoot);
      })
      .catch(() => {
        // 项目列表读不到就只显示当前项目
      });
    return () => {
      alive = false;
    };
  }, [embedded]);

  useEffect(() => {
    if (embedded) return;
    let alive = true;
    setError('');
    setLoading(true);
    // 默认项目直接读 /api/ledger，避免把非 ASCII 路径塞进查询串。
    const query =
      projectRoot && projectRoot !== defaultRoot
        ? `?project=${encodeURIComponent(projectRoot)}`
        : '';
    fetch(`/api/ledger${query}`)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json() as Promise<Ledger>;
      })
      .then((data) => {
        if (alive) {
          setLedger(data);
          setLoading(false);
        }
      })
      .catch((err: Error) => {
        if (alive) {
          setError(tr`Could not load the ledger: ${err.message}`);
          setLoading(false);
        }
      });
    return () => {
      alive = false;
    };
  }, [reloadKey, projectRoot, defaultRoot, embedded]);

  const switchProject = (root: string) => {
    setProjectRoot(root);
    window.localStorage.setItem('thread-project', root);
    setSelection(null);
  };

  const go = (key: TabKey) => {
    window.location.hash = `#/${key}`;
    setTab(key);
    setDetail(null);
    setFullscreen(false);
    if (key === 'manual') setQueue(false);
    // 纯切页：上一个页面的对象留在新页会误导，类型不匹配就清掉并收起检查器。
    setSelection((current) => {
      if (current && !selectionFitsTab(current, key)) {
        setInspOpen(false);
        return null;
      }
      return current;
    });
  };

  const openFeature = (id: string | null) => {
    window.location.hash = id ? `#/features/${id}` : '#/features';
    setTab('features');
    setDetail(id);
  };

  const navigateTo = (nextTab: string, id?: string) => {
    const key = nextTab as TabKey;
    window.location.hash = id ? `#/${nextTab}/${id}` : `#/${nextTab}`;
    setTab(key);
    setDetail(id ?? null);
    setFullscreen(false);
    if (key === 'manual') setQueue(false);
    // 带 id 的跳转目标是匹配类型（不清）；无 id 且类型不匹配时清掉旧选中。
    if (!id) {
      setSelection((current) => {
        if (current && !selectionFitsTab(current, key)) {
          setInspOpen(false);
          return null;
        }
        return current;
      });
    }
  };

  // 点左侧队列条目：跳到该对象所属的视图并定位，同时右侧检查器显示详情。
  const openSelection = (next: Selection) => {
    selectWithInspector(next);
    const target: Record<Selection['kind'], string> = {
      node: 'timeline',
      feature: 'features',
      flow: 'flows',
      decision: 'cards',
      suggestion: 'suggestions',
    };
    navigateTo(target[next.kind], next.id);
  };

  const selectionValue = useMemo(
    () => ({
      selection,
      select: selectWithInspector,
      back,
      forward,
      canBack: historyFlags.canBack,
      canForward: historyFlags.canForward,
    }),
    [selection, selectWithInspector, back, forward, historyFlags],
  );

  return (
    <LedgerContext.Provider value={ledger}>
      <SelectionContext.Provider value={selectionValue}>
        <div className={`app-shell ${fullscreen ? 'is-fullscreen' : ''}`}>
          <nav className="activity-bar" aria-label={t("View switcher")}>
            {/* 视图按钮单独放进可滚动区，抽屉按钮留在固定区：矮窗口下即使视图放不下，抽屉入口也始终可见可点。 */}
            <div className="activity-scroll">
              {TAB_GROUPS.map((group, groupIndex) => (
              <div
                key={group.label}
                className={`activity-group ${groupIndex > 0 ? 'is-separated' : ''}`}
                role="group"
                aria-label={t(group.label)}
              >
                {group.keys.map((key) => {
                  const item = TABS.find((entry) => entry.key === key);
                  if (!item) return null;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`activity-item ${tab === item.key ? 'is-active' : ''}`}
                      onClick={() => { go(item.key); hideTip(); }}
                      onMouseEnter={(event) => showTip(event, `${t(group.label)} · ${t(item.label)}`)}
                      onMouseLeave={hideTip}
                      onFocus={(event) => showTip(event, `${t(group.label)} · ${t(item.label)}`)}
                      onBlur={hideTip}
                      aria-label={`${t(group.label)} · ${t(item.label)}`}
                    >
                      <Icon name={item.icon as IconName} />
                    </button>
                  );
                })}
              </div>
              ))}
            </div>
            <div className="activity-group activity-drawers">
              <button
                type="button"
                className={`activity-item ${queueOpen && queueAvailable ? 'is-active' : ''}`}
                onClick={() => { if (!queueAvailable) return; toggleQueue(); hideTip(); }}
                disabled={!queueAvailable}
                onMouseEnter={(event) => showTip(event, !queueAvailable ? t('No queue on the Guide page') : queueOpen ? t('Collapse queue') : t('Expand queue'))}
                onMouseLeave={hideTip}
                onFocus={(event) => showTip(event, !queueAvailable ? t('No queue on the Guide page') : queueOpen ? t('Collapse queue') : t('Expand queue'))}
                onBlur={hideTip}
                aria-label={!queueAvailable ? t('No queue on the Guide page') : queueOpen ? t('Collapse queue') : t('Expand queue')}
                aria-pressed={queueOpen && queueAvailable}
              >
                <Icon name="queue" />
              </button>
              <button
                type="button"
                className={`activity-item ${inspOpen ? 'is-active' : ''}`}
                onClick={() => { toggleInsp(); hideTip(); }}
                onMouseEnter={(event) => showTip(event, inspOpen ? t('Collapse inspector') : t('Expand inspector'))}
                onMouseLeave={hideTip}
                onFocus={(event) => showTip(event, inspOpen ? t('Collapse inspector') : t('Expand inspector'))}
                onBlur={hideTip}
                aria-label={inspOpen ? t('Collapse inspector') : t('Expand inspector')}
                aria-pressed={inspOpen}
              >
                <Icon name="inspector" />
              </button>
            </div>
          </nav>
          {tip && !fullscreen ? (
            <div className="activity-tip" role="tooltip" style={{ top: tip.top, left: tip.left }}>
              {tip.label}
            </div>
          ) : null}

          <div className="workspace">
            <header className="workspace-top">
              <div className="brand">
                <span className="brand-mark"><BrandMark size={26} /><span className="brand-word"><LineheadWordmark /></span></span>
                <span className="brand-sub">{embedded ? t('Project status · read-only snapshot') : t('Project status · read-only')}</span>
              </div>
              <GlobalSearch ledger={ledger} onPick={openSelection} />
              <button
                className="ghost-button lang-toggle"
                type="button"
                onClick={() => setLang(getLang() === 'zh' ? 'en' : 'zh')}
                aria-label={getLang() === 'zh' ? 'Switch to English' : '切换到中文'}
                title={getLang() === 'zh' ? 'Interface only; ledger content stays as written' : '只切换界面；账本内容保持原样'}
              >
                {getLang() === 'zh' ? 'EN' : '中文'}
              </button>
              {embedded ? null : (
                <div className="topbar-actions">
                  {projects.length > 1 ? (
                    <label className="project-switch">
                      <span className="muted small">{t("Project")}</span>
                      <select value={projectRoot ?? ''} onChange={(event) => switchProject(event.target.value)}>
                        {projects.map((project) => (
                          <option key={project.root} value={project.root}>
                            {project.name}
                            {project.exists ? tr` · ${project.nodeCount} nodes` : t(' · no ledger')}
                          </option>
                        ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    className="ghost-button"
                    onClick={() => setReloadKey((key) => key + 1)}
                    disabled={loading}
                    aria-busy={loading}
                  >
                    {loading ? t('Loading…') : t('Reload')}
                  </button>
                </div>
              )}
            </header>

            <div className={`workspace-body ${queueOpen && queueAvailable ? 'has-queue' : ''} ${inspOpen ? 'has-inspector' : ''}`}>
              {ledger && queueOpen && queueAvailable ? (
                <>
                  <div className="drawer" style={{ width: queueResizer.width }}>
                    <QueuePanel ledger={ledger} tab={tab} onOpen={openSelection} onClose={toggleQueue} />
                  </div>
                  <div
                    className="resize-handle"
                    role="separator"
                    aria-orientation="vertical"
                    onMouseDown={queueResizer.start}
                    title={t("Drag to resize the queue")}
                  />
                </>
              ) : null}

              <main className="main-pane" ref={mainRef}>
                {error ? <div className="banner banner-error">{error}</div> : null}
                {ledger?.loadErrors?.length ? (
                  <div className="banner banner-warn">
                    {ledger.loadErrors.length} file(s) could not be read:
                    {ledger.loadErrors.map((item) => (
                      <div key={item.file}>
                        {item.file}：{item.message}
                      </div>
                    ))}
                  </div>
                ) : null}

                {!ledger && !error ? <div className="loading">{t("Reading the ledger…")}</div> : null}
                {ledger && tab === 'overview' ? (
                  <Overview
                    ledger={ledger}
                    onOpenFeature={openFeature}
                    onNavigate={navigateTo}
                    projectKey={projectRoot}
                    snapshot={Boolean(embedded)}
                  />
                ) : null}
                {ledger && tab === 'features' ? (
                  <Features ledger={ledger} selectedId={detail} onSelect={openFeature} onNavigate={navigateTo} projectKey={projectRoot} />
                ) : null}
                {ledger && tab === 'timeline' ? <Timeline ledger={ledger} highlightId={detail ? Number(detail) : null} projectKey={projectRoot} /> : null}
                {ledger && tab === 'branches' ? <BranchMap ledger={ledger} projectKey={projectRoot} /> : null}
                {ledger && tab === 'map' ? (
                  <MapView
                    ledger={ledger}
                    projectKey={projectRoot ?? 'snapshot'}
                    highlightId={detail ? Number(detail) : null}
                    fullscreen={fullscreen}
                    onToggleFullscreen={() => setFullscreen((value) => !value)}
                  />
                ) : null}
                {ledger && tab === 'cards' ? <Cards ledger={ledger} highlightId={detail} projectKey={projectRoot} /> : null}
                {ledger && tab === 'suggestions' ? <Suggestions ledger={ledger} highlightId={detail} projectKey={projectRoot} /> : null}
                {ledger && tab === 'flows' ? <Flows ledger={ledger} highlightId={detail} projectKey={projectRoot} /> : null}
                {ledger && tab === 'figures' ? <Figures ledger={ledger} /> : null}
                {tab === 'manual' ? <Manual projectKey={projectRoot} /> : null}
              </main>

              {ledger && inspOpen ? (
                <>
                  <div
                    className="resize-handle"
                    role="separator"
                    aria-orientation="vertical"
                    onMouseDown={inspResizer.start}
                    title={t("Drag to resize the inspector")}
                  />
                  <div className="drawer" style={{ width: inspResizer.width }}>
                    <Inspector ledger={ledger} onNavigate={navigateTo} onClose={toggleInsp} />
                  </div>
                </>
              ) : null}
            </div>

            <footer className="status-bar">
              <span>{t('Cards are notes, not instructions.')}</span>
              {ledger ? (
                <span>
                  {tr`${ledger.nodes.length} nodes · ${ledger.features.length} features · ${ledger.flows.length} flows`}
                </span>
              ) : null}
            </footer>
          </div>
        </div>
      </SelectionContext.Provider>
    </LedgerContext.Provider>
  );
}
