import { t } from '../lib/lang';
import { useState } from 'react';
import { useContext } from 'react';
import { LedgerContext } from '../lib/ledger-context';
import {
  copyToClipboard,
  isSnapshotMode,
  makeCopyText,
  type CopyPurpose,
  type CopyTarget,
} from '../lib/copy-ai';

// 「复制给 AI」按钮：点击弹出用途二选一，生成指令预览，确认后写入剪贴板。
// 用 span 当触发器，避免嵌在功能行/卡片行这些 button 里造成按钮套按钮。
export default function CopyToAI({ target }: { target: CopyTarget }) {
  const ledger = useContext(LedgerContext);
  const [open, setOpen] = useState(false);
  const [purpose, setPurpose] = useState<CopyPurpose>('explain');
  const [copied, setCopied] = useState<'ok' | 'fail' | null>(null);

  if (!ledger) return null;
  const text = makeCopyText(ledger, target, purpose);

  const doCopy = async () => {
    const ok = await copyToClipboard(text);
    setCopied(ok ? 'ok' : 'fail');
    window.setTimeout(() => {
      setCopied(null);
      setOpen(false);
    }, 1600);
  };

  return (
    <span className="copy-ai-wrap">
      <span
        className="copy-ai-trigger"
        role="button"
        tabIndex={0}
        aria-label={t("Copy for AI")}
        title={t("Copy for AI: generate an instruction you can paste straight to an AI")}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((value) => !value);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            event.stopPropagation();
            setOpen((value) => !value);
          }
        }}
      >
        <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect x="5.6" y="5.6" width="8.4" height="8.4" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <path
            d="M10.6 3.4H4.2A1.8 1.8 0 0 0 2.4 5.2v6.4"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {open ? (
        <span
          className="copy-ai-overlay"
          onClick={(event) => {
            event.stopPropagation();
            setOpen(false);
          }}
        >
          <span
            className="copy-ai-pop"
            role="dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="copy-ai-head">
              <strong>{t("Copy for AI")}</strong>
              <button type="button" className="copy-ai-close" onClick={() => setOpen(false)}>{t("Close")}</button>
            </div>
            <div className="copy-ai-choices">
              <button
                type="button"
                className={`copy-ai-choice ${purpose === 'explain' ? 'is-active' : ''}`}
                onClick={() => setPurpose('explain')}
              >{t("Explain it")}<span className="muted small">{t("Copies \"what is this\" — you fill in the details")}</span>
              </button>
              <button
                type="button"
                className={`copy-ai-choice ${purpose === 'interface' ? 'is-active' : ''}`}
                onClick={() => setPurpose('interface')}
              >{t("Find the UI")}<span className="muted small">{t("Lets the AI open the local link and see the live UI")}</span>
              </button>
            </div>
            <pre className="copy-ai-preview">{text}</pre>
            {isSnapshotMode() && purpose === 'interface' ? (
              <p className="muted small">{t("In snapshot mode the local link becomes a text note; open it via a local server.")}</p>
            ) : null}
            <div className="copy-ai-foot">
              <button type="button" className="copy-ai-do" onClick={doCopy}>
                {copied === 'ok' ? t('✓ Copied') : copied === 'fail' ? t('Copy failed, please select manually') : t('Copy instruction')}
              </button>
              <span className="muted small">{t("Linehead only generates the instruction; it does not control the browser")}</span>
            </div>
          </span>
        </span>
      ) : null}
    </span>
  );
}
