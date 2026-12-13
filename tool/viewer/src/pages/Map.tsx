import { t, tr } from '../lib/lang';
// 游戏地图式分支图（A-14）：在一张可缩放平移的 SVG 画布上，把节点/功能摆成地图。
// 交互参照 GTA6 地图：缩远时聚成带数量的标记、点标记放大、点节点才出详情卡；
// 标记与文字按屏幕像素反向缩放，缩放时不会缩成一个看不清的点。
import { useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { Ledger, ThreadNode, Feature } from '../types';
import { en } from '../lib/i18n';
import { Section, StatusBadge } from '../components/Badges';
import { buildEdges } from '../lib/copy-ai';
import { SelectionContext, type Selection } from '../lib/selection-context';
import { wrapTitle } from '../lib/wrap-title';
import DirectRelations from '../components/DirectRelations';
import ObjectPopup from '../components/ObjectPopup';

// 地图上的标记键形如 node:12 / feature:FT-01 / flow:F-01，转成全局选中态。
function selectionFromKey(key: string | null): Selection | null {
  if (!key) return null;
  const split = key.indexOf(':');
  const kind = key.slice(0, split);
  const id = key.slice(split + 1);
  if (kind !== 'node' && kind !== 'feature' && kind !== 'flow') return null;
  return { kind, id };
}

// 标记存在浏览器本地（P-F 定案）：不碰账本、不联网、不外传；按项目命名空间隔离。
type Mark = { color: string; note: string };
type MarkMap = Record<string, Mark>;
const MARK_COLORS = ['#c92a2a', '#e8590c', '#3b5bdb', '#2b8a3e', '#5f3dc4', '#a15c00'];
const marksKey = (project: string) => `thread-map-marks:${project}`;
// 点关系的行为模式：弹详情小卡（默认，不动视野）/ 跳转飞过去，存本机、按项目隔离。
const linkModeKey = (project: string) => `thread-map-link-mode:${project}`;
type LinkMode = 'popup' | 'jump';

// 主线布局模式：直线（默认，从左到右按编号）/ 螺旋（像蜗牛壳，节点多时省横向拖动）。
// 存本机、按项目隔离，和「点关系」模式同一套做法，不碰账本、不外传。
type LayoutMode = 'line' | 'spiral';
const layoutModeKey = (project: string) => `thread-map-layout-mode:${project}`;
function loadLayoutMode(project: string): LayoutMode {
  try {
    return window.localStorage.getItem(layoutModeKey(project)) === 'spiral' ? 'spiral' : 'line';
  } catch {
    return 'line';
  }
}
function saveLayoutMode(project: string, mode: LayoutMode) {
  try {
    window.localStorage.setItem(layoutModeKey(project), mode);
  } catch {
    // 隐私模式等不让存：只保留本次会话。
  }
}

function loadLinkMode(project: string): LinkMode {
  try {
    return window.localStorage.getItem(linkModeKey(project)) === 'jump' ? 'jump' : 'popup';
  } catch {
    return 'popup';
  }
}
function saveLinkMode(project: string, mode: LinkMode) {
  try {
    window.localStorage.setItem(linkModeKey(project), mode);
  } catch {
    // 隐私模式等不让存：只保留本次会话。
  }
}

// 视图筛选（D-52）：用户可以「选点看关系」（自己挑几个节点，保持原位、只看它们之间的线）
// 和「隐藏节点」；功能改成可显隐的开关。三种状态都只影响显示，不碰账本，按项目存本机。
type ViewFilter = { picked: string[]; hidden: string[]; hideFeatures: boolean };
const viewFilterKey = (project: string) => `thread-map-view-filter:${project}`;
function loadViewFilter(project: string): ViewFilter {
  try {
    const raw = window.localStorage.getItem(viewFilterKey(project));
    const parsed = raw ? JSON.parse(raw) : {};
    const clean = (value: unknown): string[] =>
      Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
    return {
      picked: clean(parsed?.picked),
      hidden: clean(parsed?.hidden),
      hideFeatures: parsed?.hideFeatures === true,
    };
  } catch {
    return { picked: [], hidden: [], hideFeatures: false };
  }
}
function saveViewFilter(project: string, filter: ViewFilter) {
  try {
    window.localStorage.setItem(viewFilterKey(project), JSON.stringify(filter));
  } catch {
    // 隐私模式等不让存：只保留本次会话。
  }
}

// 聚拢来源（D-52）：auto = 点节点后自动沿关系取邻居；picked = 用户选中的点；
// null = 不聚拢（保持整张地图的原始位置）。两者互斥，存内存不进账本。
type GatherSource = 'auto' | 'picked' | null;

// 聚拢总开关：默认关，点节点只出详情；开了以后点节点会自动沿关系取邻居作聚拢图。
const gatherOnKey = (project: string) => `thread-map-gather-on:${project}`;
function loadGatherOn(project: string): boolean {
  try {
    return window.localStorage.getItem(gatherOnKey(project)) === 'true';
  } catch {
    return false;
  }
}
function saveGatherOn(project: string, on: boolean) {
  try {
    window.localStorage.setItem(gatherOnKey(project), on ? 'true' : 'false');
  } catch {
    // 隐私模式等不让存：只保留本次会话。
  }
}

function loadMarks(project: string): MarkMap {
  try {
    const raw = window.localStorage.getItem(marksKey(project));
    return raw ? (JSON.parse(raw) as MarkMap) : {};
  } catch {
    return {};
  }
}
function saveMarks(project: string, marks: MarkMap) {
  try {
    window.localStorage.setItem(marksKey(project), JSON.stringify(marks));
  } catch {
    // 隐私模式等不让存的情况：只保留本次会话，不打断使用。
  }
}

// 节点状态色：沿用分支图的取值，卡片左侧色条用它编码状态。
const FILL: Record<string, string> = { 完成: 'var(--done)', 进行中: 'var(--doing)', 放弃: 'var(--muted)' };
// 屏幕上一个画布单位超过这个倍数就聚合：跟 GTA6 缩到全国视野时分组是一个道理。
const CLUSTER_SCALE = 2.4;

type Point = { x: number; y: number; key: string; label: string; title: string; isBranch?: boolean; fork?: number; isFeature?: boolean };
type StructEdge = { from: string; to: string; kind: string };
type Cluster = { key: string; x: number; y: number; points: Point[]; title: string };

// 螺旋模式的参数：主线走一条连续的阿基米德螺线 r = a + b·θ，节点按等弧长落在线上。
// 等弧长保证相邻节点间距一致；半径随弧长平方根增长，节点再多也只缓慢变大，能一屏装下。
// 这组参数是按主账本 18 节点实测挑的：约 2.4 圈、螺线块约 890×870，
// 节点在默认视野下屏幕间距约 147px（卡片宽 132px），不会互相盖住标题。
const SPIRAL_A = 300;    // 起始半径（放大后中心留出空区放功能卡，功能就嵌在蜗牛壳中心）
const SPIRAL_B = 30;     // 半径增长系数（决定每圈向外扩多少）
const SPIRAL_STEP = 260; // 相邻节点沿曲线的间距（画布单位）
// 功能卡相对主线卡的缩放：嵌在中心空区，0.75 尺寸仍能读清标题、又不压到内圈主线。
const FEATURE_CARD_SCALE = 0.75;
// 功能环半径占起始半径的比例：功能在中心空区里排成一圈。
const FEATURE_RING_RATIO = 0.45;
// 聚拢视图的简单布局（D-52）：节点一条线、功能一条线，一行放不下就换行。
// 固定画布单位间距 + 视野自动 fit 到这条线，卡片保持屏幕可读大小；不再按跳数排环形两圈。
const GATHER_GAP_X = 190;
const GATHER_GAP_Y = 150;
const GATHER_PER_ROW = 7;

// 螺线从 0 到 theta 的弧长，中点法数值积分。
function spiralArc(theta: number): number {
  const steps = Math.max(1, Math.ceil(theta * 40));
  const dt = theta / steps;
  let sum = 0;
  for (let i = 0; i < steps; i += 1) {
    const t = (i + 0.5) * dt;
    const r = SPIRAL_A + SPIRAL_B * t;
    sum += Math.sqrt(r * r + SPIRAL_B * SPIRAL_B) * dt;
  }
  return sum;
}

// 给定目标弧长，二分反解对应的角度；这样每个节点落点间距一致。
function spiralThetaFor(arc: number): number {
  if (arc <= 0) return 0;
  let lo = 0;
  let hi = 1;
  while (spiralArc(hi) < arc) hi *= 2;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    if (spiralArc(mid) < arc) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

// 螺线上某角度处的坐标。
function spiralXY(theta: number, cx: number, cy: number) {
  const r = SPIRAL_A + SPIRAL_B * theta;
  return { x: cx + r * Math.cos(theta), y: cy + r * Math.sin(theta) };
}

// 把主线螺线密集采样成一条 SVG path：曲线连续圆滑，不是节点之间直连的折线。
function spiralTrackPath(thetaEnd: number, cx: number, cy: number): string {
  const steps = Math.max(24, Math.ceil(thetaEnd * 18));
  const parts: string[] = [];
  for (let i = 0; i <= steps; i += 1) {
    const p = spiralXY((thetaEnd * i) / steps, cx, cy);
    parts.push(`${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`);
  }
  return parts.join(' ');
}

// 布局是确定性的（由数据顺序算出来，不落盘），节点位置每次打开都一样。
function useLayout(ledger: Ledger, mode: LayoutMode) {
  return useMemo(() => {
    const sorted = [...ledger.nodes].sort((a, b) => a.id - b.id);
    const main = sorted.filter((node) => node.lane !== 'branch');
    const branches = sorted.filter((node) => node.lane === 'branch');
    const points = new Map<string, Point>();
    const spiralMode = mode === 'spiral' && main.length > 0;
    const yMain = 210;
    const xMain = (index: number) => 150 + index * 230;
    // 螺线从原点起算，算完全部坐标再整体平移到正区间（SVG 视野从 0 起）。
    const thetaEnd = spiralMode ? spiralThetaFor((main.length - 1) * SPIRAL_STEP) : 0;

    // 主线：直线模式按编号从左到右铺开；螺旋模式按等弧长落在连续螺线上。
    main.forEach((node, index) => {
      const at = spiralMode
        ? spiralXY(spiralThetaFor(index * SPIRAL_STEP), 0, 0)
        : { x: xMain(index), y: yMain };
      points.set(`node:${node.id}`, {
        x: at.x, y: at.y, key: `node:${node.id}`, label: `#${node.id}`, title: node.title,
      });
    });

    // 分支：直线从分叉点往右下展开；螺旋从分叉点沿半径向外再往侧面错开，避免压在螺线上。
    const mainIndex = new Map(main.map((node, index) => [node.id, index]));
    const rowSeen = new Map<number, number>();
    branches.forEach((node) => {
      const fork = node.parentId ?? main[0]?.id ?? 0;
      const row = (rowSeen.get(fork) ?? 0) + 1;
      rowSeen.set(fork, row);
      const fp = points.get(`node:${fork}`);
      if (spiralMode && fp) {
        // 分支放到主线最外圈之外的「卫星环」上，不再塞进圈间空档——
        // 圈间只有 B×2π≈188，卡片封顶宽≈187，塞进去必重叠（实测 #15↔#17 仅距 106）。
        // 按分叉点的角度方向排、同父多支沿环切向错开，连线径向连出、不穿圈。
        const forkAngle = Math.atan2(fp.y, fp.x);
        const rOuter = SPIRAL_A + SPIRAL_B * thetaEnd;
        const rRing = rOuter + 150 + row * 130;
        const ringAngle = forkAngle + (row - 1) * 0.22;
        points.set(`node:${node.id}`, {
          x: rRing * Math.cos(ringAngle),
          y: rRing * Math.sin(ringAngle),
          key: `node:${node.id}`, label: `#${node.id}`, title: node.title,
          isBranch: true, fork,
        });
      } else {
        const fx = xMain(mainIndex.get(fork) ?? 0);
        points.set(`node:${node.id}`, {
          x: fx + 110 + (row - 1) * 50, y: yMain + row * 120,
          key: `node:${node.id}`, label: `#${node.id}`, title: node.title,
        });
      }
    });

    // 功能：直线放固定下方泳道；螺旋嵌入蜗牛壳中心空区，按环形排布。
    const features = ledger.features;
    const roots = features.filter(
      (feature) => !feature.parentId || !features.some((item) => item.id === feature.parentId),
    );
    const placed = new Set<string>();
    // 螺旋模式：功能卡缩小、环形排在螺线中心（起始半径内的空区），
    // 这样功能跟着主线走、就在蜗牛壳当中，不再甩到右边远处还得用按钮找。
    const featureOrder: Feature[] = [];
    const orderWalk = (feature: Feature) => {
      if (placed.has(`feature:${feature.id}`)) return;
      featureOrder.push(feature);
      placed.add(`feature:${feature.id}`);
      features.filter((child) => child.parentId === feature.id).forEach(orderWalk);
    };
    roots.forEach(orderWalk);
    features.filter((feature) => !placed.has(`feature:${feature.id}`)).forEach(orderWalk);
    const featureRadius = SPIRAL_A * FEATURE_RING_RATIO;
    featureOrder.forEach((feature, index) => {
      const angle = (index / Math.max(1, featureOrder.length)) * Math.PI * 2 - Math.PI / 2;
      points.set(`feature:${feature.id}`, {
        x: featureRadius * Math.cos(angle),
        y: featureRadius * Math.sin(angle),
        key: `feature:${feature.id}`, label: feature.id, title: feature.name,
        isFeature: true,
      });
    });
    // 直线模式仍用下方泳道、按父子分层多列铺开（螺旋分支已先按上面的顺序放好）。
    if (!spiralMode) {
      const linePlaced = new Set<string>();
      let lineCol = 0;
      const lineWalk = (feature: Feature, depth: number) => {
        const key = `feature:${feature.id}`;
        if (!linePlaced.has(key)) {
          points.set(key, {
            x: 150 + lineCol * 200, y: 560 + depth * 100,
            key, label: feature.id, title: feature.name,
          });
          linePlaced.add(key);
          lineCol += 1;
        }
        features.filter((child) => child.parentId === feature.id).forEach((child) => lineWalk(child, depth + 1));
      };
      roots.forEach((feature) => lineWalk(feature, 0));
      features.filter((feature) => !linePlaced.has(`feature:${feature.id}`)).forEach((feature) => lineWalk(feature, 0));
    }

    // 螺线坐标整体平移：让最小 x/y 落在 60 上，留出卡片半宽的边距。
    let shiftX = 0;
    let shiftY = 0;
    if (spiralMode) {
      const minX = Math.min(...[...points.values()].map((point) => point.x));
      const minY = Math.min(...[...points.values()].map((point) => point.y));
      shiftX = 60 - minX;
      shiftY = 60 - minY;
      points.forEach((point) => { point.x += shiftX; point.y += shiftY; });
    }

    // 结构连线：主线先后、分支分叉/合并、功能父子——这些是账本里写死的关系。
    const structEdges: StructEdge[] = [];
    for (let i = 0; i < main.length - 1; i += 1) {
      structEdges.push({ from: `node:${main[i].id}`, to: `node:${main[i + 1].id}`, kind: '先后' });
    }
    branches.forEach((node) => {
      if (node.parentId != null && points.has(`node:${node.parentId}`)) {
        structEdges.push({ from: `node:${node.parentId}`, to: `node:${node.id}`, kind: '分叉' });
      }
      (node.mergedFrom ?? []).forEach((id) => {
        if (points.has(`node:${id}`)) structEdges.push({ from: `node:${id}`, to: `node:${node.id}`, kind: '合并' });
      });
    });
    features.forEach((feature) => {
      if (feature.parentId && points.has(`feature:${feature.parentId}`)) {
        structEdges.push({ from: `feature:${feature.parentId}`, to: `feature:${feature.id}`, kind: '上级' });
      }
    });

    const xs = [...points.values()].map((point) => point.x);
    const ys = [...points.values()].map((point) => point.y);
    const width = Math.max(spiralMode ? 520 : 1100, Math.max(...xs, 0) + 200);
    const height = Math.max(spiralMode ? 520 : 820, Math.max(...ys, 0) + 140);
    return {
      points, structEdges, width, height, mainCount: main.length, branchCount: branches.length,
      // 螺旋模式下主线的连续曲线（已按同一平移量校正），细节视野画它代替逐段直线。
      mainTrack: spiralMode ? spiralTrackPath(thetaEnd, shiftX, shiftY) : null,
    };
  }, [ledger.nodes, ledger.features, mode]);
}

// 无向边键：两端 key 排序后拼起来，A→B 与 B→A 算同一条线。
// 结构线（父→子「分叉」）和语义线（子→父「接在」）本来就是同一段关系，靠这个键认出来、只画一条。
const undirected = (from: string, to: string) => [from, to].sort().join('|');

// skipKeys 里的无向键先占位（结构线优先保留），剩下的边再按无向键去重。
// 返回真正要补画的边；详情卡里的关系清单不受影响，那里仍显示全部关系。
function dedupeByPair<T>(skipKeys: Set<string>, edges: T[], keyOf: (edge: T) => string): T[] {
  const seen = new Set(skipKeys);
  const kept: T[] = [];
  edges.forEach((edge) => {
    const key = keyOf(edge);
    if (seen.has(key)) return;
    seen.add(key);
    kept.push(edge);
  });
  return kept;
}

// 每条线一个颜色：把当前视野里的线按无向键排序，逐条分配调色板里的不同色。
// 排序保证同一对节点每次打开颜色固定，按顺序发色保证线数不超过调色板时不撞色（哈希会撞，弃用）。
const LINE_PALETTE = [
  '#c0392b', '#2980b9', '#27ae60', '#8e44ad', '#d35400',
  '#16a085', '#2c3e50', '#c2185b', '#1f618d', '#229954',
  '#6a1b9a', '#b7950b', '#1abc9c', '#ad1457', '#34495e',
  '#7d3c98', '#e67e22', '#0e6655', '#a93226', '#4a235a',
  '#148f77', '#922b21', '#1a5276', '#7e5109', '#6c3483',
  '#117a65', '#ba4a00', '#5b2c6f', '#196f3d', '#1b4f72',
];
function buildEdgeColors(keys: string[]): Map<string, string> {
  const colors = new Map<string, string>();
  [...new Set(keys)].sort().forEach((key, index) => {
    colors.set(key, LINE_PALETTE[index % LINE_PALETTE.length]);
  });
  return colors;
}

// 卡片的真实半高：标题最多两行，卡片高度 = 28 + 行数*14（与下面渲染卡片处的算法一致）。
// 连线端点必须按这个值锚边界，否则单行标题的卡片会按固定高度算出悬在卡外的端点。
const cardHalfH = (point: Point, px: (screenPx: number) => number) =>
  px(28 + wrapTitle(point.title, 11, 2).length * 14) / 2;

// 从矩形卡片中心朝目标方向找边界交点，让线从卡片边缘出/入，不再从中心穿过去。
function edgeAnchor(
  from: { x: number; y: number },
  to: { x: number; y: number },
  halfW: number,
  halfH: number,
): { x: number; y: number } {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return from;
  const scaleX = dx === 0 ? Infinity : halfW / Math.abs(dx);
  const scaleY = dy === 0 ? Infinity : halfH / Math.abs(dy);
  const t = Math.min(scaleX, scaleY);
  return { x: from.x + dx * t, y: from.y + dy * t };
}

type CurvePoint = { x: number; y: number };
type Obstacle = { x: number; y: number; hw: number; hh: number };
// 画线微调：同一父节点多条线时错开走向；遇到挡在中间的卡片时把曲线推到一侧绕开。
// fromHalfH/toHalfH 是两端的真实半高（卡片高度随标题行数变），用来把端点精确锚在卡片边缘。
type PathOpts = {
  slot?: number;
  slotCount?: number;
  obstacles?: Obstacle[];
  fromHalfH?: number;
  toHalfH?: number;
};

// 一条线的障碍 = 除它两端外的所有卡片。半宽半高比卡片本身略放大一点，
// 让曲线离卡片边缘留出一点空隙，不会贴着边框走。
function edgeObstacles(
  from: string,
  to: string,
  points: Map<string, Point>,
  px: (screenPx: number) => number,
): Obstacle[] {
  return [...points.values()]
    .filter((point) => point.key !== from && point.key !== to)
    .map((point) => ({ x: point.x, y: point.y, hw: px(72), hh: px(34) }));
}

// 三次贝塞尔曲线上 t 处的点：用来采样检查曲线有没有穿进别的卡片。
function bezierAt(p0: CurvePoint, p1: CurvePoint, p2: CurvePoint, p3: CurvePoint, t: number): CurvePoint {
  const it = 1 - t;
  return {
    x: it ** 3 * p0.x + 3 * it * it * t * p1.x + 3 * it * t * t * p2.x + t ** 3 * p3.x,
    y: it ** 3 * p0.y + 3 * it * it * t * p1.y + 3 * it * t * t * p2.y + t ** 3 * p3.y,
  };
}

// halfW/halfH 是两端卡片的半宽半高；总览里的圆标记按方形近似锚点。
const pathOf = (
  a: CurvePoint,
  b: CurvePoint,
  kind: string,
  halfW: number,
  halfH: number,
  opts?: PathOpts,
) => {
  // 端点严格锚在卡片边缘：a 侧用 fromHalfH、b 侧用 toHalfH，卡片标题几行就按几行算高度。
  // 绝不平移端点——一平移就会离开卡片边缘，看着像线「接不上」。
  const start = edgeAnchor(a, b, halfW, opts?.fromHalfH ?? halfH);
  const end = edgeAnchor(b, a, halfW, opts?.toHalfH ?? halfH);
  if (kind === '先后') return `M ${start.x} ${start.y} L ${end.x} ${end.y}`;

  // 基础控制点：两端 x 的中点，两端 y 各自保持，形成一个先横后竖的 S 形。
  const controls = (bow: number): [CurvePoint, CurvePoint] => {
    const middleX = (start.x + end.x) / 2 + bow;
    return [{ x: middleX, y: start.y }, { x: middleX, y: end.y }];
  };
  const clearOfObstacles = (value: number, obstacles: Obstacle[]) => {
    const [c1, c2] = controls(value);
    for (let t = 0.1; t <= 0.9; t += 0.1) {
      const point = bezierAt(start, c1, c2, end, t);
      if (obstacles.some((o) => Math.abs(point.x - o.x) < o.hw && Math.abs(point.y - o.y) < o.hh)) {
        return false;
      }
    }
    return true;
  };

  let bow = 0;
  if (opts?.obstacles?.length) {
    // 避障优先：从小到大试探左右偏移，取第一个让曲线不穿过中间卡片的。
    const step = halfW * 0.8;
    for (let i = 0; i <= 6; i += 1) {
      const candidates = i === 0 ? [0] : [i * step, -i * step];
      const found = candidates.find((value) => clearOfObstacles(value, opts.obstacles!));
      if (found !== undefined) { bow = found; break; }
    }
  }

  // 同源多条线错开走向：不挪端点，只给控制点一个横向位移。
  // 三次贝塞尔在 t=0/1 处仍精确经过 start/end，所以线首尾始终贴着卡片；
  // 只是中段被拉开，两条线从卡片边缘同一点出发后很快就分开，不再重影。
  // 若这条线为避障已经弯过，就不再叠加 slot 位移，避免两种微调互相打架。
  if (bow === 0 && opts?.slot != null && opts.slotCount != null && opts.slotCount > 1) {
    const gap = halfW * 0.9;
    bow = (opts.slot - (opts.slotCount - 1) / 2) * gap;
  }
  const [c1, c2] = controls(bow);
  return `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`;
};

export default function MapView({
  ledger,
  projectKey = 'snapshot',
  highlightId,
  fullscreen = false,
  onToggleFullscreen,
}: {
  ledger: Ledger;
  projectKey?: string;
  highlightId?: number | null;
  fullscreen?: boolean;
  onToggleFullscreen?: () => void;
}) {
  const { selection, select, back, forward, canBack, canForward } = useContext(SelectionContext);
  // 主线布局模式：直线默认、螺旋可选；存本机按项目隔离（切项目不串味）。
  const [layoutMode, setLayoutMode] = useState<LayoutMode>(() => loadLayoutMode(projectKey));
  const layout = useLayout(ledger, layoutMode);
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ px: number; py: number; x: number; y: number; pointerId: number } | null>(null);
  const movedRef = useRef(false);
  const [canvasW, setCanvasW] = useState(900);
  const canvasWRef = useRef(900);
  // 画布实际高度：视野宽高比要跟着它走，否则全屏时 viewBox 与画布比例不一致会留白。
  const canvasHRef = useRef(520);
  const [view, setView] = useState({ x: 0, y: 0, w: layout.width, h: layout.height });
  const [selected, setSelected] = useState<string | null>(
    highlightId != null ? `node:${highlightId}` : null,
  );
  const [showRelations, setShowRelations] = useState(false);
  const [marks, setMarks] = useState<MarkMap>(() => loadMarks(projectKey));
  const [linkMode, setLinkMode] = useState<LinkMode>(() => loadLinkMode(projectKey));
  // D-52 视图筛选：选点看关系、隐藏节点、功能显隐；三者都只改显示，按项目存本机。
  const [viewFilter, setViewFilter] = useState<ViewFilter>(() => loadViewFilter(projectKey));
  // 聚拢开关 + 来源：开时点节点自动取邻居（auto），或把用户选中的点排成一条线（picked）。
  const [gatherOn, setGatherOn] = useState(() => loadGatherOn(projectKey));
  const [gatherSource, setGatherSource] = useState<GatherSource>(null);
  // 选点/隐藏是两种点击「工具模式」：开了以后点卡片是切选/切隐藏，而不是出详情。
  const [pickMode, setPickMode] = useState(false);
  const [hideMode, setHideMode] = useState(false);
  // 下钻：点分支入口后钻进该分叉的专属图层，null = 在主图。存内存，不进账本。
  const [drillFork, setDrillFork] = useState<number | null>(null);
  // 浮层旁弹出的详情小卡：点关系里的建议/决定/流程（地图上无卡片）时用，和地图标记一样只在本页有效。
  const [popup, setPopup] = useState<Selection | null>(null);
  // 关系点击会让 DirectRelations 先改全局选中态再加历史；弹卡模式不想让详情卡跟着跳，
  // 记下这一次的目标 key，让下面的「外部选中同步」跳过它，避免刚弹的小卡被详情卡覆盖。
  const skipSelectSyncRef = useRef<string | null>(null);

  // 全局选中态变化时地图跟着高亮：点队列条目、点别的视图里的编号都会同步到这里。
  useEffect(() => {
    const key = selection ? `${selection.kind}:${selection.id}` : null;
    if (skipSelectSyncRef.current && skipSelectSyncRef.current === key) {
      // 这次是弹卡模式点关系引起的，详情卡留在原处，小卡刚弹出来也不能被关掉。
      skipSelectSyncRef.current = null;
      return;
    }
    // 其它来源（点队列、前进后退、别页跳转）：清掉旧小卡，地图高亮跟着走。
    skipSelectSyncRef.current = null;
    setPopup(null);
    if (!selection) return;
    if (layout.points.has(key!)) setSelected(key!);
  }, [selection, layout]);

  // 画布真实宽度决定「一个画布单位等于多少屏幕像素」，反向缩放全靠它。
  useEffect(() => {
    const element = wrapRef.current;
    if (!element) return;
    const update = () => {
      const width = Math.max(1, element.clientWidth);
      const height = Math.max(1, element.clientHeight);
      const prevW = canvasWRef.current;
      const prevH = canvasHRef.current;
      canvasWRef.current = width;
      canvasHRef.current = height;
      setCanvasW(width);
      // 画布尺寸变了（进/出全屏、调窗口）：视野宽高比跟着画布走，保持中心重算高度，避免上下留白。
      if (width !== prevW || height !== prevH) {
        setView((current) => {
          const nextH = current.w * (height / width);
          const cx = current.x + current.w / 2;
          const cy = current.y + current.h / 2;
          return { x: cx - current.w / 2, y: cy - nextH / 2, w: current.w, h: nextH };
        });
      }
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // 打开就落在当前焦点附近、缩放到看得清的层级（像 GTA 打开地图先看到自己）；
  // 「看全貌」才拉到整张图。账本换了（切项目）时也回到这个默认视野。
  const focusView = () => {
    // 1 画布单位 ≈ 1 屏幕像素：标记和名字按设计尺寸显示，不靠拟合全图硬缩。
    // 高度按「画布实际宽高比」算，不按账本布局比例，否则全屏时 viewBox 与画布不成比例会留白。
    // 视野比画布略宽一点，给焦点卡片两侧各留半张卡的余量，避免邻居被边缘裁一半。
    const w = Math.min(layout.width, Math.max(360, canvasWRef.current * 1.3));
    const h = w * (canvasHRef.current / canvasWRef.current);
    const point = ledger.config?.focusNode != null
      ? layout.points.get(`node:${ledger.config.focusNode}`)
      : undefined;
    return point
      ? { x: point.x - w / 2, y: point.y - h / 2, w, h }
      : { x: 0, y: 0, w, h };
  };

  useEffect(() => {
    setView(focusView());
    setMarks(loadMarks(projectKey));
    setLinkMode(loadLinkMode(projectKey));
    setLayoutMode(loadLayoutMode(projectKey));
    setViewFilter(loadViewFilter(projectKey));
    setGatherOn(loadGatherOn(projectKey));
    setGatherSource(null);
    setPickMode(false);
    setHideMode(false);
    setDrillFork(null);
  }, [projectKey, layout.width, layout.height]);

  // 切换布局模式：下面 effect 在新坐标算好后把视野重定位到焦点，避免停在旧坐标里看到空白。
  const switchLayoutMode = (next: LayoutMode) => {
    setLayoutMode(next);
    saveLayoutMode(projectKey, next);
  };
  useEffect(() => {
    setView(focusView());
  }, [layoutMode]);

  const nodeById = useMemo(
    () => new Map(ledger.nodes.map((node: ThreadNode) => [node.id, node])),
    [ledger.nodes],
  );
  const featureById = useMemo(
    () => new Map(ledger.features.map((feature: Feature) => [feature.id, feature])),
    [ledger.features],
  );
  // 语义关系复用反查逻辑：同一份账本、两种呈现，不另造一套算法。
  const relations = useMemo(() => buildEdges(ledger).edges, [ledger]);
  const pickedKeys = useMemo(() => new Set(viewFilter.picked), [viewFilter.picked]);
  const hiddenKeys = useMemo(() => new Set(viewFilter.hidden), [viewFilter.hidden]);

  // 切选/切隐藏：点击「工具模式」下的卡片时用，改完立刻落盘（按项目隔离），只影响显示。
  const togglePicked = (key: string) => {
    const next = {
      ...viewFilter,
      picked: pickedKeys.has(key)
        ? viewFilter.picked.filter((item) => item !== key)
        : [...viewFilter.picked, key],
    };
    setViewFilter(next);
    saveViewFilter(projectKey, next);
  };
  const toggleHidden = (key: string) => {
    const next = {
      ...viewFilter,
      hidden: hiddenKeys.has(key)
        ? viewFilter.hidden.filter((item) => item !== key)
        : [...viewFilter.hidden, key],
    };
    setViewFilter(next);
    saveViewFilter(projectKey, next);
  };

  // 基础可见集：只去掉「隐藏节点」和「隐藏功能」。选中的点不在这里过滤掉——
  // 选点模式下其余节点要保持可见可点，否则选了第一个就没法选第二个；未选中的用淡化区分。
  // 聚拢在这个基础上再收窄，拆两层是为了避免「聚拢集 ← 可见集 ← 聚拢集」的循环依赖。
  const baseVisibleKeys = useMemo(() => {
    const result = new Set<string>();
    layout.points.forEach((point, key) => {
      if (hiddenKeys.has(key)) return;
      if (point.isFeature && viewFilter.hideFeatures) return;
      result.add(key);
    });
    return result;
  }, [layout.points, hiddenKeys, viewFilter.hideFeatures]);

  // 聚拢的点从哪来（D-52）：auto = 从当前选中点沿结构边+语义边走 2 跳（系统自动找关系）；
  // picked = 用户选中的点，只画它们之间的线、不自动扩展。下钻层里不聚拢。
  const NEIGHBOR_HOPS = 2;
  const gatherKeys = useMemo(() => {
    if (!gatherOn || !gatherSource || drillFork != null) return null;
    const source = gatherSource === 'picked' ? pickedKeys : (selected ? new Set([selected]) : new Set<string>());
    if (!source.size) return null;
    const result = new Set([...source].filter((key) => baseVisibleKeys.has(key)));
    if (gatherSource === 'picked' || !result.size) return result;
    const adjacency = new Map<string, Set<string>>();
    const link = (a: string, b: string) => {
      if (!adjacency.has(a)) adjacency.set(a, new Set());
      if (!adjacency.has(b)) adjacency.set(b, new Set());
      adjacency.get(a)!.add(b);
      adjacency.get(b)!.add(a);
    };
    layout.structEdges.forEach((edge) => link(edge.from, edge.to));
    relations.forEach((edge) => link(edge.from, edge.to));
    let frontier = [...source];
    for (let hop = 0; hop < NEIGHBOR_HOPS; hop += 1) {
      const next: string[] = [];
      frontier.forEach((key) => {
        (adjacency.get(key) ?? []).forEach((other) => {
          if (!result.has(other) && baseVisibleKeys.has(other)) {
            result.add(other);
            next.push(other);
          }
        });
      });
      frontier = next;
      if (!frontier.length) break;
    }
    return result;
  }, [gatherOn, gatherSource, drillFork, pickedKeys, selected, baseVisibleKeys, layout.structEdges, relations]);

  // 最终可见集：只有聚拢时才真正收窄到这一批点。选点模式下所有卡片保持可见可点
  // （未选中的淡化），否则选了第一个点后第二个就没法点了。
  const visibleKeys = gatherKeys ?? baseVisibleKeys;

  const scale = view.w / canvasW; // 一个屏幕像素占多少画布单位
  const px = (screenPx: number) => screenPx * scale;
  // 卡片的换算比例：螺旋模式整块适配时视野很大，若卡片跟着放到 132px 恒定大小会互相盖住，
  // 所以给一个上限——卡片最宽不超过相邻节点间距的 72%，放大到细节视野后又自动恢复恒定屏幕尺寸。
  const cardScale = layout.mainTrack
    ? Math.min(scale, (SPIRAL_STEP / 132) * 0.72)
    : scale;
  const cardPx = (screenPx: number) => screenPx * cardScale;

  // 聚拢视图的显示坐标（D-52）：节点一条线、功能一条线，一行放不下就换行。
  // 只是一份临时坐标，账本与 useLayout 的原始坐标不动；连线同样读这份坐标，端点才接得上。
  const displayPoints = useMemo(() => {
    if (!gatherKeys || !gatherKeys.size) return layout.points;
    const members = [...gatherKeys]
      .map((key) => ({ key, point: layout.points.get(key) }))
      .filter((item): item is { key: string; point: Point } => !!item.point);
    if (!members.length) return layout.points;
    // 自动聚拢把焦点排在最前，其余按 key（node:编号 / feature:ID）排，顺序稳定可预期。
    const focusKey = gatherSource === 'auto' ? selected : null;
    members.sort((a, b) => {
      if (a.key === focusKey) return -1;
      if (b.key === focusKey) return 1;
      return a.key.localeCompare(b.key, 'zh', { numeric: true });
    });
    const nodes = members.filter((item) => !item.point.isFeature);
    const features = members.filter((item) => !!item.point.isFeature);
    const result = new Map<string, Point>();
    const place = (items: typeof members, baseY: number) => {
      items.forEach((item, index) => {
        const row = Math.floor(index / GATHER_PER_ROW);
        const col = index % GATHER_PER_ROW;
        const inRow = Math.min(GATHER_PER_ROW, items.length - row * GATHER_PER_ROW);
        result.set(item.key, {
          ...item.point,
          x: (col - (inRow - 1) / 2) * GATHER_GAP_X,
          y: baseY + row * GATHER_GAP_Y,
        });
      });
    };
    place(nodes, 0);
    if (features.length) {
      const nodeRows = Math.max(1, Math.ceil(nodes.length / GATHER_PER_ROW));
      place(features, nodeRows * GATHER_GAP_Y + GATHER_GAP_Y);
    }
    return result;
  }, [layout.points, gatherKeys, gatherSource, selected]);

  // 聚拢时把视野对准这条线的中心并缩放到装下：节点重排到了就近坐标，
  // 不移动视野会看到空白。用点集签名做依赖，避免显示坐标随视野变化引起来回抖。
  const gatherSig = gatherKeys ? [...gatherKeys].sort().join('|') : '';
  const displayPointsRef = useRef(displayPoints);
  displayPointsRef.current = displayPoints;
  useEffect(() => {
    if (!gatherSig) return;
    const pts = [...displayPointsRef.current.values()];
    if (!pts.length) return;
    const xs = pts.map((p) => p.x); const ys = pts.map((p) => p.y);
    const spanW = Math.max(...xs) - Math.min(...xs) + 360;
    const spanH = Math.max(...ys) - Math.min(...ys) + 240;
    const ratio = canvasHRef.current / canvasWRef.current;
    const w = Math.max(360, Math.max(spanW, spanH / ratio));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    setView({ x: cx - w / 2, y: cy - w * ratio / 2, w, h: w * ratio });
  }, [gatherSig, gatherSource]);

  // 螺旋模式整块视野靠 cardScale 封顶已经不会卡片重叠，就别再聚成圆了——
  // 用户点「看全貌」是想看完整的蜗牛曲线，聚成圆反而把曲线藏了。
  // 聚拢/选点时也不聚合：那时只关心眼前这几个点，聚成圆等于把要看的东西藏了。
  const clustered = layout.mainTrack || gatherKeys || pickedKeys.size > 0
    ? false : scale > CLUSTER_SCALE;

  const zoomAt = (factor: number, pxRatio = 0.5, pyRatio = 0.5) => {
    setView((current) => {
      const w = Math.max(360, Math.min(layout.width * 1.4, current.w * factor));
      const h = w * (canvasHRef.current / canvasWRef.current);
      const cx = current.x + pxRatio * current.w;
      const cy = current.y + pyRatio * current.h;
      return { x: cx - pxRatio * w, y: cy - pyRatio * h, w, h };
    });
  };
  const fit = () => {
    // 看全貌也要守住画布比例：取能同时装下整张布局的视野，居中，SVG 才不留白。
    const ratio = canvasHRef.current / canvasWRef.current;
    const w = Math.max(layout.width, layout.height / ratio);
    const h = w * ratio;
    setView({ x: (layout.width - w) / 2, y: (layout.height - h) / 2, w, h });
  };

  const onWheel = (event: React.WheelEvent<SVGSVGElement>) => {
    event.preventDefault();
    const rect = event.currentTarget.getBoundingClientRect();
    const pxRatio = (event.clientX - rect.left) / rect.width;
    const pyRatio = (event.clientY - rect.top) / rect.height;
    zoomAt(event.deltaY > 0 ? 1.16 : 1 / 1.16, pxRatio, pyRatio);
  };
  const onPointerDown = (event: React.PointerEvent<SVGSVGElement>) => {
    if (event.button !== 0) return;
    dragRef.current = {
      px: event.clientX, py: event.clientY, x: view.x, y: view.y, pointerId: event.pointerId,
    };
    movedRef.current = false;
    // 不能在这里就 setPointerCapture：捕获到 SVG 后 click 会落在画布上，节点永远收不到点击。
    // 等真的拖动了再捕获，既能拖出画布，也不影响单击。
  };
  const onPointerMove = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (!movedRef.current && Math.abs(event.clientX - drag.px) + Math.abs(event.clientY - drag.py) > 4) {
      movedRef.current = true;
      event.currentTarget.setPointerCapture(drag.pointerId);
    }
    if (!movedRef.current) return;
    setView((current) => ({
      ...current,
      x: drag.x - ((event.clientX - drag.px) / rect.width) * current.w,
      y: drag.y - ((event.clientY - drag.py) / rect.height) * current.h,
    }));
  };
  const onPointerUp = (event: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag && event.currentTarget.hasPointerCapture(drag.pointerId)) {
      event.currentTarget.releasePointerCapture(drag.pointerId);
    }
    dragRef.current = null;
  };

  const focusPoint = (point: Point) => {
    setView((current) => {
      const w = Math.min(current.w, 1000);
      const h = w * (current.h / current.w);
      return { x: point.x - w / 2, y: point.y - h / 2, w, h };
    });
    setSelected(point.key);
  };

  // 点详情卡里的关系，两种模式都由 DirectRelations 先记入全局选中历史（供前进后退）。
  // 弹卡模式（默认）：一律在浮层旁弹详情小卡，视野和当前详情卡都不动，想顺着看就不会迷路；
  // 跳转模式：地图上有卡片的（节点/功能）飞过去并切浮层，没卡片的仍弹小卡。
  const pickRelation = (next: Selection) => {
    const key = `${next.kind}:${next.id}`;
    const point = layout.points.get(key);
    if (linkMode === 'popup') {
      // DirectRelations 已经先改了全局选中态；让同步 effect 跳过这次，详情卡留在原处。
      skipSelectSyncRef.current = key;
    }
    if (linkMode === 'jump' && point) {
      setSelected(key);
      setPopup(null);
      setView((current) => {
        const w = Math.min(current.w, 1000);
        const h = w * (current.h / current.w);
        return { x: point.x - w / 2, y: point.y - h / 2, w, h };
      });
    } else {
      setPopup(next);
    }
  };

  // 缩远时按屏幕格子聚合，圆里的数字是这一片有多少个点——和 GTA6 的分组徽标一个意思。
  const clusters = useMemo(() => {
    if (!clustered) return [] as Cluster[];
    const cell = px(130);
    const buckets = new Map<string, Point[]>();
    // 聚合只收当前可见的卡片（隐藏的节点、隐藏的功能不进圆）。
    [...visibleKeys].forEach((key) => {
      const point = layout.points.get(key)!;
      const bucketKey = `${Math.floor(point.x / cell)}:${Math.floor(point.y / cell)}`;
      const list = buckets.get(bucketKey) ?? [];
      list.push(point);
      buckets.set(bucketKey, list);
    });
    return [...buckets.entries()].map(([key, points]) => ({
      key,
      x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
      y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
      points,
      title: points[0].title,
    }));
  }, [clustered, layout.points, visibleKeys, scale]);

  const clusterOf = useMemo(() => {
    const map = new Map<string, Cluster>();
    clusters.forEach((cluster) => cluster.points.forEach((point) => map.set(point.key, cluster)));
    return map;
  }, [clusters]);

  const clusterEdges = useMemo(() => {
    if (!clustered) return [] as { from: Cluster; to: Cluster; kind: string }[];
    const seen = new Set<string>();
    const edges: { from: Cluster; to: Cluster; kind: string }[] = [];
    layout.structEdges.forEach((edge) => {
      const from = clusterOf.get(edge.from);
      const to = clusterOf.get(edge.to);
      if (!from || !to || from === to) return;
      const key = `${from.key}|${to.key}`;
      if (seen.has(key)) return;
      seen.add(key);
      edges.push({ from, to, kind: edge.kind });
    });
    return edges;
  }, [clustered, clusterOf, layout.structEdges]);

  // 总览下「关系网」开关要真的有变化：开的时候把语义关系也聚合成边画出来。
  // 结构线已画过的簇对不再叠语义线，和细节视野口径一致，避免两条线贴在一起。
  const clusterRelationEdges = useMemo(() => {
    if (!clustered || !showRelations) return [] as { from: Cluster; to: Cluster }[];
    const structPairs = new Set(
      clusterEdges.map((edge) => undirected(edge.from.key, edge.to.key)),
    );
    return dedupeByPair(
      structPairs,
      relations
        .map((edge) => ({ from: clusterOf.get(edge.from), to: clusterOf.get(edge.to) }))
        .filter((edge): edge is { from: Cluster; to: Cluster } =>
          !!edge.from && !!edge.to && edge.from !== edge.to),
      (edge) => undirected(edge.from.key, edge.to.key),
    );
  }, [clustered, showRelations, clusterOf, relations, clusterEdges]);

  const openCluster = (cluster: Cluster) => {
    const xs = cluster.points.map((point) => point.x);
    const ys = cluster.points.map((point) => point.y);
    const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
    const centerY = (Math.min(...ys) + Math.max(...ys)) / 2;
    const w = Math.max(px(340), Math.max(...xs) - Math.min(...xs) + px(180));
    const h = w * (view.h / view.w);
    setView({ x: centerX - w / 2, y: centerY - h / 2, w, h });
    setSelected(null);
  };

  const selectedPoint = selected ? layout.points.get(selected) ?? null : null;
  const selectedNode = selected?.startsWith('node:') ? nodeById.get(Number(selected.slice(5))) : undefined;
  const selectedFeature = selected?.startsWith('feature:') ? featureById.get(selected.slice(8)) : undefined;
  const selectedRelations = selected
    ? relations.filter((edge) => edge.from === selected || edge.to === selected)
    : [];
  // 结构线已经画过的同一对节点，语义线不再重复画（正反方向算同一对）。
  // 否则父→子的「分叉」和子→父的「接在」会两条线叠在一起，看起来像重影。
  const structPairs = new Set(
    layout.structEdges.map((edge) => undirected(edge.from, edge.to)),
  );
  // 下钻层：从分叉节点出发，按 parentId 递归收集它的分支后代（将来分支里再挂分支也能一层层展开）。
  // 只收 lane=branch 的后代，主线节点不算「分支内容」；父节点作锚点也放进视图，计数时再减掉它。
  const drillFamily = useMemo(() => {
    if (drillFork == null) return null;
    const family = new Set<string>([`node:${drillFork}`]);
    const branchIds = new Set<number>();
    let frontier = [drillFork];
    while (frontier.length) {
      const next: number[] = [];
      ledger.nodes.forEach((node) => {
        if (node.parentId != null && frontier.includes(node.parentId)
          && node.lane === 'branch' && !branchIds.has(node.id)) {
          branchIds.add(node.id);
          next.push(node.id);
        }
      });
      frontier = next;
    }
    branchIds.forEach((id) => family.add(`node:${id}`));
    return family;
  }, [drillFork, ledger.nodes]);

  // 连线的可见范围（D-52）：聚拢时只画聚拢点集内部的线；否则只画当前显示卡片之间的线。
  // 两端都得在范围内，才不会出现「线连到藏起来的点」「线跨到范围外」。
  // 选了点但没聚拢时，连线范围收窄到选中的点之间——这就是「看其中关系」。
  const edgeScope = gatherKeys ?? (pickedKeys.size > 0 ? pickedKeys : visibleKeys);
  const inScope = (edge: { from: string; to: string }) => edgeScope.has(edge.from) && edgeScope.has(edge.to);
  const inDrill = (edge: { from: string; to: string }) =>
    !drillFamily || (drillFamily.has(edge.from) && drillFamily.has(edge.to));
  const mapRelations = relations.filter(
    (edge) => layout.points.has(edge.from) && layout.points.has(edge.to),
  );
  const mapSelected = selectedRelations.filter(
    (edge) => layout.points.has(edge.from) && layout.points.has(edge.to),
  );
  const drawnStructEdges = layout.structEdges.filter((edge) => inScope(edge) && inDrill(edge));
  // 语义线：聚拢或选点是为了看关系，范围内全画；平时按「关系网」开关，关着就只画选中节点的。
  const showAllRelations = showRelations || !!gatherKeys || pickedKeys.size > 0;
  const drawnRelations = dedupeByPair(
    structPairs,
    (showAllRelations ? mapRelations : mapSelected).filter((edge) => inScope(edge) && inDrill(edge)),
    (edge) => undirected(edge.from, edge.to),
  );

  // 细节视野：结构线 + 当前画出的语义线一起编号发色，保证同屏每条不同色。
  // 用无向键，同一对节点正反方向都拿到同一个颜色，追踪时不会被异色干扰。
  const edgeColors = useMemo(() => buildEdgeColors([
    ...layout.structEdges.map((edge) => undirected(edge.from, edge.to)),
    ...drawnRelations.map((edge) => undirected(edge.from, edge.to)),
  ]), [layout.structEdges, drawnRelations]);
  // 总览：聚合后的边用簇 key 编号发色，和细节视野各自独立。
  const clusterEdgeColors = useMemo(() => buildEdgeColors([
    ...clusterEdges.map((edge) => undirected(edge.from.key, edge.to.key)),
    ...clusterRelationEdges.map((edge) => undirected(edge.from.key, edge.to.key)),
  ]), [clusterEdges, clusterRelationEdges]);

  // 下钻层：从分叉节点出发，按 parentId 递归收集它的所有分支后代（将来分支里再挂分支也能一层层展开）。
  // 进入下钻时视野聚焦到这一支的全部节点，返回主图时回到焦点。
  useEffect(() => {
    if (drillFork == null || !drillFamily) return;
    const pts = [...drillFamily].map((key) => layout.points.get(key)).filter((p): p is Point => !!p);
    if (!pts.length) return;
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const ratio = canvasHRef.current / canvasWRef.current;
    const spanW = Math.max(...xs) - Math.min(...xs) + px(360);
    const spanH = Math.max(...ys) - Math.min(...ys) + px(240);
    const w = Math.max(360, Math.max(spanW, spanH / ratio));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
    const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
    setView({ x: cx - w / 2, y: cy - w * ratio / 2, w, h: w * ratio });
  }, [drillFork, drillFamily, layout.points]);

  const updateMark = (mark: Mark | null) => {
    if (!selected) return;
    const next = { ...marks };
    if (mark) next[selected] = mark;
    else delete next[selected];
    setMarks(next);
    saveMarks(projectKey, next);
  };

  return (
    <Section
      title={t("Map view")}
      hint={tr`${layout.mainCount} main line · ${layout.branchCount} branches · ${ledger.features.length} features · ${clustered ? t('Overview') : t('Detail view')}`}
    >
      <p className="muted small map-note">
        {gatherKeys
          ? t('Focused view: only these events are drawn, events on one line and features on another; lines connect at card edges, so nothing is broken. "Restore positions" returns to the full map.')
          : pickedKeys.size > 0
            ? t('Selection view: only the events you picked, kept in their original positions; only the lines between them are drawn. To bring them closer, turn on "Focus" then click "Focus selection".')
            : clustered
              ? t('Overview: the number in each circle is how many events or features are in that area. Hover a circle to see a few titles. Click a circle to zoom into detail view.')
              : layoutMode === 'spiral'
                ? t('Spiral mode: the main line coils like a snail shell, so many events need little horizontal panning. Scroll to zoom, drag to pan. Click a marker for details; the Layout button switches back to a straight line. Marks are stored only in your own browser.')
                : t('Opens at the current focus; scroll to zoom, drag to pan. Zooming out groups nearby points into numbered circles (like a game map). Click a circle to zoom in, a marker for details; "Fit all" opens the overview. Marks are stored only in your own browser.')}
      </p>
      <div className={`map-toolbar ${fullscreen ? 'map-hud' : ''}`}>
        <button type="button" onClick={() => zoomAt(1 / 1.25)}>{t("Zoom in")}</button>
        <button type="button" onClick={() => zoomAt(1.25)}>{t("Zoom out")}</button>
        <button type="button" onClick={() => setView(focusView())}>{t("Back to focus")}</button>
        <button type="button" onClick={fit}>{t("Fit all")}</button>
        <button
          type="button"
          className={layoutMode === 'spiral' ? 'is-active' : ''}
          title={t("Line: left to right by ID; Spiral: coils like a snail shell, less panning with many events")}
          onClick={() => switchLayoutMode(layoutMode === 'spiral' ? 'line' : 'spiral')}
        >
          {layoutMode === 'spiral' ? t('Layout: spiral') : t('Layout: line')}
        </button>
        <button
          type="button"
          className={showRelations ? 'is-active' : ''}
          onClick={() => setShowRelations((value) => !value)}
        >
          {showRelations ? t('Relations: on') : t('Relations: off')}
        </button>
        <button
          type="button"
          className={gatherOn ? 'is-active' : ''}
          title={t("Focus: when on, clicking an event auto-finds related events within 2 hops and lines them up (events on one line, features on another); when off, clicking only shows details without moving anything")}
          onClick={() => {
            const next = !gatherOn;
            setGatherOn(next);
            saveGatherOn(projectKey, next);
            if (!next) setGatherSource(null);
          }}
        >
          {gatherOn ? t('Focus: on') : t('Focus: off')}
        </button>
        {gatherSource ? (
          <button type="button" title={t("Return to the map's original positions")} onClick={() => setGatherSource(null)}>
            {t("Restore positions")}
          </button>
        ) : null}
        <button
          type="button"
          className={pickMode ? 'is-active' : ''}
          title={t("Pick relations: when on, click an event to pick it (click again to remove); only picked points and the lines between them are shown, positions unchanged")}
          onClick={() => { setPickMode((v) => !v); setHideMode(false); }}
        >
          {pickMode ? t('Pick: picking') : t('Pick relations')}
        </button>
        <button
          type="button"
          className={hideMode ? 'is-active' : ''}
          title={t("Hide events: when on, click an event to hide it (restore it from the panel)")}
          onClick={() => { setHideMode((v) => !v); setPickMode(false); }}
        >
          {hideMode ? t('Hide: click to hide') : t('Hide events')}
        </button>
        <button
          type="button"
          className={viewFilter.hideFeatures ? 'is-active' : ''}
          title={ledger.features.length
            ? t('Hide/show all feature cards at once (affects only the map, not the Features page)')
            : t('No features in the ledger yet')}
          disabled={!ledger.features.length}
          onClick={() => {
            const next = { ...viewFilter, hideFeatures: !viewFilter.hideFeatures };
            setViewFilter(next);
            saveViewFilter(projectKey, next);
          }}
        >
          {viewFilter.hideFeatures ? t('Features: hidden') : t('Features: shown')}
        </button>
        {drillFork != null ? (
          <button type="button" className="is-active" onClick={() => setDrillFork(null)}>
            {t("← Back to map")}
          </button>
        ) : (
          <button
            type="button"
            disabled={!ledger.features.length}
            title={ledger.features.length
              ? t('Locate features: fly the view to where features sit (in spiral mode, at the center) and zoom in')
              : t('No features in the ledger yet')}
            onClick={() => {
              const fps = ledger.features.map((f) => displayPoints.get(`feature:${f.id}`)).filter((p): p is Point => !!p);
              if (!fps.length) return;
              const xs = fps.map((p) => p.x); const ys = fps.map((p) => p.y);
              const ratio = canvasHRef.current / canvasWRef.current;
              const spanW = Math.max(...xs) - Math.min(...xs) + px(260);
              const spanH = Math.max(...ys) - Math.min(...ys) + px(180);
              const w = Math.max(360, Math.max(spanW, spanH / ratio));
              setView({
                x: (Math.min(...xs) + Math.max(...xs)) / 2 - w / 2,
                y: (Math.min(...ys) + Math.max(...ys)) / 2 - w * ratio / 2,
                w, h: w * ratio,
              });
            }}
          >
            {t('Locate features')}{ledger.features.length ? '' : t(' (none)')}
          </button>
        )}
        <button
          type="button"
          className={linkMode === 'jump' ? 'is-active' : ''}
          title={t("Popup: clicking a relation opens details without moving the view; Jump: clicking flies to the target")}
          onClick={() => {
            const next: LinkMode = linkMode === 'jump' ? 'popup' : 'jump';
            setLinkMode(next);
            saveLinkMode(projectKey, next);
          }}
        >
          {linkMode === 'jump' ? t('On click: jump') : t('On click: popup')}
        </button>
        <span className="map-history-nav" role="group" aria-label={t("Selection history back and forward")}>
          <button
            type="button"
            className="map-history-btn"
            disabled={!canBack}
            title={t("Back (Alt + ← / mouse side button X1)")}
            onClick={back}
          >
            {t("← Back")}
          </button>
          <button
            type="button"
            className="map-history-btn"
            disabled={!canForward}
            title={t("Forward (Alt + → / mouse side button X2)")}
            onClick={forward}
          >
            {t("Forward →")}
          </button>
        </span>
        {onToggleFullscreen ? (
          <button type="button" className="map-fullscreen-btn" onClick={onToggleFullscreen}>
            {fullscreen ? t('Exit fullscreen') : t('Fullscreen')}
          </button>
        ) : null}
      </div>

      {/* 选点/隐藏管理面板（D-52）：列出挑出来/藏起来的卡片，可单个恢复或整体清空。
          只影响显示、不动账本，按项目存本机。 */}
      {pickedKeys.size > 0 || hiddenKeys.size > 0 ? (
        <div className="map-view-filter">
          {pickedKeys.size > 0 ? (
            <div className="map-view-row">
              <strong className="small">Only these ({pickedKeys.size}):</strong>
              {viewFilter.picked.map((key) => {
                const point = layout.points.get(key);
                return (
                  <button
                    type="button" key={key} className="map-view-chip is-picked"
                    title={tr`${point?.title ?? key}; click to remove`}
                    onClick={() => {
                      const next = { ...viewFilter, picked: viewFilter.picked.filter((item) => item !== key) };
                      setViewFilter(next); saveViewFilter(projectKey, next);
                    }}
                  >
                    {point?.label ?? key} {point?.title ?? ''} <span aria-hidden="true">×</span>
                  </button>
                );
              })}
              <button type="button" className="map-view-bulk"
                onClick={() => { const next = { ...viewFilter, picked: [] }; setViewFilter(next); saveViewFilter(projectKey, next); }}>
                {t("Show all")}
              </button>
              <button type="button" className="map-view-bulk"
                title={t("Line up the picked points: events on one line, features on another")}
                onClick={() => {
                  if (gatherSource === 'picked') { setGatherSource(null); return; }
                  if (!gatherOn) { setGatherOn(true); saveGatherOn(projectKey, true); }
                  setGatherSource('picked');
                }}>
                {gatherSource === 'picked' ? t('Unfocus selection') : t('Focus selection')}
              </button>
            </div>
          ) : null}
          {hiddenKeys.size > 0 ? (
            <div className="map-view-row">
              <strong className="small">Hidden ({hiddenKeys.size}):</strong>
              {viewFilter.hidden.map((key) => {
                const point = layout.points.get(key);
                return (
                  <button
                    type="button" key={key} className="map-view-chip"
                    title={tr`${point?.title ?? key}; click to restore`}
                    onClick={() => {
                      const next = { ...viewFilter, hidden: viewFilter.hidden.filter((item) => item !== key) };
                      setViewFilter(next); saveViewFilter(projectKey, next);
                    }}
                  >
                    {point?.label ?? key} {point?.title ?? ''} <span aria-hidden="true">＋</span>
                  </button>
                );
              })}
              <button type="button" className="map-view-bulk"
                onClick={() => { const next = { ...viewFilter, hidden: [] }; setViewFilter(next); saveViewFilter(projectKey, next); }}>
                {t("Restore all")}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* 下钻横幅：告诉用户正在看哪一支、有几条节点，并可返回主图。 */}
      {drillFork != null ? (
        <div className="map-drill-banner">
          <strong>{t("Branch layer")}</strong>
          <span className="muted small">
            branch from #{drillFork} · {drillFamily ? drillFamily.size - 1 : 0} events
          </span>
          <button type="button" onClick={() => setDrillFork(null)}>{t("Back to map")}</button>
        </div>
      ) : null}

      <div className="map-canvas" ref={wrapRef}>
        <svg
          ref={svgRef}
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          className="map-svg"
          role="img"
          aria-label={t("Project map view")}
          onWheel={onWheel}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {/* 箭头全部去掉：每条线靠自己的颜色区分、方向在「点关系详情」里读，满屏箭头反而看不清。 */}

          {clustered ? (
            <>
              {/* 总览：结构边始终画；开「关系网」时再叠一层语义边，开关才有可见变化。 */}
              {clusterEdges.map((edge, index) => (
                <path
                  key={`c-${index}`}
                  d={pathOf(edge.from, edge.to, edge.kind, px(34), px(34))}
                  className="map-edge"
                  stroke={clusterEdgeColors.get(undirected(edge.from.key, edge.to.key))}
                  strokeWidth={px(1.8)}
                />
              ))}
              {clusterRelationEdges.map((edge, index) => (
                <path
                  key={`cr-${index}`}
                  d={pathOf(edge.from, edge.to, '语义', px(34), px(34))}
                  className="map-edge map-edge-relation"
                  stroke={clusterEdgeColors.get(undirected(edge.from.key, edge.to.key))}
                  strokeWidth={px(2)}
                />
              ))}
              {clusters.map((cluster) => (
                <g
                  key={cluster.key}
                  className="map-cluster"
                  onClick={() => {
                    if (movedRef.current) return;
                    openCluster(cluster);
                  }}
                >
                  <title>{tr`${cluster.points.length} in this area: ${cluster.points.slice(0, 4).map((point) => point.title).join(' / ')}`}</title>
                  <circle cx={cluster.x} cy={cluster.y} r={px(40)} className="map-hit" />
                  <circle cx={cluster.x} cy={cluster.y} r={px(32)} className="map-cluster-bg" />
                  <text x={cluster.x} y={cluster.y + px(6)} className="map-cluster-count" fontSize={px(17)}>
                    {cluster.points.length}
                  </text>
                </g>
              ))}
            </>
          ) : (
            <>
              {/* 螺旋模式的主线：一条连续的圆滑螺线，节点只是落在线上的标记。
                  曲线画在卡片之下，穿过卡片的部分被卡片盖住，视觉上就是从一张卡绕到下一张。
                  聚拢时节点已重排到直线上、原曲线不再经过它们，必须隐藏，否则就是「线接不上、瞎画」。 */}
              {layout.mainTrack && !drillFamily && !gatherKeys ? (
                <path
                  d={layout.mainTrack}
                  className="map-edge map-main-track"
                  stroke={edgeColors.get(undirected(
                    layout.structEdges.find((edge) => edge.kind === '先后')?.from ?? '',
                    layout.structEdges.find((edge) => edge.kind === '先后')?.to ?? '',
                  ))}
                  strokeWidth={cardPx(1.5)}
                />
              ) : null}

              {/* 结构连线：账本里确定存在的关系，默认就画；端点锚到卡片边缘。
                  每条线按自身端点取色，顺着颜色能追踪它连的是哪两张卡。
                  螺旋模式下主线的「先后」已由上面的连续曲线代替，这里跳过，避免折线压在曲线上；
                  聚拢时曲线被隐藏、节点排在直线上，「先后」改用这里的直线段连起来。 */}
              {drawnStructEdges.map((edge, index) => {
                if (layout.mainTrack && !gatherKeys && edge.kind === '先后') return null;
                const a = displayPoints.get(edge.from);
                const b = displayPoints.get(edge.to);
                if (!a || !b) return null;
                // 同一张卡发出的多条线（如一个事件分出两条支线）要错开走向，
                // 第几条、共几条由同源边的顺序决定，保证每次打开错开方式一致。
                // 主线「先后」是直线、不走错开逻辑，不计入同源分叉的序号。
                const siblings = layout.structEdges.filter(
                  (item) => item.from === edge.from && item.kind !== '先后',
                );
                const opts: PathOpts = {
                  slot: siblings.indexOf(edge),
                  slotCount: siblings.length,
                  obstacles: edgeObstacles(edge.from, edge.to, displayPoints, cardPx),
                  fromHalfH: cardHalfH(a, cardPx),
                  toHalfH: cardHalfH(b, cardPx),
                };
                return (
                  <path
                    key={`s-${index}`}
                    d={pathOf(a, b, edge.kind, cardPx(66), cardPx(30), opts)}
                    className="map-edge"
                    stroke={edgeColors.get(undirected(edge.from, edge.to))}
                    strokeWidth={cardPx(1.5)}
                  />
                );
              })}

              {/* 语义连线：按需画，点节点或开关系网才出现，避免满屏线；虚线区别于结构线。 */}
              {drawnRelations.map((edge, index) => {
                const a = displayPoints.get(edge.from);
                const b = displayPoints.get(edge.to);
                if (!a || !b) return null;
                const opts: PathOpts = {
                  obstacles: edgeObstacles(edge.from, edge.to, displayPoints, cardPx),
                  fromHalfH: cardHalfH(a, cardPx),
                  toHalfH: cardHalfH(b, cardPx),
                };
                return (
                  <path
                    key={`r-${index}`}
                    d={pathOf(a, b, '语义', cardPx(66), cardPx(30), opts)}
                    className="map-edge map-edge-relation"
                    stroke={edgeColors.get(undirected(edge.from, edge.to))}
                    strokeWidth={cardPx(2)}
                  />
                );
              })}

              {/* 细节视野：节点/功能/分支都是信息卡，编号、状态、标题一眼可读。
                  卡片画在原始坐标上（x0/y0 用 point），聚拢时用 CSS transform 平移到显示坐标，
                  二者之差才交给过渡——若 rect 直接用显示坐标又叠 transform 会位移两次、线就接不上。
                  隐藏的节点/功能直接不渲染；选点模式下只渲染挑中的。下钻层只画这一支。 */}
              {[...layout.points.values()].filter((point) =>
                visibleKeys.has(point.key) && (!drillFamily || drillFamily.has(point.key))).map((point) => {
                const isFeature = !!point.isFeature;
                const node = isFeature ? undefined : nodeById.get(Number(point.key.slice(5)));
                const color = isFeature ? 'var(--parked)' : FILL[node?.status ?? ''] ?? 'var(--muted)';
                const mark = marks[point.key];
                const isFocus = ledger.config?.focusNode != null && point.key === `node:${ledger.config.focusNode}`;
                // 螺旋主图上、未下钻时的分支：淡化卡片 + 点击下钻。选点/隐藏工具模式下不触发下钻，避免抢点击。
                const isBranchEntry = !drillFamily && !pickMode && !hideMode
                  && layoutMode === 'spiral' && !!point.isBranch && !!point.fork;
                const disp = displayPoints.get(point.key) ?? point;
                // 选点模式下未挑中的卡片淡化（仍可点、仍能再挑），挑中的跳出来。
                const dimmed = !gatherKeys && pickedKeys.size > 0 && !pickedKeys.has(point.key);
                // 功能卡缩小（嵌在蜗牛中心空区）；聚拢时功能排在直线上，跟节点一样大以便读。
                const cardFactor = isFeature && layout.mainTrack && !gatherKeys ? FEATURE_CARD_SCALE : 1;
                const cw = cardPx(132 * cardFactor);
                // 标题最多两行，卡片高度随行数增长，不再把长标题硬截成一行省略号。
                const titleLines = wrapTitle(point.title, 11, 2);
                const ch = cardPx(28 + titleLines.length * 14) * cardFactor;
                const x0 = point.x - cw / 2;
                const y0 = point.y - ch / 2;
                const siblingBranches = isBranchEntry
                  ? [...layout.points.values()].filter((item) => item.isBranch && item.fork === point.fork).length
                  : 0;
                const dx = disp.x - point.x;
                const dy = disp.y - point.y;
                return (
                  <g
                    key={point.key}
                    className={`map-node ${isBranchEntry ? 'is-branch-entry' : ''} ${selected === point.key ? 'map-node-selected' : ''} ${isFocus ? 'is-focus' : ''} ${pickedKeys.has(point.key) ? 'is-picked' : ''} ${dimmed ? 'is-dimmed' : ''}`}
                    style={{ transform: `translate(${dx}px, ${dy}px)` }}
                    onClick={() => {
                      if (movedRef.current) return;
                      if (pickMode) { togglePicked(point.key); return; }
                      if (hideMode) { toggleHidden(point.key); return; }
                      if (isBranchEntry) {
                        setDrillFork(point.fork!);
                        setSelected(null);
                        setPopup(null);
                        return;
                      }
                      setSelected(point.key);
                      setPopup(null);
                      select(selectionFromKey(point.key));
                      // 聚拢开关开着、且不是在聚拢用户选中的点：点节点自动沿关系取邻居重排成两条线。
                      if (gatherOn && gatherSource !== 'picked') setGatherSource('auto');
                    }}
                    onDoubleClick={(event) => {
                      if (isBranchEntry) return;
                      event.stopPropagation();
                      focusPoint(point);
                    }}
                  >
                    <title>{isBranchEntry
                      ? tr`Branch entry: this branch has ${siblingBranches} side branch(es); click to go deeper`
                      : `${point.label} ${point.title}${mark?.note ? ` | Marked: ${mark.note}` : ''}`}</title>
                    {/* 卡片本体：纯白面 + 左侧状态色条，选中有描边 */}
                    <rect x={x0} y={y0} width={cw} height={ch} rx={cardPx(7)} className="map-card-bg" />
                    <rect x={x0} y={y0} width={cardPx(4) * cardFactor} height={ch} rx={cardPx(2)} fill={color} />
                    <text x={x0 + cardPx(12) * cardFactor} y={y0 + cardPx(17) * cardFactor} className="map-card-id" fontSize={cardPx(11) * cardFactor}>
                      {point.label}
                    </text>
                    {titleLines.map((line, lineIndex) => (
                      <text
                        key={lineIndex}
                        x={x0 + cardPx(12) * cardFactor}
                        y={y0 + cardPx(32) * cardFactor + lineIndex * cardPx(14) * cardFactor}
                        className="map-card-title"
                        fontSize={cardPx(11) * cardFactor}
                      >
                        {line}
                      </text>
                    ))}
                    {isBranchEntry ? (
                      <text x={x0 + cw - cardPx(10)} y={y0 + ch - cardPx(8)} textAnchor="end" className="map-branch-hint" fontSize={cardPx(10)}>
                        {siblingBranches} branches ↗
                      </text>
                    ) : null}
                    {mark ? (
                      <g transform={`translate(${x0 + cw - cardPx(16)} ${y0 + cardPx(6)})`}>
                        <path d={`M 0 0 L ${cardPx(13)} ${cardPx(4)} L 0 ${cardPx(8)} z`} fill={mark.color} />
                      </g>
                    ) : null}
                  </g>
                );
              })}
            </>
          )}
        </svg>

        {selected && selectedPoint ? (
          <div className="map-detail">
            <div className="map-detail-head">
              <strong>{selectedPoint.label} {selectedPoint.title}</strong>
              <button type="button" onClick={() => { setSelected(null); setPopup(null); select(null); }}>{t("Close")}</button>
            </div>
            {selectedNode ? (
              <div className="map-detail-meta">
                <StatusBadge status={selectedNode.status} />
                <span className="chip">{en(selectedNode.granularity)}</span>
                <span className="chip">{en(selectedNode.type)}</span>
                <span className="muted small">{selectedNode.time.slice(0, 10)}</span>
              </div>
            ) : null}
            {selectedFeature ? (
              <div className="map-detail-meta">
                <span className="chip">{t("Feature")}</span>
                <span className="muted small">since #{selectedFeature.sinceNode}</span>
              </div>
            ) : null}
            {/* 非全屏：关系交给右侧检查器，浮层只留标题 / 状态 / 标记，避免两处重复。
                全屏：检查器隐藏，浮层内置关系，点无卡片对象在旁弹详情小卡。 */}
            {fullscreen ? (
              <DirectRelations ledger={ledger} target={selectionFromKey(selected)} onPick={pickRelation} />
            ) : null}
            <div className="map-detail-marks">
              <strong className="small">{t("My marks (stored locally only)")}</strong>
              <div className="mark-colors">
                {MARK_COLORS.map((color) => (
                  <button
                    type="button" key={color}
                    className={`mark-color ${marks[selected]?.color === color ? 'is-active' : ''}`}
                    style={{ background: color }}
                    title={tr`Place a ${color} flag`}
                    onClick={() => updateMark({ color, note: marks[selected]?.note ?? '' })}
                  />
                ))}
              </div>
              <input
                className="mark-note"
                value={marks[selected]?.note ?? ''}
                placeholder={t("Write a note (optional)")}
                onChange={(event) => {
                  const color = marks[selected]?.color ?? MARK_COLORS[0];
                  updateMark({ color, note: event.target.value });
                }}
              />
              {marks[selected] ? (
                <button type="button" className="ghost-button" onClick={() => updateMark(null)}>{t("Clear mark")}</button>
              ) : null}
            </div>
          </div>
        ) : null}

        {popup ? (
          <ObjectPopup ledger={ledger} target={popup} onClose={() => setPopup(null)} />
        ) : null}
      </div>

      <div className="legend">
        {clustered ? (
          <span className="muted">{t("Overview shows only distribution and counts; click a circle to zoom into detail view and read card names; turn on \"Relations\" to see semantic relations across clusters")}</span>
        ) : (
          <>
            <span><i className="dot dot-done" />{t("Done")}</span>
            <span><i className="dot dot-doing" />{t("In progress")}</span>
            <span><i className="dot dot-dropped" />{t("Abandoned")}</span>
            <span><i className="dot dot-feature" />{t("Feature")}</span>
            <span className="muted">{t("Each card's left color bar = status; ID and name are written on the card, click for details. Use \"Pick relations\" and \"Hide events\" to narrow the view; \"Features\" hides them all at once")}</span>
          </>
        )}
      </div>
      <div className="legend edge-legend">
        <span className="muted small">{t("Lines:")}</span>
        <span className="muted small">{t("Each line has its own color — follow it to see which two cards it connects")}</span>
        <span><i className="edge-swatch edge-line-solid" />{t("Solid = structural relation (sequence / fork / merge / hierarchy)")}</span>
        <span><i className="edge-swatch edge-line-dash" />{t("Dashed = semantic relation")}</span>
        {layoutMode === 'spiral' && !clustered ? (
          <span className="muted small">{t("In spiral mode the main line is a continuous curve, features sit in the center space, and branches are dashed entry cards (click to open that branch)")}</span>
        ) : null}
      </div>
    </Section>
  );
}
