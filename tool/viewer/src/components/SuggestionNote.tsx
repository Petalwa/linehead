import { t } from '../lib/lang';
import { useState } from 'react';

// 关闭状态按项目记在本机，换项目互不影响；误关后可在「说明书」页一键恢复。
const noteKey = (project: string) => `thread-suggestion-note:${project}`;
function loadDismissed(project: string): boolean {
  try {
    return window.localStorage.getItem(noteKey(project)) === 'hidden';
  } catch {
    return false;
  }
}

/** 说明书「恢复提示」按钮用：清掉本机关闭标记，提示重新出现。 */
export function restoreSuggestionNote(project: string) {
  try {
    window.localStorage.removeItem(noteKey(project));
  } catch {
    // 隐私模式不让存：忽略即可，下次打开仍按默认显示。
  }
}

/**
 * 建议库页顶部那条口径提示：说明「默认采用」不等于用户同意。
 * 右侧一个关闭按钮；关掉后按项目记住，可在说明书里恢复。
 */
export default function SuggestionNote({ projectKey }: { projectKey?: string | null }) {
  const project = projectKey || 'snapshot';
  const [dismissed, setDismissed] = useState(() => loadDismissed(project));
  if (dismissed) return null;

  return (
    <div className="suggestion-note" role="note">
      <span>
        {t("\"Auto-adopted\" = the user did not object and the AI judged it accepted;")} <strong>{t("not the same as explicit user approval")}</strong>.
      </span>
      <button
        type="button"
        className="verify-banner-close"
        title={t("Dismiss this tip (remembered per project; restore it in the Guide)")}
        aria-label={t("Dismiss suggestion tip")}
        onClick={() => {
          setDismissed(true);
          try {
            window.localStorage.setItem(noteKey(project), 'hidden');
          } catch {
            // 隐私模式不让存：只在本次打开里隐藏。
          }
        }}
      >
        ×
      </button>
    </div>
  );
}
