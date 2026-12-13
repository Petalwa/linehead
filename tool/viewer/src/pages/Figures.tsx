import { t, tr } from '../lib/lang';
import { useEffect, useMemo, useState } from 'react';
import type { Ledger } from '../types';
import { Section } from '../components/Badges';

// SVG 是 AI 画的、存在本地的图，但仍是外部文本：渲染前去掉可执行内容，
// 只留图形。去掉 <script>/<foreignObject> 这类能装 HTML 的容器，以及 on* 事件、javascript: 链接。
function sanitizeSvg(raw: string): string {
  try {
    const doc = new DOMParser().parseFromString(raw, 'image/svg+xml');
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() === 'parsererror') return '';
    const drop = new Set(['script', 'foreignobject', 'iframe', 'object', 'embed']);
    const clean = (el: Element) => {
      for (const attr of Array.from(el.attributes)) {
        const name = attr.name.toLowerCase();
        const value = attr.value.trim().toLowerCase();
        if (
          name.startsWith('on') ||
          ((name === 'href' || name === 'xlink:href') && value.startsWith('javascript:'))
        ) {
          el.removeAttribute(attr.name);
        }
      }
      for (const child of Array.from(el.children)) {
        if (drop.has(child.nodeName.toLowerCase())) child.remove();
        else clean(child);
      }
    };
    clean(root);
    return new XMLSerializer().serializeToString(root);
  } catch {
    return '';
  }
}

export default function Figures({ ledger }: { ledger: Ledger }) {
  const figures = useMemo(
    () =>
      (ledger.figures ?? []).map((figure) => ({
        name: figure.name,
        svg: sanitizeSvg(figure.svg),
      })),
    [ledger.figures],
  );
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenIndex(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openIndex]);

  const open = openIndex === null ? null : figures[openIndex] ?? null;

  return (
    <Section
      title={t("Figures")}
      hint={figures.length ? tr`${figures.length} — drawn by the AI from project materials` : t('Project overview figure drawn by the AI')}
    >
      {figures.length === 0 ? (
        <div className="figures-empty">
          <div className="figures-empty-mark">FIG</div>
          <h3>{t("No figures yet")}</h3>
          <p>
            {t('Say "draw a figure for this project" in your chat. The AI will read your project materials and draw a custom overview, saving it as an SVG in')} <code>.thread/figures/</code> {t("— it will then appear here.")}
          </p>
          <p className="figures-empty-note">{t("Drawn by the AI and stored in the project, so it travels with the project; the viewer is read-only and does not edit here.")}</p>
        </div>
      ) : (
        <>
          <p className="figures-intro">
            {t("These figures were drawn by the AI from this project's materials, to show at a glance what it does and how it's put together. Click one to enlarge.")}
          </p>
          <div className="figures-grid">
            {figures.map((figure, index) => (
              <button
                key={`${figure.name}-${index}`}
                type="button"
                className="figure-card"
                onClick={() => setOpenIndex(index)}
                aria-label={tr`Enlarge: ${figure.name}`}
              >
                <div className="figure-card-head">
                  <span>{figure.name}</span>
                  <span className="figure-card-zoom">{t("Enlarge ↗")}</span>
                </div>
                <div className="figure-card-canvas" dangerouslySetInnerHTML={{ __html: figure.svg }} />
              </button>
            ))}
          </div>
        </>
      )}

      {open ? (
        <div
          className="figure-modal-backdrop"
          onClick={() => setOpenIndex(null)}
          role="presentation"
        >
          <div
            className="figure-modal"
            role="dialog"
            aria-modal="true"
            aria-label={open.name}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="figure-modal-head">
              <h3>{open.name}</h3>
              <button type="button" onClick={() => setOpenIndex(null)} aria-label={t("Close")}>×</button>
            </div>
            <div className="figure-modal-canvas" dangerouslySetInnerHTML={{ __html: open.svg }} />
            <p className="figure-modal-note">{t("Press Esc or click outside to close")}</p>
          </div>
        </div>
      ) : null}
    </Section>
  );
}
