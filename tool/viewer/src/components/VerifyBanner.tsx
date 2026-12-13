import { t } from '../lib/lang';
import { useState } from 'react';
import { verifyBannerText } from '../lib/features';

// 关闭状态按项目记在本机，换项目互不影响；误关后可在「说明书」页一键恢复。
const bannerKey = (project: string) => `thread-verify-banner:${project}`;
function loadDismissed(project: string): boolean {
  try {
    return window.localStorage.getItem(bannerKey(project)) === 'hidden';
  } catch {
    return false;
  }
}

/** 说明书「恢复提示」按钮用：清掉本机关闭标记，横幅重新出现。 */
export function restoreVerifyBanner(project: string) {
  try {
    window.localStorage.removeItem(bannerKey(project));
  } catch {
    // 隐私模式不让存：忽略即可，下次打开仍按默认显示。
  }
}

/**
 * 时间线与分支图共用的验证提示：压成一行「完成≠验证通过 · 当前缺口 · 去哪看」，
 * 右侧一个关闭按钮；文案里的缺口数字全由账本现算，关掉后按项目记住。
 */
export default function VerifyBanner({
  verify,
  projectKey,
}: {
  verify: { noFlow: number; unverified: number; broken: number };
  projectKey?: string | null;
}) {
  const project = projectKey || 'snapshot';
  const [dismissed, setDismissed] = useState(() => loadDismissed(project));
  if (dismissed) return null;

  return (
    <div className="verify-banner" role="note">
      <span>
        {t('Done ≠ verified')} · {verifyBannerText(verify)} · {t('see each status on the Features page')}
      </span>
      <button
        type="button"
        className="verify-banner-close"
        title={t("Dismiss this tip (remembered per project; restore it in the Guide)")}
        aria-label={t("Dismiss verification tip")}
        onClick={() => {
          setDismissed(true);
          try {
            window.localStorage.setItem(bannerKey(project), 'hidden');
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
